// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { INBOX_BOOK, notesTarget } from '@/modules/notes';
import { filesPanel, fileTarget } from '@/modules/project-folder';
import {
    type ProjectList,
    type ProjectsPort,
    ProjectsProvider,
    useProjects,
} from '@/modules/projects';
import { renderHook } from '@/shared/testing/render-hook';
import type { ZoomLevel } from '../zoom-level';
import { useOpening } from './opening';
import { usePaletteContent } from './palette-content';

const LIST: ProjectList = {
    projects: [
        {
            id: 'shop',
            name: 'shop',
            folders: [{ id: 'shop', kind: 'local', root: '/dev/shop' }],
            avatar: { color: 1, letters: null },
        },
        { id: 'ideas', name: 'ideas', folders: [], avatar: { color: 2, letters: null } },
    ],
    active: 'shop',
};

/** The palette's actions at `level`, opening as the window does, with the ways in watched. */
async function paletteAt(level: ZoomLevel, hasFiles = true) {
    const entry = {
        selected: 'shop',
        select: vi.fn<(row: string | null) => void>(),
        enter: vi.fn(),
    };
    const nav = { level, zoom: vi.fn(), toNotes: vi.fn(), toPanel: vi.fn() };
    const port = { getProjects: async () => LIST } as unknown as ProjectsPort;
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>
            <ProjectsProvider value={port}>{children}</ProjectsProvider>
        </QueryClientProvider>
    );
    const { result } = renderHook(
        () => {
            const list = useProjects().data;
            const { openProject } = useOpening({ entry, nav, openNoteBox: vi.fn() });
            const palette = usePaletteContent({
                open: false,
                list,
                project: LIST.projects[0],
                folder: LIST.projects[0].folders[0],
                hasFiles,
                stopped: false,
                nav,
                select: entry.select,
                openProject,
            });
            return { list, actions: palette.actions };
        },
        { wrapper },
    );
    await vi.waitFor(() => expect(result.current.list).toBeDefined());
    return { actions: result.current.actions, entry, nav };
}

describe("the palette's targets", () => {
    it('opens a project picked at its panel, at either level', async () => {
        for (const level of [0, 1] as const) {
            const { actions, entry, nav } = await paletteAt(level);
            actions.openProject('shop');
            expect(entry.enter).toHaveBeenCalledWith('shop', expect.any(Function));
            entry.enter.mock.calls[0][1]();
            expect(nav.zoom).toHaveBeenCalledWith(1);
            expect(entry.select).not.toHaveBeenCalled();
        }
    });

    it('selects the row of a project without folder at all projects', async () => {
        const { actions, entry, nav } = await paletteAt(1);
        actions.openProject('ideas');
        expect(entry.select).toHaveBeenCalledWith('ideas');
        expect(nav.zoom).toHaveBeenCalledWith(0);
        expect(entry.enter).not.toHaveBeenCalled();
    });

    it("goes to a list or note at all projects, its book's row selected", async () => {
        const { actions, entry, nav } = await paletteAt(1);
        actions.openNotes('shop', 'l2', null);
        expect(entry.select).toHaveBeenLastCalledWith('shop');
        expect(nav.toNotes).toHaveBeenLastCalledWith('shop', notesTarget('l2', null));
        actions.openNotes('shop', 'l1', 'n3');
        expect(nav.toNotes).toHaveBeenLastCalledWith('shop', notesTarget('l1', 'n3'));
        // an Inbox note: the Inbox's row
        actions.openNotes(INBOX_BOOK, 'inbox', 'n9');
        expect(entry.select).toHaveBeenLastCalledWith(null);
        expect(nav.toNotes).toHaveBeenLastCalledWith(INBOX_BOOK, notesTarget('inbox', 'n9'));
    });

    it("opens a file in the project's panel, only while its folder shows in Files", async () => {
        const shown = await paletteAt(1);
        shown.actions.openFile('src/cart.ts', { query: 'total', line: 12 });
        expect(shown.nav.toPanel).toHaveBeenCalledWith(
            filesPanel,
            fileTarget('src/cart.ts', { query: 'total', line: 12 }),
        );
        const stopped = await paletteAt(1, false);
        stopped.actions.openFile('src/cart.ts');
        expect(stopped.nav.toPanel).not.toHaveBeenCalled();
    });
});
