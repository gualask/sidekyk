import { useEffect, useEffectEvent, useMemo } from 'react';
import type { ChangeMark } from '@/shared/git/change-mark';
import { useSessionState } from '@/shared/ui/session-state';
import { useTreeDirectories } from '../../../application/queries/file-reads';
import type { ChangedFile } from '../../../domain/project-folder.types';
import {
    deletedPaths,
    foldersAbove,
    foldersOfChanges,
    treeRows,
} from '../../../domain/tree/file-tree';

/** The tree of a project, kept for the session. */
interface TreeState {
    /** The folders open, by path. A folder closed above keeps its own open. */
    open: ReadonlySet<string>;
    /** The row the keyboard is on: the file shown, or a folder moved to. */
    selected: string | null;
    /** The folders holding changes were opened, as the tree first showed. */
    changesOpened: boolean;
}

const CLOSED: TreeState = { open: new Set(), selected: null, changesOpened: false };

/** What the tree shows of the changes. */
export interface TreeChanges {
    /** The changed files in the list's order: null until they are read, none without git. */
    files: readonly ChangedFile[] | null;
    /** How each changed file, and each folder above one, is marked (`changeMarks`). */
    marks: ReadonlyMap<string, ChangeMark>;
    /** The filter: only the changed files show, and the folders above them. */
    only: boolean;
}

/**
 * The tree of a folder, kept for the session: its folders open, its row selected, and the rows
 * of the folders read so far, the deleted files laid in, all of them or the filter's, read only
 * while the tree shows (`shown`). The folders holding changes open as the tree first shows in the
 * session, and as the filter turns on (`openChanges`); otherwise each folder keeps its state
 * across the filter.
 */
export function useFileTree(folderId: string, changes: TreeChanges, shown: boolean) {
    const [state, setState] = useSessionState<TreeState>(`tree:${folderId}`, CLOSED);
    const { open, selected, changesOpened } = state;
    const { files, marks, only } = changes;
    const deleted = useMemo(() => deletedPaths(files ?? []), [files]);
    const filter = useMemo(() => (only ? (path: string) => marks.has(path) : null), [only, marks]);
    // read only while the tree shows
    const { read, error } = useTreeDirectories(folderId, open, deleted, filter, shown);
    const rows = useMemo(() => treeRows(open, read, filter), [open, read, filter]);

    const openChanges = () =>
        setState((current) => ({
            ...current,
            open: new Set([...current.open, ...foldersOfChanges(files ?? [])]),
            changesOpened: true,
        }));
    const openOnFirstShow = useEffectEvent(openChanges);
    const firstShow = shown && files !== null && !changesOpened;
    useEffect(() => {
        if (firstShow) openOnFirstShow();
    }, [firstShow]);

    return {
        open,
        selected,
        rows,
        error,
        /** The read of the top folder was cut: it has too many files. */
        truncated: () => read('')?.truncated ?? false,
        /** The folders above `path` open, and its row selected. */
        reveal: (path: string) =>
            setState((current) => ({
                ...current,
                open: new Set([...current.open, ...foldersAbove(path)]),
                selected: path,
            })),
        /** A folder opened or closed, and its row selected. */
        toggle: (path: string) =>
            setState((current) => {
                const next = new Set(current.open);
                if (!next.delete(path)) next.add(path);
                return { ...current, open: next, selected: path };
            }),
        select: (path: string) => setState((current) => ({ ...current, selected: path })),
        /** Every folder closed, as VS Code's "Collapse Folders in Explorer". */
        collapse: () => setState((current) => ({ ...current, open: new Set() })),
        /** The folders holding changes opened: as the filter turns on. */
        openChanges,
    };
}

export type FileTreeState = ReturnType<typeof useFileTree>;
