import { describe, expect, it } from 'vitest';
import type { ChangedFile } from './project-folder.types';
import { FIRST_CHANGE, selectedFile, selectionOf } from './selection';
import { changedFile } from './testing';
import { orderedFiles } from './tree/file-groups';

function file(path: string, kind: ChangedFile['kind'] = 'modified'): ChangedFile {
    return changedFile(path, { kind });
}

const ordered = orderedFiles([file('b.ts'), file('a.ts'), file('gone.ts', 'deleted')]);

describe('selection', () => {
    it('shows the first change until one is picked, and its path in the tree', () => {
        const shown = selectedFile(FIRST_CHANGE, ordered);
        expect(shown.change?.path).toBe('a.ts');
        expect(shown.path).toBe('a.ts');
        expect(selectedFile({ kind: 'change', key: 'unstaged:left.ts' }, ordered).path).toBe(
            'a.ts',
        );
    });

    it('reveals a deleted file in the tree, which lays it in', () => {
        const picked = selectedFile({ kind: 'change', key: 'unstaged:gone.ts' }, ordered);
        expect(picked.change?.kind).toBe('deleted');
        expect(picked.path).toBe('gone.ts');
        const fromTree = selectedFile(selectionOf('gone.ts'), ordered);
        expect(fromTree.change?.kind).toBe('deleted');
        expect(fromTree.path).toBe('gone.ts');
    });

    it('shows a path of the tree as a change while it is one', () => {
        expect(selectedFile(selectionOf('b.ts'), ordered).change?.path).toBe('b.ts');
        expect(selectedFile(selectionOf('README.md'), ordered)).toEqual({
            change: null,
            path: 'README.md',
            lines: null,
        });
    });

    it('keeps the lines a note named until another file is picked', () => {
        const named = selectionOf('a.ts', { first: 3, last: 5 });
        expect(selectedFile(named, ordered).lines).toEqual({ first: 3, last: 5 });
        expect(selectedFile(selectionOf('b.ts'), ordered).lines).toBeNull();
        expect(selectedFile({ kind: 'change', key: 'unstaged:b.ts' }, ordered).lines).toBeNull();
        // a deleted file shows no lines
        const gone = selectionOf('gone.ts', { first: 1, last: 1 });
        expect(selectedFile(gone, ordered).lines).toBeNull();
    });
});
