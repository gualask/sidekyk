import { errorMessage } from '@/shared/errors/app-error';
import type { ChangeMark } from '@/shared/git/change-mark';
import { useTranslation } from '@/shared/i18n';
import type { useCommitView } from '../../application/commit-view';
import type { ChangedFile } from '../../domain/project-folder.types';
import type { FilesView } from './FilesActions';
import { CommitFileList } from './list/CommitFileList';
import { FileList } from './list/FileList';
import { RecentList } from './recent/RecentList';
import type { RecentListState } from './recent/use-recent-list';
import { FileTree } from './tree/FileTree';
import type { FileTreeState } from './tree/use-file-tree';

/** The working tree's changes, as the list shows them. */
export interface ListedChanges {
    files: readonly ChangedFile[];
    selectedKey: string | null;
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
    error,
    tree,
    recent,
    marks,
    label,
    onPick,
}: {
    view: FilesView;
    commitView: ReturnType<typeof useCommitView> | null;
    changes: ListedChanges;
    /** The tree shows only the changed files. */
    only: boolean;
    /** The view's read that failed, if it did. */
    error: unknown;
    tree: FileTreeState;
    recent: RecentListState;
    marks: ReadonlyMap<string, ChangeMark>;
    label: string;
    onPick: (path: string) => void;
}) {
    const i18n = useTranslation();
    const viewed = commitView?.commit ?? null;
    if (commitView && viewed) {
        return (
            <CommitFileList
                commit={viewed}
                files={commitView.files}
                selectedPath={commitView.file?.path ?? null}
                onSelect={commitView.open}
                onBack={commitView.leave}
            />
        );
    }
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
            {/* the tree and Recent in the mono font, as an editor's explorer */}
            <div className={`min-h-0 flex-1 ${view === 'list' ? '' : 'font-mono text-[12.5px]'}`}>
                {view === 'list' ? (
                    <FileList
                        files={changes.files}
                        selectedKey={changes.selectedKey}
                        onSelect={changes.onSelect}
                    />
                ) : view === 'tree' ? (
                    <FileTree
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

/** Across the panel, above the files, while their read was cut: too many to list. */
export function TooManyFiles() {
    const i18n = useTranslation();
    return (
        <div className="border-b border-ui-border bg-ui-warning-soft px-3 py-2 text-sm text-ui-warning-soft-text">
            {i18n.t('files.tooMany')}
        </div>
    );
}
