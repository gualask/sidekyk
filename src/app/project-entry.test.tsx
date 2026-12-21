// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    type Opened,
    type ProjectList,
    type ProjectsPort,
    ProjectsProvider,
    useProjects,
    useProjectsChangeSubscription,
} from '@/modules/projects';
import { renderHook } from '@/shared/testing/render-hook';
import { ToastsProvider } from '@/shared/ui/toasts';
import { SETTLE_MS, useProjectEntry } from './project-entry';

const LIST: ProjectList = {
    projects: [
        {
            id: 'shop',
            name: 'shop',
            folders: [
                { id: 'shop', kind: 'local', root: '/dev/shop' },
                { id: 'web', kind: 'local', root: '/dev/shop-web' },
            ],
            avatar: { color: 1, letters: null },
        },
        {
            id: 'docs',
            name: 'docs',
            folders: [{ id: 'docs', kind: 'local', root: '/dev/docs' }],
            avatar: { color: 2, letters: null },
        },
    ],
    active: null,
};

/**
 * The backend at a start with a folder given on the command line: the list, and what the folder
 * opened, taken once as the listening starts.
 */
function startedWithFolder(opened: Opened) {
    let taken = false;
    // the methods these hooks call
    const port = {
        getProjects: async () => LIST,
        takeOpened: async () => {
            const answer = taken ? null : opened;
            taken = true;
            return answer;
        },
        activateProject: async (projectId: string | null) => ({ ...LIST, active: projectId }),
        showProjectFolder: async () => undefined,
        onProjectsChanged: (listener: () => void) => {
            queueMicrotask(listener);
            return () => undefined;
        },
    } as unknown as ProjectsPort;
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>
            <ToastsProvider value={() => undefined}>
                <ProjectsProvider value={port}>{children}</ProjectsProvider>
            </ToastsProvider>
        </QueryClientProvider>
    );
    return { wrapper };
}

describe('a folder given on the command line at startup', () => {
    it('enters its project, though the list was not rendered yet', async () => {
        const { wrapper } = startedWithFolder({ kind: 'project', id: 'shop', folderId: 'web' });
        const entered = vi.fn();
        const { result } = renderHook(
            () => {
                // the project on screen, as the window takes it
                const list = useProjects().data;
                const entry = useProjectEntry(list);
                useProjectsChangeSubscription((opened) => {
                    if (opened.kind === 'project') {
                        entry.enter(opened.id, entered, opened.folderId);
                    }
                });
                return entry;
            },
            { wrapper },
        );
        await vi.waitFor(() => expect(entered).toHaveBeenCalledTimes(1));
        // the folder given, not a picker among the project's two
        expect(result.current.picker).toBeNull();
        await vi.waitFor(() => expect(result.current.folder?.id).toBe('web'));
    });
});

/**
 * The backend as the window finds it, the Inbox's row selected; what it was asked to activate.
 * `failing`: every activation fails.
 */
function started({ failing = false } = {}) {
    const activated: (string | null)[] = [];
    const shown: (string | null)[] = [];
    const port = {
        getProjects: async () => LIST,
        activateProject: async (projectId: string | null) => {
            activated.push(projectId);
            if (failing) throw new Error('not stored');
            return { ...LIST, active: projectId };
        },
        showProjectFolder: async (folderId: string | null) => {
            shown.push(folderId);
        },
    } as unknown as ProjectsPort;
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>
            <ToastsProvider value={() => undefined}>
                <ProjectsProvider value={port}>{children}</ProjectsProvider>
            </ToastsProvider>
        </QueryClientProvider>
    );
    const { result } = renderHook(
        () => {
            const list = useProjects().data;
            return { list, entry: useProjectEntry(list) };
        },
        { wrapper },
    );
    return { result, activated, shown };
}

/** Lets the timers run `ms`. */
function rest(ms: number) {
    act(() => vi.advanceTimersByTime(ms));
}

describe('a row selected at all projects', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it('shows at once, and is put on screen once it rests', async () => {
        vi.useFakeTimers();
        const { result, activated, shown } = started();
        await vi.waitFor(() => expect(result.current.list).toBeDefined());
        act(() => result.current.entry.select('docs'));
        expect(result.current.entry.selected).toBe('docs');
        rest(SETTLE_MS - 1);
        expect(activated).toEqual([]);
        rest(1);
        // its folder told the backend, once the list has it on screen
        await vi.waitFor(() => expect(shown.at(-1)).toBe('docs'));
        expect(activated).toEqual(['docs']);
        expect(result.current.entry.selected).toBe('docs');
        expect(result.current.entry.folder?.id).toBe('docs');
    });

    it('moved over several rows, puts only the last on screen', async () => {
        vi.useFakeTimers();
        const { result, activated } = started();
        await vi.waitFor(() => expect(result.current.list).toBeDefined());
        act(() => result.current.entry.select('shop'));
        rest(SETTLE_MS / 2);
        act(() => result.current.entry.select('docs'));
        rest(SETTLE_MS / 2);
        act(() => result.current.entry.select(null));
        expect(result.current.entry.selected).toBeNull();
        rest(SETTLE_MS);
        // the Inbox's row was already on screen
        expect(activated).toEqual([]);
        act(() => result.current.entry.select('docs'));
        rest(SETTLE_MS);
        await vi.waitFor(() => expect(activated).toEqual(['docs']));
    });

    it('entered, is put on screen at once, a row still resting dropped', async () => {
        vi.useFakeTimers();
        const { result, activated } = started();
        await vi.waitFor(() => expect(result.current.list).toBeDefined());
        act(() => result.current.entry.select('shop'));
        const then = vi.fn();
        act(() => result.current.entry.enter('docs', then));
        expect(then).toHaveBeenCalledTimes(1);
        expect(result.current.entry.selected).toBe('docs');
        // on screen before the list catches up, never the project the list had
        expect(result.current.list?.active).toBeNull();
        expect(result.current.entry.project?.id).toBe('docs');
        expect(result.current.entry.folder?.id).toBe('docs');
        await vi.waitFor(() => expect(activated).toEqual(['docs']));
        rest(SETTLE_MS);
        expect(activated).toEqual(['docs']);
        expect(result.current.entry.project?.id).toBe('docs');
    });

    it('entered, its activation failing, gives the screen back to the list', async () => {
        const { result, activated } = started({ failing: true });
        await vi.waitFor(() => expect(result.current.list).toBeDefined());
        act(() => result.current.entry.enter('docs', () => undefined));
        expect(result.current.entry.project?.id).toBe('docs');
        await vi.waitFor(() => expect(activated).toEqual(['docs']));
        await vi.waitFor(() => expect(result.current.entry.project).toBeNull());
        expect(result.current.list?.active).toBeNull();
    });
});
