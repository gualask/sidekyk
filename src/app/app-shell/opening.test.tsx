// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { INBOX_BOOK, inboxFieldTarget } from '@/modules/notes';
import { renderHook } from '@/shared/testing/render-hook';
import { useOpening } from './opening';

const PROJECTS = [
    { id: 'shop', folders: [{ id: 'f1' }] },
    { id: 'thesis', folders: [] },
];

/** `row` entered at all projects, with where it leads watched. */
function entered(row: string | null) {
    const entry = { select: vi.fn(), enter: vi.fn() };
    const nav = { zoom: vi.fn(), toNotes: vi.fn() };
    const openNewNote = vi.fn();
    const client = new QueryClient();
    client.setQueryData(['projects'], { projects: PROJECTS });
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useOpening({ entry, nav, openNewNote }), { wrapper });
    result.current.openRow(row);
    return { entry, nav, openNewNote };
}

describe('a row entered at all projects', () => {
    it('with a folder, leads to its panel', () => {
        const { entry, nav, openNewNote } = entered('shop');
        expect(entry.enter).toHaveBeenCalledWith('shop', expect.any(Function));
        expect(openNewNote).not.toHaveBeenCalled();
        expect(nav.toNotes).not.toHaveBeenCalled();
    });

    it('without one, to the box of a new card in it', () => {
        const { entry, openNewNote } = entered('thesis');
        expect(entry.select).toHaveBeenCalledWith('thesis');
        expect(openNewNote).toHaveBeenCalledOnce();
        expect(entry.enter).not.toHaveBeenCalled();
    });

    it("the Inbox's, to its field", () => {
        const { entry, nav, openNewNote } = entered(null);
        expect(entry.select).toHaveBeenCalledWith(null);
        expect(nav.toNotes).toHaveBeenCalledWith(INBOX_BOOK, inboxFieldTarget());
        expect(openNewNote).not.toHaveBeenCalled();
    });
});
