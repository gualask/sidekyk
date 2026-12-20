import type { ChangeMark } from '@/shared/git/change-mark';
import { listMove } from '../keys';
import type { ChangedFile, ChangeKind, Directory } from '../project-folder.types';
import { changesByPath } from './file-groups';

/**
 * The Files panel's tree as one flat list, so only the rows on screen are rendered: the entries of
 * the open folders, each under its folder. `more` stands for the entries a large folder does not
 * list. `ignored`: hidden by git's rules, shown dimmed.
 */
export type TreeRow =
    | {
          kind: 'folder';
          name: string;
          path: string;
          depth: number;
          open: boolean;
          ignored: boolean;
      }
    | { kind: 'file'; name: string; path: string; depth: number; ignored: boolean }
    | { kind: 'more'; count: number; depth: number; path: string };

/** What a folder holds, once read. */
export type ReadDirectory = (path: string) => Directory | undefined;

/**
 * The root, then every open folder in an open folder, as far as the tree is read: those that show,
 * with a filter (`only`, as `treeRows`) those it keeps.
 */
export function foldersToRead(
    open: ReadonlySet<string>,
    read: ReadDirectory,
    only: ((path: string) => boolean) | null = null,
): string[] {
    const folders: string[] = [];
    const walk = (path: string) => {
        folders.push(path);
        for (const entry of read(path)?.entries ?? []) {
            const shown = !only || (!entry.ignored && only(entry.path));
            if (entry.folder && shown && open.has(entry.path)) walk(entry.path);
        }
    };
    walk('');
    return folders;
}

/**
 * The rows of the open folders, as far as they are read. With a filter (`only`), the entries it
 * keeps alone: no ignored entry, nor the count of what a folder does not list; the others are the
 * same rows, a folder sharing its row with those inside it as without the filter.
 */
export function treeRows(
    open: ReadonlySet<string>,
    read: ReadDirectory,
    only: ((path: string) => boolean) | null = null,
): TreeRow[] {
    const rows: TreeRow[] = [];
    const walk = (path: string, depth: number) => {
        const directory = read(path);
        if (!directory) return;
        for (const { name, path: entryPath, folder, ignored } of directory.entries) {
            if (only && (ignored || !only(entryPath))) continue;
            if (!folder) {
                rows.push({ kind: 'file', name, path: entryPath, depth, ignored });
                continue;
            }
            const isOpen = open.has(entryPath);
            rows.push({ kind: 'folder', name, path: entryPath, depth, open: isOpen, ignored });
            if (isOpen) walk(entryPath, depth + 1);
        }
        if (directory.more > 0 && !only) {
            rows.push({ kind: 'more', count: directory.more, depth, path: `${path}/…` });
        }
    };
    walk('', 0);
    return rows;
}

/** The deleted files among the changes, each once, sorted: the tree lays them in their folders. */
export function deletedPaths(files: readonly ChangedFile[]): string[] {
    const deleted = files.filter((file) => file.kind === 'deleted').map((file) => file.path);
    return [...new Set(deleted)].sort((a, b) => (a < b ? -1 : Number(a > b)));
}

/** The paths below the folder at `path`, all of them below the root (`''`). */
export function pathsBelow(paths: readonly string[], path: string): readonly string[] {
    if (path === '') return paths;
    const folder = `${path}/`;
    return paths.filter((each) => each.startsWith(folder));
}

/** The folders above the changed files, each once: those the tree opens on the changes. */
export function foldersOfChanges(files: readonly ChangedFile[]): string[] {
    return [...new Set(files.flatMap((file) => foldersAbove(file.path)))];
}

/** The folders above a path, outermost first. */
export function foldersAbove(path: string): string[] {
    const parts = path.split('/');
    return parts.slice(0, -1).map((_, index) => parts.slice(0, index + 1).join('/'));
}

const NEW_KINDS: ReadonlySet<ChangeKind> = new Set(['untracked', 'added', 'renamed', 'copied']);

/**
 * How a change of `kind` marks its file: deleted, new (untracked, added, renamed, copied), or
 * edited. A file changed in both areas takes the working tree's mark (`changeMarks`). The
 * backend's palette marks by the same rules (`marks_by_path` in
 * `src-tauri/crates/core/src/project_folder/domain/search/mod.rs`: change both together).
 */
export function changeMarkOf(kind: ChangeKind): ChangeMark {
    if (kind === 'deleted') return 'deleted';
    return NEW_KINDS.has(kind) ? 'added' : 'modified';
}

/**
 * The mark of every changed file, deleted ones included (the tree lays them in), and of every
 * folder above one. A file staged and changed again takes the working tree's mark, as on disk; a
 * folder takes the strongest change inside it, an edit over a new file, and a deletion edits it.
 */
export function changeMarks(files: readonly ChangedFile[]): ReadonlyMap<string, ChangeMark> {
    const ofFiles = new Map<string, ChangeMark>();
    for (const file of files) {
        if (file.area !== 'staged' || !ofFiles.has(file.path)) {
            ofFiles.set(file.path, changeMarkOf(file.kind));
        }
    }
    const marks = new Map(ofFiles);
    for (const [path, mark] of ofFiles) {
        const inside = mark === 'deleted' ? 'modified' : mark;
        for (const folder of foldersAbove(path)) {
            if (marks.get(folder) !== 'modified') marks.set(folder, inside);
        }
    }
    return marks;
}

/**
 * The changes of the files among the rows, top to bottom, each the one its file opens: the order
 * `n`/`p` go through in the tree. A file in a closed folder has no row, and is skipped.
 */
export function changesInRows(
    rows: readonly TreeRow[],
    ordered: readonly ChangedFile[],
): ChangedFile[] {
    const changes = changesByPath(ordered);
    return rows.flatMap((row) => {
        const change = row.kind === 'file' ? changes.get(row.path) : undefined;
        return change ? [change] : [];
    });
}

/** What a key does in the tree. */
export type TreeMove =
    | { kind: 'select'; path: string; folder: boolean }
    | { kind: 'toggle'; path: string }
    | { kind: 'open'; path: string };

/** The rows a selection can be on: every row but the count of what a folder does not list. */
function selectable(row: TreeRow | undefined): row is Exclude<TreeRow, { kind: 'more' }> {
    return row !== undefined && row.kind !== 'more';
}

/**
 * As in VS Code: the list's keys (`listMove`) move, and open a file or open and close a folder;
 * `→` opens a folder or goes into it, `←` closes it or goes up to the folder above. Nothing for
 * any other key, or where the selection cannot go.
 */
export function treeMove(
    rows: readonly TreeRow[],
    selected: string | null,
    key: string,
): TreeMove | null {
    const at = rows.findIndex((row) => row.kind !== 'more' && row.path === selected);
    const row = rows[at];
    const select = (index: number, step: number): TreeMove | null => {
        for (let i = index; i >= 0 && i < rows.length; i += step) {
            const candidate = rows[i];
            if (selectable(candidate)) {
                return {
                    kind: 'select',
                    path: candidate.path,
                    folder: candidate.kind === 'folder',
                };
            }
        }
        return null;
    };
    const move = listMove(key);
    if (move === 'next') return select(at < 0 ? 0 : at + 1, 1);
    if (move === 'previous') return select(at < 0 ? 0 : at - 1, at < 0 ? 1 : -1);
    if (!selectable(row)) return null;
    if (key === 'ArrowRight') {
        if (row.kind !== 'folder') return null;
        return row.open ? select(at + 1, 1) : { kind: 'toggle', path: row.path };
    }
    if (key === 'ArrowLeft') {
        if (row.kind === 'folder' && row.open) return { kind: 'toggle', path: row.path };
        const above = rows.slice(0, at).findLastIndex((other) => other.depth < row.depth);
        return above < 0 ? null : select(above, -1);
    }
    if (move === 'open') {
        return row.kind === 'folder'
            ? { kind: 'toggle', path: row.path }
            : { kind: 'open', path: row.path };
    }
    return null;
}
