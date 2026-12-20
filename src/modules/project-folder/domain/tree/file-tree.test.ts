import { describe, expect, it } from 'vitest';
import type { ChangedFile, ChangeKind, Directory } from '../project-folder.types';
import { changedFile } from '../testing';
import { orderedFiles } from './file-groups';
import {
    changeMarkOf,
    changeMarks,
    changesInRows,
    deletedPaths,
    foldersAbove,
    foldersOfChanges,
    foldersToRead,
    pathsBelow,
    type TreeRow,
    treeMove,
    treeRows,
} from './file-tree';

const DIRECTORIES: Record<string, Directory> = {
    '': {
        entries: [
            { name: 'src/modules', path: 'src/modules', folder: true, ignored: false },
            { name: 'docs', path: 'docs', folder: true, ignored: false },
            { name: 'README.md', path: 'README.md', folder: false, ignored: false },
        ],
        more: 0,
        truncated: false,
    },
    'src/modules': {
        entries: [
            { name: 'cart', path: 'src/modules/cart', folder: true, ignored: false },
            { name: 'index.ts', path: 'src/modules/index.ts', folder: false, ignored: false },
        ],
        more: 2,
        truncated: false,
    },
    'src/modules/cart': {
        entries: [
            { name: 'total.ts', path: 'src/modules/cart/total.ts', folder: false, ignored: false },
        ],
        more: 0,
        truncated: false,
    },
};

const read = (path: string) => DIRECTORIES[path];

function shown(rows: readonly TreeRow[]): string[] {
    return rows.map((row) =>
        row.kind === 'more'
            ? `${'  '.repeat(row.depth)}+${row.count}`
            : `${'  '.repeat(row.depth)}${row.name}${row.kind === 'folder' && row.open ? '/' : ''}`,
    );
}

describe('treeRows', () => {
    it('keeps what git ignores on its rows, to dim them', () => {
        const directories: Record<string, Directory> = {
            '': {
                entries: [
                    { name: 'node_modules', path: 'node_modules', folder: true, ignored: true },
                    { name: 'src', path: 'src', folder: true, ignored: false },
                ],
                more: 0,
                truncated: false,
            },
            node_modules: {
                entries: [
                    { name: 'react', path: 'node_modules/react', folder: true, ignored: true },
                ],
                more: 0,
                truncated: false,
            },
        };
        const rows = treeRows(new Set(['node_modules']), (path) => directories[path]);
        expect(rows.map((row) => row.kind !== 'more' && row.ignored)).toEqual([true, true, false]);
    });

    it('lists the open folders under their folder, and what a large one leaves out', () => {
        const open = new Set(['src/modules', 'src/modules/cart']);
        expect(shown(treeRows(open, read))).toEqual([
            'src/modules/',
            '  cart/',
            '    total.ts',
            '  index.ts',
            '  +2',
            'docs',
            'README.md',
        ]);
    });

    it('shows nothing inside a folder not read yet', () => {
        expect(shown(treeRows(new Set(['docs']), read))).toEqual([
            'src/modules',
            'docs/',
            'README.md',
        ]);
    });

    it('keeps only the entries the filter does, the same rows, no ignored ones or count', () => {
        const directories: Record<string, Directory> = {
            ...DIRECTORIES,
            '': {
                entries: [
                    { name: 'dist', path: 'dist', folder: true, ignored: true },
                    ...(DIRECTORIES['']?.entries ?? []),
                ],
                more: 3,
                truncated: false,
            },
        };
        const changed = new Set(['src/modules', 'src/modules/cart', 'src/modules/cart/total.ts']);
        const open = new Set(['src/modules', 'src/modules/cart', 'docs']);
        const rows = treeRows(
            open,
            (path) => directories[path],
            (path) => changed.has(path),
        );
        // the folder sharing its row with the one inside it keeps it
        expect(shown(rows)).toEqual(['src/modules/', '  cart/', '    total.ts']);
        // the same rows as without the filter, fewer
        const whole = treeRows(open, (path) => directories[path]);
        expect(whole).toEqual(expect.arrayContaining(rows));
        expect(shown(whole)).toContain('+3');
        expect(shown(whole)).toContain('dist');
    });

    it('reads only the open folders that show', () => {
        expect(foldersToRead(new Set(['src/modules/cart']), read)).toEqual(['']);
        expect(foldersToRead(new Set(['src/modules', 'src/modules/cart', 'docs']), read)).toEqual([
            '',
            'src/modules',
            'src/modules/cart',
            'docs',
        ]);
        // with a filter, only the open folders it keeps
        const only = (path: string) => path.startsWith('src');
        expect(foldersToRead(new Set(['src/modules', 'docs']), read, only)).toEqual([
            '',
            'src/modules',
        ]);
    });
});

describe('changesInRows', () => {
    it('goes through the changed files shown, top to bottom, skipping closed folders', () => {
        const directories: Record<string, Directory> = {
            '': {
                entries: [
                    { name: 'closed', path: 'closed', folder: true, ignored: false },
                    { name: 'src', path: 'src', folder: true, ignored: false },
                    { name: 'b.ts', path: 'b.ts', folder: false, ignored: false },
                    { name: 'README.md', path: 'README.md', folder: false, ignored: false },
                ],
                more: 0,
                truncated: false,
            },
            src: {
                entries: [
                    { name: 'a.ts', path: 'src/a.ts', folder: false, ignored: false },
                    { name: 'gone.ts', path: 'src/gone.ts', folder: false, ignored: false },
                ],
                more: 0,
                truncated: false,
            },
        };
        const rows = treeRows(new Set(['src']), (path) => directories[path]);
        const ordered = orderedFiles([
            changedFile('b.ts', { area: 'staged' }),
            changedFile('b.ts'),
            changedFile('src/a.ts'),
            changedFile('src/gone.ts', { kind: 'deleted' }),
            changedFile('closed/x.ts'),
        ]);
        expect(changesInRows(rows, ordered).map((file) => `${file.area}:${file.path}`)).toEqual([
            'unstaged:src/a.ts',
            'unstaged:src/gone.ts',
            'unstaged:b.ts',
        ]);
    });
});

describe('deleted paths', () => {
    it('lists each deleted file once, sorted, and those below a folder', () => {
        const deleted = deletedPaths([
            changedFile('src/z.ts', { kind: 'deleted' }),
            changedFile('src/a.ts', { kind: 'deleted', area: 'staged' }),
            changedFile('src/a.ts', { kind: 'deleted' }),
            changedFile('srcs/b.ts', { kind: 'deleted' }),
            changedFile('src/kept.ts'),
        ]);
        expect(deleted).toEqual(['src/a.ts', 'src/z.ts', 'srcs/b.ts']);
        expect(pathsBelow(deleted, '')).toEqual(deleted);
        expect(pathsBelow(deleted, 'src')).toEqual(['src/a.ts', 'src/z.ts']);
    });
});

describe('foldersOfChanges', () => {
    it('names each folder above a changed file once', () => {
        expect(
            foldersOfChanges([
                changedFile('src/cart/a.ts'),
                changedFile('src/cart/b.ts', { area: 'staged' }),
                changedFile('src/util/c.ts', { kind: 'deleted' }),
                changedFile('README.md'),
            ]),
        ).toEqual(['src', 'src/cart', 'src/util']);
    });
});

describe('foldersAbove', () => {
    it('names every folder above a path, outermost first', () => {
        expect(foldersAbove('src/modules/cart/total.ts')).toEqual([
            'src',
            'src/modules',
            'src/modules/cart',
        ]);
        expect(foldersAbove('README.md')).toEqual([]);
    });
});

describe('changeMarkOf', () => {
    it('marks a deleted file deleted, every kind of new file added, any other edited', () => {
        const kinds: ChangeKind[] = [
            'added',
            'modified',
            'deleted',
            'renamed',
            'copied',
            'type-changed',
            'untracked',
            'conflicted',
        ];
        expect(Object.fromEntries(kinds.map((kind) => [kind, changeMarkOf(kind)]))).toEqual({
            added: 'added',
            modified: 'modified',
            deleted: 'deleted',
            renamed: 'added',
            copied: 'added',
            'type-changed': 'modified',
            untracked: 'added',
            conflicted: 'modified',
        });
    });
});

describe('changeMarks', () => {
    const file = (path: string, kind: ChangedFile['kind']): ChangedFile =>
        changedFile(path, { area: kind === 'untracked' ? 'untracked' : 'unstaged', kind });

    it('marks files and the folders above them, an edit over a new file', () => {
        const marks = changeMarks([
            file('src/cart/new.ts', 'untracked'),
            file('src/cart/total.ts', 'modified'),
            file('src/util/fresh.ts', 'untracked'),
            // every kind of new file is new
            file('staged/a.ts', 'added'),
            file('moved/b.ts', 'renamed'),
            file('copied/c.ts', 'copied'),
        ]);
        expect(Object.fromEntries(marks)).toEqual({
            'src/cart/new.ts': 'added',
            'src/cart/total.ts': 'modified',
            'src/cart': 'modified',
            src: 'modified',
            'src/util/fresh.ts': 'added',
            'src/util': 'added',
            'staged/a.ts': 'added',
            staged: 'added',
            'moved/b.ts': 'added',
            moved: 'added',
            'copied/c.ts': 'added',
            copied: 'added',
        });
    });

    it('marks a deleted file deleted, and the folders above it edited', () => {
        const marks = changeMarks([
            file('old/gone.ts', 'deleted'),
            file('src/new/fresh.ts', 'untracked'),
            file('src/new/stale.ts', 'deleted'),
        ]);
        expect(Object.fromEntries(marks)).toEqual({
            'old/gone.ts': 'deleted',
            old: 'modified',
            'src/new/fresh.ts': 'added',
            'src/new/stale.ts': 'deleted',
            'src/new': 'modified',
            src: 'modified',
        });
    });

    it('marks a file staged and changed again as the working tree has it', () => {
        const staged = (path: string, kind: ChangedFile['kind']) =>
            changedFile(path, { area: 'staged', kind });
        const marks = changeMarks([
            // staged, then deleted from disk; in either order
            staged('a.ts', 'modified'),
            file('a.ts', 'deleted'),
            file('b.ts', 'deleted'),
            staged('b.ts', 'added'),
            // deleted from the index, then written again
            staged('c.ts', 'deleted'),
            file('c.ts', 'untracked'),
            staged('d.ts', 'added'),
        ]);
        expect(Object.fromEntries(marks)).toEqual({
            'a.ts': 'deleted',
            'b.ts': 'deleted',
            'c.ts': 'added',
            'd.ts': 'added',
        });
    });
});

describe('treeMove', () => {
    const open = new Set(['src/modules']);
    const rows = treeRows(open, read);

    it('moves up and down, past what a folder does not list', () => {
        expect(treeMove(rows, null, 'j')).toEqual({
            kind: 'select',
            path: 'src/modules',
            folder: true,
        });
        expect(treeMove(rows, 'src/modules/index.ts', 'ArrowDown')).toEqual({
            kind: 'select',
            path: 'docs',
            folder: true,
        });
        expect(treeMove(rows, 'docs', 'k')).toEqual({
            kind: 'select',
            path: 'src/modules/index.ts',
            folder: false,
        });
        expect(treeMove(rows, 'README.md', 'ArrowDown')).toBeNull();
    });

    it('opens a folder, then goes into it; closes it, then goes up', () => {
        expect(treeMove(rows, 'src/modules/cart', 'ArrowRight')).toEqual({
            kind: 'toggle',
            path: 'src/modules/cart',
        });
        expect(treeMove(rows, 'src/modules', 'ArrowRight')).toEqual({
            kind: 'select',
            path: 'src/modules/cart',
            folder: true,
        });
        expect(treeMove(rows, 'src/modules/index.ts', 'ArrowLeft')).toEqual({
            kind: 'select',
            path: 'src/modules',
            folder: true,
        });
        expect(treeMove(rows, 'src/modules', 'ArrowLeft')).toEqual({
            kind: 'toggle',
            path: 'src/modules',
        });
        expect(treeMove(rows, 'docs', 'ArrowLeft')).toBeNull();
    });

    it('opens a file, or opens and closes a folder', () => {
        expect(treeMove(rows, 'README.md', 'Enter')).toEqual({ kind: 'open', path: 'README.md' });
        expect(treeMove(rows, 'docs', 'Enter')).toEqual({ kind: 'toggle', path: 'docs' });
        expect(treeMove(rows, 'docs', ' ')).toEqual({ kind: 'toggle', path: 'docs' });
        expect(treeMove(rows, 'README.md', 'x')).toBeNull();
    });
});
