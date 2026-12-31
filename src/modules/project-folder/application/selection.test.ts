// @vitest-environment happy-dom
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@/shared/testing/render-hook';
import type { ChangedFile, RepositorySnapshot } from '../domain/project-folder.types';
import { changedFile } from '../domain/testing';
import { useSelectedFile } from './selection';
import { projectFolderWrapper } from './testing';

/** The file shown of a repository whose changes are those last given to `change`. */
async function shownFile(folderId: string, ...changes: ChangedFile[]) {
    let files = changes;
    const getSnapshot = async (): Promise<RepositorySnapshot> => ({
        files,
        summary: {
            branch: { head: 'main', commit: 'a1b2c3d', upstream: null, ahead: 0, behind: 0 },
            totals: { files: files.length, additions: 0, deletions: 0 },
            truncated: false,
        },
    });
    const { result } = renderHook(() => useSelectedFile(folderId, true), {
        wrapper: projectFolderWrapper({ getSnapshot }),
    });
    const read = () => vi.waitFor(() => expect(result.current.snapshot.data?.files).toEqual(files));
    await read();
    return {
        shown: () => [result.current.path, result.current.changeKey],
        pick: ({ area, path }: ChangedFile) =>
            act(() => result.current.setSelection({ kind: 'change', area, path })),
        change: async (...next: ChangedFile[]) => {
            files = next;
            void result.current.snapshot.refetch();
            await read();
        },
    };
}

describe('the file shown', () => {
    it('is the first change, which stays as others come before it', async () => {
        const file = await shownFile('first', changedFile('b.ts'));
        expect(file.shown()).toEqual(['b.ts', 'unstaged:b.ts']);
        await file.change(changedFile('a.ts'), changedFile('b.ts'));
        expect(file.shown()).toEqual(['b.ts', 'unstaged:b.ts']);
        await file.change(changedFile('a.ts'));
        expect(file.shown()).toEqual(['a.ts', 'unstaged:a.ts']);
    });

    it('keeps the key it shows under as it is staged, until it is picked again', async () => {
        const staged = changedFile('b.ts', { area: 'staged' });
        const file = await shownFile('staged', changedFile('a.ts'), changedFile('b.ts'));
        file.pick(changedFile('b.ts'));
        await file.change(changedFile('a.ts'), staged);
        expect(file.shown()).toEqual(['b.ts', 'unstaged:b.ts']);
        file.pick(staged);
        expect(file.shown()).toEqual(['b.ts', 'staged:b.ts']);
        // committed
        await file.change(changedFile('a.ts'));
        expect(file.shown()).toEqual(['b.ts', null]);
    });
});
