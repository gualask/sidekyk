import { IconCircleCheck, IconFileText } from '@tabler/icons-react';
import type { UseQueryResult } from '@tanstack/react-query';
import type { FileView } from '@/shared/git/file-view';
import { useTranslation } from '@/shared/i18n';
import type { ProjectFolder, ProjectInfo } from '@/shared/projects/project-info';
import { remoteMachine } from '@/shared/projects/project-place';
import type { useCommitView } from '../../application/commit-view';
import type { FileFinder, useFileFind } from '../../application/find';
import type { ChangedFile, RepositorySnapshot } from '../../domain/project-folder.types';
import { ChangedFileView } from './ChangedFileView';
import { CommitFileView } from './CommitFileView';
import { OtherFolders } from './list/OtherFolders';
import type { MarkedLines } from './marked-lines';
import { UnchangedFileView } from './UnchangedFileView';
import type { ChangeViews } from './use-change-views';
import type { DiffViewChoice } from './use-diff-view-choice';

/**
 * The viewer: a file of the commit open, else the change shown in the diff's view, else a file
 * without a change as its text, else what there is instead: a clean working tree, a word to pick
 * a file. A change and a file's text open on the lines a note names (`lines`).
 */
export function ShownFile({
    folderId,
    repository,
    snapshot,
    commitView,
    commitFinder,
    change,
    path,
    shownKey,
    diffView,
    views,
    fileView,
    lines,
    header,
    find,
    anchorFor,
    onPastEnd,
    showInTree,
    openFile,
    nothing,
}: {
    folderId: string;
    repository: boolean;
    snapshot: UseQueryResult<RepositorySnapshot>;
    commitView: ReturnType<typeof useCommitView>;
    /** A commit's file's find bar, its own. */
    commitFinder: FileFinder | null;
    /** The change shown, if the file shown is one. */
    change: ChangedFile | null;
    /** The file shown, by its path. */
    path: string | null;
    /** What names the file shown (`shownKeyOf`), which keys its view. */
    shownKey: string | null;
    /** How a diff shows; null until the settings say. */
    diffView: DiffViewChoice | null;
    views: ChangeViews;
    /** How a file with a preview shows. */
    fileView: { view: FileView; choose: (view: FileView) => void };
    lines: MarkedLines;
    /** The panel's header, where the open file goes (see `PanelProps`). */
    header: HTMLElement | null;
    find: ReturnType<typeof useFileFind>;
    /** The element of a file a link named, for its preview to open on. */
    anchorFor: (path: string) => string | null;
    /** Where `n`/`p` go past the last or the first change. */
    onPastEnd: (step: 1 | -1) => void;
    /** Shows the file in the tree, from the list; null elsewhere. */
    showInTree: (() => void) | null;
    /** Opens a file a link names, at its anchor. */
    openFile: (path: string, anchor: string | null) => void;
    /** What the viewer says with no file to show. */
    nothing: { project: ProjectInfo; folder: ProjectFolder; showFolder: (id: string) => void };
}) {
    const viewed = commitView.commit;
    if (viewed) {
        // until the settings say which view a diff opens in, no diff is asked for
        return diffView && commitView.file ? (
            <CommitFileView
                folderId={folderId}
                commit={viewed}
                file={commitView.file}
                shownKey={shownKey}
                diffView={diffView}
                views={views}
                header={header}
                finder={commitFinder}
                onPastEnd={onPastEnd}
            />
        ) : null;
    }
    if (change) {
        return diffView ? (
            <ChangedFileView
                folderId={folderId}
                file={change}
                shownKey={shownKey}
                diffView={diffView}
                views={views}
                snapshot={snapshot}
                header={header}
                find={find}
                onPastEnd={onPastEnd}
                lines={lines}
                showInTree={showInTree}
                openFile={openFile}
            />
        ) : null;
    }
    // a repository's file is a change or not once the snapshot says
    if (path !== null && (!repository || snapshot.isSuccess)) {
        return (
            <UnchangedFileView
                folderId={folderId}
                path={path}
                repository={repository}
                header={header}
                finder={find.finderFor(path)}
                view={fileView.view}
                onView={fileView.choose}
                anchor={anchorFor(path)}
                lines={lines}
                openFile={openFile}
                showInTree={showInTree}
            />
        );
    }
    return repository ? <Clean snapshot={snapshot} {...nothing} /> : <PickAFile />;
}

/** A folder without git with no file shown yet. */
function PickAFile() {
    const i18n = useTranslation();
    return (
        <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-ui-text-muted">
            <IconFileText size={32} stroke={1.5} />
            <p className="text-sm">{i18n.t('files.pick')}</p>
            <p className="text-xs">{i18n.t('files.readOnly')}</p>
        </div>
    );
}

/**
 * A repository with no file to show: a working tree with no changes, which says so, or the first
 * read of a folder on another machine, which may start Sidekyk's helper there.
 */
function Clean({
    snapshot,
    project,
    folder,
    showFolder,
}: {
    snapshot: UseQueryResult<RepositorySnapshot>;
    project: ProjectInfo;
    folder: ProjectFolder;
    showFolder: (folderId: string) => void;
}) {
    const i18n = useTranslation();
    // the machine holding the folder when not this one: its first read may start Sidekyk's helper
    const machine = remoteMachine(folder);
    if (snapshot.isSuccess) {
        return (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-ui-text-muted">
                <IconCircleCheck size={32} stroke={1.5} />
                <p className="text-sm">{i18n.t('changes.nothing')}</p>
                <OtherFolders project={project} folder={folder} onShow={showFolder} />
            </div>
        );
    }
    if (!snapshot.isPending || !machine) return null;
    return (
        <div className="flex h-full items-center justify-center text-sm text-ui-text-muted">
            {i18n.t('projects.starting', { distro: machine })}
        </div>
    );
}
