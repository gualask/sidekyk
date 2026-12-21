import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { type Translator, useTranslation } from '@/shared/i18n';
import type { PanelProps } from '@/shared/panels/panel';
import type { ProjectFolder } from '@/shared/projects/project-info';
import { type Segment, Segments } from '@/shared/ui/Segments';
import { useSessionState } from '@/shared/ui/session-state';
import { ZOOM_NAMES } from '@/shared/ui/zoom-transition';
import { useCommitView } from '../../application/commit-view';
import { useCommitFileFind, useFileFind } from '../../application/find';
import { useLinkedAnchor } from '../../application/linked-anchor';
import { useProjectFolderSettings } from '../../application/project-folder-settings';
import { useFolderKind } from '../../application/queries/folder-kind';
import { useSelectedFile } from '../../application/selection';
import { useShownTarget } from '../../application/shown-target';
import { useFileViewChoice } from '../../application/view-choice';
import { hasPreview } from '../../domain/preview/preview';
import type { ChangedFile } from '../../domain/project-folder.types';
import { fileKey } from '../../domain/tree/file-groups';
import { changeMarks } from '../../domain/tree/file-tree';
import { HEAD_ROW } from '../head-row';
import type { HeaderSlot } from '../viewer/header-slot';
import { ViewerBox } from '../viewer/viewer-box';
import { RecentCommits } from './commits/RecentCommits';
import { FilesActions } from './FilesActions';
import { FilesListing } from './FilesListing';
import { SnapshotNotices, TooManyFiles } from './FilesNotices';
import { FilesSidebar } from './FilesSidebar';
import { type FilesView, fittingOf, VIEW_LABELS } from './files-view';
import { fittingRowsWidth } from './list/list-layout';
import { useRecentList } from './recent/use-recent-list';
import { ShownFile } from './shown/ShownFile';
import { shownKeyOf } from './shown/shown-key';
import { useChangeViews } from './shown/use-change-views';
import { useDiffViewChoice } from './shown/use-diff-view-choice';
import { useFileTree } from './tree/use-file-tree';
import { useFilesKeys } from './use-files-keys';
import { useOpenedFile } from './use-opened-file';

/**
 * The Files panel: the folder's files in a sidebar, the file shown beside them under its header.
 * The sidebar's head switches its view: Files, the tree (a repository's all of it or only its
 * changes), or a repository's Git, its changed files and below them its recent commits (a commit
 * opened shows its files in their place), a folder without git's Recent, its files by their last
 * change. A repository's view and filter are one choice for the app, in the settings; a folder
 * without git's view is per project for the session.
 * One file shown across the views: the list selects it, the tree reveals it, Recent selects it.
 * The zoom turns the projects' column into the sidebar, the notes into the viewer.
 */
export function FilesWorkspace({ folder, ...props }: PanelProps) {
    // its panel shows only for a project with a folder
    return folder ? <Files folder={folder} {...props} /> : null;
}

function Files({
    project,
    folder,
    target,
    targetTaken,
    findInFiles,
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
    // a commit's files are the Git view's: Files shows the working tree
    const commitView = useCommitView(folderId, view === 'list');
    const viewed = commitView.commit;
    const only = repository && view === 'tree' && settings.onlyChanged;
    const marks = useMemo(() => changeMarks(files), [files]);
    const tree = useFileTree(
        folderId,
        { files: repository && !snapshot.data ? null : files, marks, only },
        view === 'tree',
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
        view,
        commitView,
        files,
        change,
        tree,
        recent,
        setChange: selectChange,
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

    const viewSwitch = (
        <Segments
            label={i18n.t('files.views')}
            options={viewOptions(repository, i18n)}
            value={view}
            onChange={switchView}
        />
    );
    const actions =
        view === 'tree' ? (
            <FilesActions
                onlyChanged={repository ? settings.onlyChanged : null}
                onOnlyChanged={filter}
                canCollapse={tree.open.size > 0}
                onCollapse={tree.collapse}
            />
        ) : null;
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
            onPick={openFile}
        />
    );
    const cut = view === 'tree' ? tree.truncated() : view === 'recent' && recent.truncated;
    const tooMany = cut ? <TooManyFiles /> : null;
    const box = useRef<HTMLElement>(null);
    const [header, setHeader] = useState<HeaderSlot>(null);
    const viewer = useRef<HTMLDivElement>(null);
    const fitting = (element: HTMLElement) =>
        viewed
            ? fittingRowsWidth(commitView.files.data?.files ?? [], element, i18n)
            : fittingOf(view, files, tree, recent, element, i18n);

    // the Git view's, in either place
    const commits =
        view === 'list' ? (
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
                    views={viewSwitch}
                    actions={actions}
                    fitting={fitting}
                    what={view === 'tree' ? 'tree' : 'list'}
                    commits={settings.commitsPlace === 'sidebar' ? commits : null}
                >
                    {listing}
                </FilesSidebar>
                <main
                    className="flex min-w-0 flex-1 flex-col bg-ui-surface-subtle"
                    style={{ viewTransitionName: ZOOM_NAMES.content }}
                >
                    {/* shown only while the file shown puts something in it */}
                    <div
                        ref={setHeader}
                        className={`${HEAD_ROW} gap-2 border-b border-ui-border bg-ui-surface px-3 text-[13px] whitespace-nowrap empty:hidden`}
                    />
                    <div ref={viewer} className="min-h-0 flex-1">
                        <ViewerBox value={viewer}>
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
                                openFile={openLinked}
                                nothing={{ project, folder, showFolder }}
                            />
                        </ViewerBox>
                    </div>
                </main>
            </div>
            {settings.commitsPlace === 'footer' ? commits : null}
        </div>
    );
}

/** The views of the sidebar's switch, Files first: a repository's Git, else Recent. */
function viewOptions(repository: boolean, i18n: Translator): Segment<FilesView>[] {
    const views: FilesView[] = repository ? ['tree', 'list'] : ['tree', 'recent'];
    return views.map((view) => ({ value: view, label: i18n.t(VIEW_LABELS[view]) }));
}
