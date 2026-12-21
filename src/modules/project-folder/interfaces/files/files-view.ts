import type { MessageKey, Translator } from '@/shared/i18n';
import type { useSelectedFile } from '../../application/selection';
import { fittingRowsWidth } from './list/list-layout';
import { recentFittingWidth } from './recent/recent-layout';
import type { RecentListState } from './recent/use-recent-list';
import { fittingWidth } from './tree/tree-layout';
import type { FileTreeState } from './tree/use-file-tree';

/**
 * What Files' sidebar shows: a repository's changes and commits (`list`, Git) or its tree, a
 * folder without git's files by their last change (`recent`) or its tree.
 */
export type FilesView = 'list' | 'tree' | 'recent';

/** Each view's name, in the sidebar's switch. */
export const VIEW_LABELS: Readonly<Record<FilesView, MessageKey>> = {
    list: 'files.view.git',
    tree: 'files.view.files',
    recent: 'files.view.recent',
};

/** What fits every row the view shows whole, measured in the sidebar. */
export function fittingOf(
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
