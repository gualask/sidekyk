import { describe, expect, it } from 'vitest';
import type { ChangedFile } from '../project-folder.types';
import { changedFile } from '../testing';
import {
    changeOf,
    changesByPath,
    fileKey,
    fileListRows,
    groupFiles,
    orderedFiles,
} from './file-groups';

function file(path: string, area: ChangedFile['area']): ChangedFile {
    return changedFile(path, { area, kind: area === 'untracked' ? 'untracked' : 'modified' });
}

describe('file groups', () => {
    const files = [
        file('z.ts', 'staged'),
        file('b.ts', 'unstaged'),
        file('new.md', 'untracked'),
        file('a.ts', 'unstaged'),
    ];

    it('orders areas as changes, new files, staged and sorts paths inside each', () => {
        expect(groupFiles(files).map((g) => [g.label, g.files.map((f) => f.path)])).toEqual([
            ['changes.group.unstaged', ['a.ts', 'b.ts']],
            ['changes.group.untracked', ['new.md']],
            ['changes.group.staged', ['z.ts']],
        ]);
    });

    it('drops empty areas', () => {
        expect(groupFiles([file('a.ts', 'staged')]).map((g) => g.area)).toEqual(['staged']);
    });

    it('lists files in the order the sidebar shows them', () => {
        expect(orderedFiles(files).map(fileKey)).toEqual([
            'unstaged:a.ts',
            'unstaged:b.ts',
            'untracked:new.md',
            'staged:z.ts',
        ]);
    });

    it('flattens the groups into headings followed by their files', () => {
        expect(
            fileListRows(files).map((row) =>
                row.kind === 'group'
                    ? `${row.label} (${row.count})${row.first ? ' first' : ''}`
                    : fileKey(row.file),
            ),
        ).toEqual([
            'changes.group.unstaged (2) first',
            'unstaged:a.ts',
            'unstaged:b.ts',
            'changes.group.untracked (1)',
            'untracked:new.md',
            'changes.group.staged (1)',
            'staged:z.ts',
        ]);
    });
});

describe('changeOf', () => {
    const ordered = orderedFiles([
        file('a.ts', 'staged'),
        file('a.ts', 'unstaged'),
        file('staged.ts', 'staged'),
        { ...file('gone.ts', 'unstaged'), kind: 'deleted' },
        // staged, then deleted from disk
        file('edited.ts', 'staged'),
        { ...file('edited.ts', 'unstaged'), kind: 'deleted' },
        { ...file('back.ts', 'staged'), kind: 'deleted' },
        file('back.ts', 'untracked'),
    ]);

    it("opens the working tree's change of a file staged and changed again", () => {
        expect(changeOf(ordered, 'a.ts')?.area).toBe('unstaged');
        expect(changeOf(ordered, 'staged.ts')?.area).toBe('staged');
        expect(changeOf(ordered, 'gone.ts')?.kind).toBe('deleted');
        expect(changeOf(ordered, 'edited.ts')?.kind).toBe('deleted');
        expect(changeOf(ordered, 'back.ts')?.area).toBe('untracked');
        expect(changeOf(ordered, 'other.ts')).toBeNull();
    });

    it('finds the same change for every path at once', () => {
        const byPath = changesByPath(ordered);
        for (const path of ['a.ts', 'staged.ts', 'gone.ts', 'edited.ts', 'back.ts']) {
            expect(byPath.get(path)).toBe(changeOf(ordered, path));
        }
    });
});
