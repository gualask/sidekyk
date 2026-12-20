import type { UseQueryResult } from '@tanstack/react-query';
import { type RefObject, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { type Translator, useTranslation } from '@/shared/i18n';
import type { PanelProps } from '@/shared/panels/panel';
import type { ProjectFolder } from '@/shared/projects/project-info';
import { useSessionState } from '@/shared/ui/session-state';
import { useCommitView } from '../../application/commit-view';
import { useCommitFileFind, useFileFind } from '../../application/find';
import { useLinkedAnchor } from '../../application/linked-anchor';
import { useProjectFolderSettings } from '../../application/project-folder-settings';
import { useFolderKind } from '../../application/queries/folder-kind';
import { useSelectedFile } from '../../application/selection';
import { useShownTarget } from '../../application/shown-target';
import { useFileViewChoice } from '../../application/view-choice';
import { hasPreview } from '../../domain/preview/preview';
import { projectErrorMessage } from '../../domain/project-error';
import type { ChangedFile, RepositorySnapshot } from '../../domain/project-folder.types';
import { selectionOf } from '../../domain/selection';
import type { FileLines } from '../../domain/targets';
import { fileKey } from '../../domain/tree/file-groups';
import { changeMarks } from '../../domain/tree/file-tree';
import { RecentCommits } from './commits/RecentCommits';
import { FilesActions, type FilesView } from './FilesActions';
import { FilesListing, TooManyFiles } from './FilesListing';
import { FilesSidebar } from './FilesSidebar';
import { fittingRowsWidth } from './list/list-layout';
import { recentFittingWidth } from './recent/recent-layout';
import { type RecentListState, useRecentList } from './recent/use-recent-list';
import { ShownFile } from './ShownFile';
import { shownKeyOf } from './shown-key';
import { fittingWidth } from './tree/tree-layout';
import { type FileTreeState, useFileTree } from './tree/use-file-tree';
import { useChangeViews } from './use-change-views';
import { useDiffViewChoice } from './use-diff-view-choice';
import { useFilesKeys } from './use-files-keys';

/**
 * The Files panel: the folder's files in a sidebar, the file shown beside them. A repository lists
 * its changed files, or its tree, all of it or only its changes (one choice for the app, in the
 * settings), and below them its recent commits: a commit opened shows its files in their place.
 * A folder without git lists its tree, or its files by their last change (Recent), per project for
 * the session. One file shown across the views: the list selects it, the tree reveals it, Recent
 * selects it. In a tile a folder without git's panel is its tree alone, a file picked opening the
 * panel full screen.
 */
export function FilesWorkspace({ folder, ...props }: PanelProps) {
    // its panel shows only for a project with a folder
    return folder ? <Files folder={folder} {...props} /> : null;
}

function Files({
    project,
    folder,
    header,
    tileFit,
    target,
    targetTaken,
    place,
    selected: hasKeys,
    findInFiles,
    zoomIn,
    showFolder,
}: Omit<PanelProps, 'folder'> & { folder: ProjectFolder }) {
    const i18n = useTranslation();
    const folderId = folder.id;
    const repository = useFolderKind(folder).kind === 'repository';
    const settings = useProjectFolderSettings();
    const [plainView, setPlainView] = useSessionState<'tree' | 'recent'>(
        `files-view:${folderId}`,
        'tree',
    );
    const view: FilesView = repository ? settings.repositoryView : plainView;
    // the file shown, one across the views
    const { snapshot, files, setSelection, change, path, lines } = useSelectedFile(
        folderId,
        repository,
    );
    const commitView = useCommitView(folderId);
    const viewed = commitView.commit;
    const only = repository && view === 'tree' && settings.onlyChanged;
    const marks = useMemo(() => changeMarks(files), [files]);
    const tree = useFileTree(
        folderId,
        { files: repository && !snapshot.data ? null : files, marks, only },
        view === 'tree' && !viewed,
    );
    const recent = useRecentList(folderId, view === 'recent');
    const { linesAsked, openFile, askLines } = useOpenedFile(setSelection);
    const selectChange = (file: ChangedFile) =>
        setSelection({ kind: 'change', key: fileKey(file) });

    // a file of the working tree without a change, once the snapshot says so
    const unchanged = !change && (!repository || snapshot.isSuccess) ? path : null;
    const shownKey = shownKeyOf(viewed, commitView.file, change, unchanged);
    const { choice: diffView, openAt } = useDiffViewChoice(shownKey);
    const views = useChangeViews(
        diffView,
        change !== null && !viewed && change.kind !== 'deleted' && hasPreview(change.path),
    );
    const fileView = useFileViewChoice();
    const linked = useLinkedAnchor(path);
    const openLinked = (to: string, anchor: string | null) => {
        openFile(to);
        linked.link(to, anchor);
    };
    // the file shown, whose find bar goes when another shows; a commit's file has a bar of its own
    const find = useFileFind(folderId, change?.path ?? path, findInFiles);
    const commitFind = useCommitFileFind(viewed ? shownKey : null, findInFiles);

    // the file shown, wherever it was picked, is revealed: the folders above it open, and Recent
    // selects it
    const reveal = useEffectEvent((shown: string) => {
        tree.reveal(shown);
        recent.select(shown);
    });
    useEffect(() => {
        if (path) reveal(path);
    }, [path]);

    // a file picked shows beside the sidebar; from a folder without git's tile, full screen
    const pick = (picked: string) => {
        openFile(picked);
        if (!repository) zoomIn?.();
    };

    // a file asked for from outside: the palette, a note; revealed again even when it is the file
    // shown already, as the keyboard may have left it
    useShownTarget(target, targetTaken, (shown) => {
        openFile(shown.path, shown.lines);
        commitView.leave();
        reveal(shown.path);
        if (shown.find) find.open(shown.path, shown.find);
        if (shown.lines) askLines();
    });
    const stepFile = useFilesKeys({
        active: hasKeys,
        place,
        view,
        commitView,
        files,
        change,
        tree,
        recent,
        setChange: selectChange,
        pick,
        openFile,
        openAt,
    });

    const switchView = (next: FilesView) => {
        if (repository) {
            if (next !== 'recent') settings.setRepositoryView(next);
        } else if (next !== 'list') setPlainView(next);
        // the file shown stays, revealed in the view switched to
        if (path) reveal(path);
    };
    const filter = (on: boolean) => {
        settings.setOnlyChanged(on);
        if (on) tree.openChanges();
    };
    // from the list, the file shown in the tree: a file without a change in the whole tree
    const showInTree =
        view === 'list' && path
            ? () => {
                  switchView('tree');
                  if (!change && settings.onlyChanged) settings.setOnlyChanged(false);
              }
            : null;

    const actions = (
        <FilesActions
            views={viewed ? [] : repository ? ['list', 'tree'] : ['tree', 'recent']}
            view={view}
            onView={switchView}
            onlyChanged={repository && view === 'tree' && !viewed ? settings.onlyChanged : null}
            onOnlyChanged={filter}
            canCollapse={view === 'tree' && !viewed ? tree.open.size > 0 : null}
            onCollapse={tree.collapse}
        />
    );
    const listing = (
        <FilesListing
            view={view}
            commitView={commitView}
            changes={{
                files,
                selectedKey: change ? fileKey(change) : null,
                onSelect: selectChange,
                clean: snapshot.isSuccess && files.length === 0,
            }}
            only={only}
            error={view === 'tree' ? tree.error : view === 'recent' ? recent.error : null}
            tree={tree}
            recent={recent}
            marks={marks}
            label={i18n.t('files.of', { name: project.name })}
            onPick={pick}
        />
    );
    const cut =
        !viewed && (view === 'tree' ? tree.truncated() : view === 'recent' && recent.truncated);
    const tooMany = cut ? <TooManyFiles /> : null;
    const box = useRef<HTMLElement>(null);
    const fitting = (element: HTMLElement) =>
        viewed
            ? fittingRowsWidth(commitView.files.data?.files ?? [], element, i18n)
            : fittingOf(view, files, tree, recent, element, i18n);
    useTileFit(tileFit, box, fitting);

    if (place === 'tile' && !repository) {
        // a folder without git's tile is its tree alone, its buttons in the tile's header; the app
        // sets its width, the sidebar's (one setting)
        return (
            <section ref={box} className="flex h-full w-full flex-col bg-ui-surface">
                {header
                    ? createPortal(
                          <>
                              <span className="flex-1" />
                              {actions}
                          </>,
                          header,
                      )
                    : null}
                {tooMany}
                <div className="min-h-0 flex-1">{listing}</div>
            </section>
        );
    }

    const commits = repository ? (
        <RecentCommits
            folderId={folderId}
            open={commitView.listOpen}
            onOpenChange={commitView.setListOpen}
            viewed={viewed}
            onView={(commit) => {
                // a commit's files have their own bar
                commitView.view(commit);
                find.close();
            }}
            place={settings.commitsPlace}
            onPlaceChange={settings.setCommitsPlace}
        />
    ) : null;
    return (
        <div className="flex h-full flex-col">
            {repository ? (
                <SnapshotNotices snapshot={snapshot} folder={folder} viewed={viewed !== null} />
            ) : null}
            {tooMany}
            <div className="flex min-h-0 flex-1">
                <FilesSidebar
                    box={box}
                    title={sidebarTitle(
                        view,
                        only,
                        viewed ? commitView.files.data?.files : files,
                        i18n,
                    )}
                    actions={actions}
                    fitting={fitting}
                    what={view === 'tree' && !viewed ? 'tree' : 'list'}
                    commits={settings.commitsPlace === 'sidebar' ? commits : null}
                >
                    {listing}
                </FilesSidebar>
                <main className="min-w-0 flex-1 bg-ui-surface-subtle">
                    <ShownFile
                        folderId={folderId}
                        repository={repository}
                        snapshot={snapshot}
                        commitView={commitView}
                        commitFinder={commitFind}
                        change={change}
                        path={path}
                        shownKey={shownKey}
                        diffView={diffView}
                        views={views}
                        fileView={fileView}
                        lines={{ marked: lines, asked: linesAsked }}
                        header={header}
                        find={find}
                        anchorFor={linked.anchorFor}
                        onPastEnd={stepFile}
                        showInTree={viewed ? null : showInTree}
                        openFile={openLinked}
                        nothing={{ project, folder, showFolder }}
                    />
                </main>
            </div>
            {settings.commitsPlace === 'footer' ? commits : null}
        </div>
    );
}

/**
 * The file opened, wherever it was asked for, and how many times lines were asked for
 * (`linesAsked`): the viewer opens on the marked lines as it mounts, and again at each request
 * (`askLines`).
 */
function useOpenedFile(setSelection: ReturnType<typeof useSelectedFile>['setSelection']) {
    const [linesAsked, setLinesAsked] = useState(0);
    const openFile = (path: string, lines: FileLines | null = null) =>
        setSelection(selectionOf(path, lines));
    const askLines = () => setLinesAsked((count) => count + 1);
    return { linesAsked, openFile, askLines };
}

/**
 * The sidebar's title: how many files changed in the list, the filtered tree and a commit (a file
 * in two groups counted once), else the view's name.
 */
function sidebarTitle(
    view: FilesView,
    only: boolean,
    changed: readonly { path: string }[] | undefined,
    { t, tp, formatTag }: Translator,
): string {
    if (view === 'recent') return t('files.view.recent');
    if (view === 'tree' && !only) return t('panel.files');
    if (!changed) return '';
    const count = new Set(changed.map((file) => file.path)).size;
    return tp('changes.changedCount', count, { count: count.toLocaleString(formatTag) });
}

/** What fits every row the view shows whole, measured in the sidebar. */
function fittingOf(
    view: FilesView,
    files: ReturnType<typeof useSelectedFile>['files'],
    tree: FileTreeState,
    recent: RecentListState,
    element: HTMLElement,
    i18n: Translator,
): number {
    if (view === 'list') return fittingRowsWidth(files, element, i18n);
    if (view === 'tree') return fittingWidth(tree.rows, element);
    return recentFittingWidth(recent.listed.rows, recent.listed.formats, element);
}

/**
 * In a tile, the tile's splitter fits the sidebar with it (`tileFit`), as its own edge does: with
 * what the view shows when the splitter asks.
 */
function useTileFit(
    tileFit: PanelProps['tileFit'],
    box: RefObject<HTMLElement | null>,
    fitting: (element: HTMLElement) => number,
) {
    const latest = useRef(fitting);
    useEffect(() => {
        latest.current = fitting;
    });
    useEffect(() => {
        if (!tileFit) return;
        tileFit(() => (box.current ? latest.current(box.current) : 0));
        return () => tileFit(null);
    }, [tileFit, box]);
}

/** What the panel says over its sidebar and viewer: a read that failed, a list cut short. */
function SnapshotNotices({
    snapshot,
    folder,
    viewed,
}: {
    snapshot: UseQueryResult<RepositorySnapshot>;
    folder: ProjectFolder;
    /** A commit is viewed: its files make room for the working tree's. */
    viewed: boolean;
}) {
    const i18n = useTranslation();
    return (
        <>
            {snapshot.isError ? (
                <div className="border-b border-ui-border bg-ui-danger-soft px-4 py-2 text-sm text-ui-danger-soft-text">
                    {projectErrorMessage(snapshot.error, folder, i18n)}
                </div>
            ) : null}
            {/* about the working tree: not shown while its files make room for a commit's */}
            {snapshot.data?.summary.truncated && !viewed ? (
                <div className="border-b border-ui-border bg-ui-warning-soft px-4 py-2 text-sm text-ui-warning-soft-text">
                    {i18n.t('changes.tooMany', {
                        count: snapshot.data.summary.totals.files.toLocaleString(i18n.formatTag),
                    })}
                </div>
            ) : null}
        </>
    );
}
