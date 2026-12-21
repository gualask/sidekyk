// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { INBOX_BOOK, newNoteTarget } from '@/modules/notes';
import { renderHook } from '@/shared/testing/render-hook';
import type { ZoomLevel } from '../zoom-level';
import { useOpening } from './opening';

/** `⌘N` at `level`, `selected` the row selected at all projects, with where it leads watched. */
function newNoteAt(level: ZoomLevel, selected: string | null) {
    const entry = { selected, select: vi.fn(), enter: vi.fn() };
    const nav = { level, zoom: vi.fn(), toNotes: vi.fn() };
    const openNoteBox = vi.fn();
    const queryClient = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useOpening({ entry, nav, openNoteBox }), { wrapper });
    result.current.newNote();
    return { nav, openNoteBox };
}

describe('⌘N', () => {
    it("at all projects, asks for the notes' field of the row selected, the Inbox's included", () => {
        for (const row of ['shop', null]) {
            const { nav, openNoteBox } = newNoteAt(0, row);
            expect(nav.toNotes).toHaveBeenCalledWith(row ?? INBOX_BOOK, newNoteTarget());
            expect(openNoteBox).not.toHaveBeenCalled();
        }
    });

    it("at a project's panel, opens the box over it", () => {
        const { nav, openNoteBox } = newNoteAt(1, 'shop');
        expect(openNoteBox).toHaveBeenCalledOnce();
        expect(nav.toNotes).not.toHaveBeenCalled();
    });
});
