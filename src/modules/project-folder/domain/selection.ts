import type { ChangeArea, ChangedFile } from './project-folder.types';
import type { FileLines } from './targets';
import { changeOf, fileKey } from './tree/file-groups';

/**
 * The file shown of a folder, one across the Files panel's views: the list selects it, the tree
 * and Recent reveal it, the viewer shows it. Only the user changes it: a file picked, in the list
 * (`change`, in its area) or by its path (`path`: the tree's, the palette's, a note's), stays
 * whatever happens to it. Until one is picked (`first`) it is the first change, the one shown so
 * far (`path`) while it is a change. `lines`, those a note named, which the viewer marks until
 * another file is picked.
 */
export type Selection =
    | { kind: 'first'; path: string | null }
    | { kind: 'change'; area: ChangeArea; path: string }
    | { kind: 'path'; path: string; lines: FileLines | null };

export const FIRST_CHANGE: Selection = { kind: 'first', path: null };

/** The selection of a file asked for by its path, and maybe some of its lines. */
export function selectionOf(path: string, lines: FileLines | null = null): Selection {
    return { kind: 'path', path, lines };
}

/**
 * What a selection shows among the changed files, in the list's order: the change, if it is one,
 * and the path the tree reveals, a deleted file's too (the tree lays it in). A change picked in an
 * area it left, as after a `git add`, shows in the one it is in now. A deleted file has no lines to
 * mark.
 */
export function selectedFile(
    selection: Selection,
    ordered: readonly ChangedFile[],
): { change: ChangedFile | null; path: string | null; lines: FileLines | null } {
    const { path } = selection;
    const at = path === null ? null : changeOf(ordered, path);
    if (selection.kind === 'first') {
        const change = at ?? ordered[0] ?? null;
        return { change, path: change?.path ?? null, lines: null };
    }
    if (selection.kind === 'change') {
        const picked = ordered.find((file) => fileKey(file) === fileKey(selection));
        return { change: picked ?? at, path, lines: null };
    }
    return { change: at, path, lines: at?.kind === 'deleted' ? null : selection.lines };
}
