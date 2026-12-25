import { errorMessage } from '@/shared/errors/app-error';
import type { ChangeMark } from '@/shared/git/change-mark';
import { useTranslation } from '@/shared/i18n';
import type { useCommitView } from '../../application/commit-view';
import type { ChangedFile } from '../../domain/project-folder.types';
import type { FilesView } from './files-view';
import { CommitFileList } from './list/CommitFileList';
import { FileList } from './list/FileList';
import { RecentList } from './recent/RecentList';
import type { RecentListState } from './recent/use-recent-list';
import { FileTree } from './tree/FileTree';
import type { FileTreeState } from './tree/use-file-tree';

/** The working tree's changes, as the list shows them. */
export interface ListedChanges {
    files: readonly ChangedFile[];
    selected: ChangedFile | null;
    /** What names the file selected, the same in whatever area it goes (`changeKey`). */
    selectedAs: string | null;
    onSelect: (file: ChangedFile) => void;
    /** Read, with none: the list, and the filtered tree, say so. */
    clean: boolean;
}

/**
 * The files of the view shown, under what their read has to say (a failure, a view with nothing
 * to list): the changed files, the tree, Recent, or in their place the files of the commit open.
 * A folder clicked opens or closes; a file of the tree or Recent is picked (`onPick`).
 */
export function FilesListing({
    view,
    commitView,
    changes,
    only,
    tree,
    recent,
    marks,
    label,
    onPick,
}: {
    view: FilesView;
    commitView: ReturnType<typeof useCommitView>;
    changes: ListedChanges;
    /** The tree shows only the changed files. */
    only: boolean;
    tree: FileTreeState;
    recent: RecentListState;
    marks: ReadonlyMap<string, ChangeMark>;
    label: string;
    onPick: (path: string) => void;
}) {
    const i18n = useTranslation();
    if (commitView.commit) {
        return (
            <CommitFileList
                commit={commitView.commit}
                files={commitView.files}
                selectedPath={commitView.file?.path ?? null}
                onSelect={commitView.open}
                onBack={commitView.leave}
            />
        );
    }
    const error = view === 'tree' ? tree.error : view === 'recent' ? recent.error : null;
    const clean = changes.clean && (view === 'list' || only);
    const empty = clean
        ? 'files.noChanges'
        : view === 'recent' && recent.empty
          ? 'files.recent.empty'
          : null;
    return (
        <div className="flex h-full flex-col">
            {error ? (
                <div className="px-3 py-2 font-sans text-sm text-ui-danger">
                    {errorMessage(error, i18n)}
                </div>
            ) : null}
            {empty ? (
                <div className="px-4 py-2 font-sans text-sm text-ui-text-muted">
                    {i18n.t(empty)}
                </div>
            ) : null}
            <div className="min-h-0 flex-1">
                {view === 'list' ? (
                    <FileList
                        files={changes.files}
                        selected={changes.selected}
                        selectedAs={changes.selectedAs}
                        onSelect={changes.onSelect}
                    />
                ) : view === 'tree' ? (
                    <FileTree
                        // the filter makes another list, which opens on the row selected
                        key={only ? 'changes' : 'all'}
                        rows={tree.rows}
                        marks={marks}
                        selected={tree.selected}
                        label={label}
                        onClick={(row) => {
                            if (row.kind === 'folder') tree.toggle(row.path);
                            else onPick(row.path);
                        }}
                    />
                ) : (
                    <RecentList
                        rows={recent.listed.rows}
                        formats={recent.listed.formats}
                        marks={marks}
                        selected={recent.selected}
                        label={label}
                        onClick={onPick}
                    />
                )}
            </div>
        </div>
    );
}
