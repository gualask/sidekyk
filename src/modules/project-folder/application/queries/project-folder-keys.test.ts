import { describe, expect, it } from 'vitest';
import type { FileDiffRequest } from '../../domain/project-folder.types';
import {
    commitKeys,
    folderOfKey,
    ignoredChangeTouches,
    projectFolderKeys,
    worktreeChangeTouches,
} from './project-folder-keys';

const diff = (area: FileDiffRequest['area'], path: string, origPath: string | null = null) =>
    projectFolderKeys.diff('p', { area, path, origPath, wholeFile: false });

describe('a change in the working tree', () => {
    it('reads again an open diff, file or colors only when a path is theirs', () => {
        const changed = ['src/cart.ts'];
        expect(worktreeChangeTouches(diff('unstaged', 'src/cart.ts'), changed)).toBe(true);
        expect(worktreeChangeTouches(diff('untracked', 'src/order.ts'), changed)).toBe(false);
        expect(worktreeChangeTouches(diff('unstaged', 'src/new.ts', 'src/cart.ts'), changed)).toBe(
            true,
        );
        expect(worktreeChangeTouches(projectFolderKeys.file('p', 'src/cart.ts'), changed)).toBe(
            true,
        );
        expect(worktreeChangeTouches(projectFolderKeys.file('p', 'README.md'), changed)).toBe(
            false,
        );
        expect(worktreeChangeTouches(projectFolderKeys.preview('p', 'src/cart.ts'), changed)).toBe(
            true,
        );
        expect(worktreeChangeTouches(projectFolderKeys.preview('p', 'README.md'), changed)).toBe(
            false,
        );
        expect(worktreeChangeTouches(projectFolderKeys.stamp('p', 'src/cart.ts'), changed)).toBe(
            true,
        );
        expect(worktreeChangeTouches(projectFolderKeys.stamp('p', 'logo.png'), changed)).toBe(
            false,
        );
        const colors = (path: string) =>
            projectFolderKeys.colors('p', { path, version: { kind: 'worktree' } }, 0);
        expect(worktreeChangeTouches(colors('src/cart.ts'), changed)).toBe(true);
        expect(worktreeChangeTouches(colors('README.md'), changed)).toBe(false);
    });

    it("leaves a staged diff, the index and HEAD colors, the commits and the folder's kind alone", () => {
        const changed = ['src/cart.ts'];
        expect(worktreeChangeTouches(diff('staged', 'src/cart.ts'), changed)).toBe(false);
        const index = projectFolderKeys.colors(
            'p',
            { path: 'src/cart.ts', version: { kind: 'index' } },
            0,
        );
        expect(worktreeChangeTouches(index, changed)).toBe(false);
        expect(worktreeChangeTouches(projectFolderKeys.commits('p'), null)).toBe(false);
        // a change of kind is told as such
        expect(worktreeChangeTouches(projectFolderKeys.kind('p'), null)).toBe(false);
    });

    it('reads again the snapshot and folders always, the rest when the paths are unknown', () => {
        expect(worktreeChangeTouches(projectFolderKeys.snapshot('p'), [])).toBe(true);
        expect(worktreeChangeTouches(projectFolderKeys.directory('p', 'src', []), [])).toBe(true);
        expect(worktreeChangeTouches(projectFolderKeys.file('p', 'README.md'), null)).toBe(true);
    });
});

describe('a change to ignored paths only', () => {
    it('reads again the folders holding them and an open file of theirs', () => {
        const changed = ['node_modules/pkg/index.js'];
        expect(
            ignoredChangeTouches(projectFolderKeys.directory('p', 'node_modules', []), changed),
        ).toBe(true);
        expect(ignoredChangeTouches(projectFolderKeys.directory('p', 'src', []), changed)).toBe(
            false,
        );
        expect(ignoredChangeTouches(projectFolderKeys.file('p', changed[0] ?? ''), changed)).toBe(
            true,
        );
        expect(ignoredChangeTouches(projectFolderKeys.file('p', 'README.md'), changed)).toBe(false);
    });

    it('leaves alone what git status, Recent and the commits read', () => {
        expect(ignoredChangeTouches(projectFolderKeys.snapshot('p'), null)).toBe(false);
        expect(ignoredChangeTouches(projectFolderKeys.summary('p'), null)).toBe(false);
        expect(ignoredChangeTouches(projectFolderKeys.recent('p'), null)).toBe(false);
        expect(ignoredChangeTouches(projectFolderKeys.commits('p'), null)).toBe(false);
        expect(ignoredChangeTouches(projectFolderKeys.directory('p', 'dist', []), null)).toBe(true);
    });
});

describe('folderOfKey', () => {
    it("names the folder of a repository's key", () => {
        expect(folderOfKey(projectFolderKeys.snapshot('p'))).toBe('p');
        expect(folderOfKey(diff('unstaged', 'a.ts'))).toBe('p');
        expect(
            folderOfKey(
                projectFolderKeys.colors('p', { path: 'a.ts', version: { kind: 'head' } }, 1),
            ),
        ).toBe('p');
    });

    it('names none for a key outside the repositories', () => {
        expect(folderOfKey(projectFolderKeys.activity('p', 'abc', 0))).toBeNull();
        expect(folderOfKey(projectFolderKeys.formatting('p'))).toBeNull();
        expect(folderOfKey(projectFolderKeys.blob('p', 'abc'))).toBeNull();
        expect(folderOfKey(projectFolderKeys.all)).toBeNull();
    });
});

describe('a query not asked for yet', () => {
    it('has a key of its own, kept apart from the other queries of its folder', () => {
        expect(projectFolderKeys.unasked('p', 'diff')).not.toEqual(
            projectFolderKeys.unasked('p', 'file'),
        );
        expect(commitKeys.unasked('p', 'files')).not.toEqual(commitKeys.unasked('p', 'diff'));
        expect(folderOfKey(projectFolderKeys.unasked('p', 'file'))).toBe('p');
    });
});
