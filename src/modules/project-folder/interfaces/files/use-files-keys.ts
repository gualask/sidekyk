import { useTranslation } from '@/shared/i18n';
import type { PanelProps } from '@/shared/panels/panel';
import { useWindowKeys } from '@/shared/ui/hooks/use-window-keys';
import { isOwnKey } from '@/shared/ui/keys';
import { useShowToast } from '@/shared/ui/toasts';
import type { useCommitView } from '../../application/commit-view';
import { leftToTiles, listMove } from '../../domain/keys';
import type { ChangedFile } from '../../domain/project-folder.types';
import { fileKey } from '../../domain/tree/file-groups';
import { changesInRows, treeMove } from '../../domain/tree/file-tree';
import { recentMove } from '../../domain/tree/recent-files';
import type { FilesView } from './FilesActions';
import type { RecentListState } from './recent/use-recent-list';
import { commitFileKey } from './shown-key';
import type { FileTreeState } from './tree/use-file-tree';

/** A changed file `n`/`p` goes to: the key it shows under, and its opening. */
interface NextFile {
    key: string;
    open: () => void;
}

/**
 * The keys of Files while its panel is selected (`active`), in the view shown: the list's
 * (`listMove`) through the changed files or the commit's, the tree's (`treeMove`), Recent's
 * (`recentMove`), but in a tile those it leaves to the workspace (`leftToTiles`). Before the
 * workspace's keys, so that `↵` opens what the tree or Recent selects instead of zooming, and
 * `Esc` leaves a commit before it zooms out. In a tile, and in the list, a file moved to is the
 * one shown (`openFile`). The step it returns, for `n`/`p` past a file's last or first change,
 * opens the next or previous changed file in the order shown (the list's, or the tree's rows) on
 * its first change or its last, a word saying so at either end.
 */
export function useFilesKeys({
    active,
    place,
    view,
    commitView,
    files,
    change,
    tree,
    recent,
    setChange,
    pick,
    openFile,
    openAt,
}: {
    active: boolean;
    place: PanelProps['place'];
    view: FilesView;
    commitView: ReturnType<typeof useCommitView>;
    /** The changed files, in the list's order. */
    files: readonly ChangedFile[];
    /** The change shown, if the file shown is one. */
    change: ChangedFile | null;
    tree: FileTreeState;
    recent: RecentListState;
    /** Shows a change of the list. */
    setChange: (file: ChangedFile) => void;
    /** Opens a file as `↵` does. */
    pick: (path: string) => void;
    /** Shows a file by its path. */
    openFile: (path: string) => void;
    /** Opens the file shown under a key on one of its hunks, -1 its last. */
    openAt: (key: string, hunk: number) => void;
}): (step: 1 | -1) => void {
    const i18n = useTranslation();
    const viewed = commitView.commit;
    // the changed file `step` away from the one shown, in the order shown
    const nextFile = (step: number): NextFile | null => {
        if (viewed) {
            const next = commitView.neighbour(step);
            if (!next) return null;
            return { key: commitFileKey(viewed.sha, next.path), open: () => commitView.open(next) };
        }
        if (view === 'list') {
            const next = files[(change ? files.indexOf(change) : -1) + step];
            return next ? { key: fileKey(next), open: () => setChange(next) } : null;
        }
        const order = changesInRows(tree.rows, files);
        const at = change ? order.findIndex((file) => file.path === change.path) : -1;
        const next = order[at < 0 && step < 0 ? order.length - 1 : at + step];
        return next ? { key: fileKey(next), open: () => openFile(next.path) } : null;
    };

    // a key moves in the view shown: true when it did, and the key is taken
    const moveInList = (key: string): boolean => {
        const move = listMove(key);
        const step = move === 'next' ? 1 : move === 'previous' ? -1 : 0;
        const next = step === 0 ? null : nextFile(step);
        next?.open();
        return next !== null;
    };
    const moveInRecent = (key: string): boolean => {
        const move = recentMove(recent.listed.rows, recent.selected, key);
        if (!move) return false;
        if (move.kind === 'open') pick(move.path);
        else if (place === 'tile') openFile(move.path);
        else recent.select(move.path);
        return true;
    };
    const moveInTree = (key: string): boolean => {
        const move = treeMove(tree.rows, tree.selected, key);
        if (!move) return false;
        if (move.kind === 'toggle') tree.toggle(move.path);
        else if (move.kind === 'open') pick(move.path);
        else if (place === 'tile' && !move.folder) openFile(move.path);
        else tree.select(move.path);
        return true;
    };
    const move = (key: string): boolean => {
        if (viewed || view === 'list') return moveInList(key);
        return view === 'recent' ? moveInRecent(key) : moveInTree(key);
    };
    useWindowKeys(
        (event) => {
            if (!active || event.defaultPrevented || !isOwnKey(event)) return;
            // `Esc` is progressive: it leaves the commit before it zooms out
            if (event.key === 'Escape' && viewed) {
                event.preventDefault();
                commitView.leave();
                return;
            }
            if (place === 'tile' && leftToTiles(event.key)) return;
            if (move(event.key)) event.preventDefault();
        },
        { capture: true },
    );

    // `n`/`p` past a file's last or first change: the next or previous changed file, on its first
    // change or its last; at either end, a word says so
    const showToast = useShowToast();
    return (step) => {
        const next = nextFile(step);
        if (!next) {
            showToast({ title: i18n.t(step > 0 ? 'changes.last' : 'changes.first') });
            return;
        }
        next.open();
        openAt(next.key, step > 0 ? 0 : -1);
    };
}
