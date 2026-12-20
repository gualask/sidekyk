import type { ChangedFile } from './project-folder.types';
import type { FileLines } from './targets';
import { changeOf, fileKey } from './tree/file-groups';

/**
 * The file shown of a project, one across the Files panel's views: the list selects it, the tree
 * and Recent reveal it, the viewer shows it. A changed file of the list (the first while none is
 * picked), or a file by its path (the tree's, the palette's, a note's), a change while it is one;
 * `lines`, those a note named, which the viewer marks until another file is picked.
 */
export type Selection =
    | { kind: 'change'; key: string | null }
    | { kind: 'path'; path: string; lines: FileLines | null };

export const FIRST_CHANGE: Selection = { kind: 'change', key: null };

/** The selection of a file asked for by its path, and maybe some of its lines. */
export function selectionOf(path: string, lines: FileLines | null = null): Selection {
    return { kind: 'path', path, lines };
}

/**
 * What a selection shows among the changed files, in the list's order: the change, if it is one,
 * and the path the tree reveals, a deleted file's too (the tree lays it in). A changed file that
 * left the list (committed, reverted) hands the selection to the first. A deleted file has no
 * lines to mark.
 */
export function selectedFile(
    selection: Selection,
    ordered: readonly ChangedFile[],
): { change: ChangedFile | null; path: string | null; lines: FileLines | null } {
    if (selection.kind === 'path') {
        const change = changeOf(ordered, selection.path);
        const lines = change?.kind === 'deleted' ? null : selection.lines;
        return { change, path: selection.path, lines };
    }
    const change = ordered.find((file) => fileKey(file) === selection.key) ?? ordered[0] ?? null;
    return { change, path: change?.path ?? null, lines: null };
}
