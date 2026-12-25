import { describe, expect, it } from 'vitest';
import type { ChangedFile } from './project-folder.types';
import { FIRST_CHANGE, type Selection, selectedFile, selectionOf } from './selection';
import { changedFile } from './testing';
import { orderedFiles } from './tree/file-groups';

function file(path: string, change: Partial<ChangedFile> = {}): ChangedFile {
    return changedFile(path, change);
}

const ordered = orderedFiles([file('b.ts'), file('a.ts'), file('gone.ts', { kind: 'deleted' })]);

describe('selection', () => {
    it('shows the first change until one is picked, and its path in the tree', () => {
        const shown = selectedFile(FIRST_CHANGE, ordered);
        expect(shown.change?.path).toBe('a.ts');
        expect(shown.path).toBe('a.ts');
        expect(selectedFile(FIRST_CHANGE, [])).toEqual({ change: null, path: null, lines: null });
    });

    it('keeps the first change shown while it is one, then shows the next first', () => {
        const shown: Selection = { kind: 'first', path: 'b.ts' };
        expect(selectedFile(shown, ordered).path).toBe('b.ts');
        const staged = orderedFiles([file('a.ts'), file('b.ts', { area: 'staged' })]);
        expect(selectedFile(shown, staged).change?.area).toBe('staged');
        expect(selectedFile(shown, orderedFiles([file('c.ts'), file('a.ts')])).path).toBe('a.ts');
    });

    it('keeps a change picked as it goes to another area, or is a change no more', () => {
        const picked: Selection = { kind: 'change', area: 'unstaged', path: 'b.ts' };
        const both = orderedFiles([file('a.ts'), file('b.ts', { area: 'staged' }), file('b.ts')]);
        expect(selectedFile(picked, both).change?.area).toBe('unstaged');
        expect(selectedFile({ ...picked, area: 'staged' }, both).change?.area).toBe('staged');
        // staged
        const staged = both.filter((change) => change.path !== 'b.ts' || change.area === 'staged');
        expect(selectedFile(picked, staged).change?.area).toBe('staged');
        // committed or reverted
        const left = both.filter((change) => change.path !== 'b.ts');
        expect(selectedFile(picked, left)).toEqual({ change: null, path: 'b.ts', lines: null });
    });

    it('reveals a deleted file in the tree, which lays it in', () => {
        const picked = selectedFile({ kind: 'change', area: 'unstaged', path: 'gone.ts' }, ordered);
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
        const change: Selection = { kind: 'change', area: 'unstaged', path: 'b.ts' };
        expect(selectedFile(change, ordered).lines).toBeNull();
        // a deleted file shows no lines
        const gone = selectionOf('gone.ts', { first: 1, last: 1 });
        expect(selectedFile(gone, ordered).lines).toBeNull();
    });
});
