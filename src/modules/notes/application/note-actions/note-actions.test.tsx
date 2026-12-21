// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@/shared/testing/render-hook';
import { type ToastRequest, ToastsProvider } from '@/shared/ui/toasts';
import type { Move } from '../../domain/destination';
import { INBOX_BOOK, type Note } from '../../domain/notes.types';
import { type NotesPort, NotesProvider } from '../notes.port';
import { useNoteActions } from './note-actions';

/** A note just written into the Inbox. */
const WRITTEN: Note = {
    id: 'n1',
    list: 'inbox',
    position: 0,
    text: 'buy bulbs',
    created: 0,
    edited: 0,
    done: null,
    images: [],
};

/** The same note where it went: another book gives it another id. */
const THERE: Note = { ...WRITTEN, id: 'n9', list: 'general' };

const TO_SHOP: Move = { to: 'shop', list: { kind: 'open' }, name: 'shop', listName: 'General' };

/** The Inbox's actions over a backend that moves, puts back and deletes, and the toasts shown. */
function inboxActions() {
    const port = {
        moveNote: vi.fn(async () => ({ to: 'shop', note: THERE })),
        unmoveNote: vi.fn(async () => WRITTEN),
        deleteNote: vi.fn(async () => undefined),
    };
    const toasts: ToastRequest[] = [];
    const client = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>
            <ToastsProvider value={(toast) => toasts.push(toast)}>
                <NotesProvider value={port as unknown as NotesPort}>{children}</NotesProvider>
            </ToastsProvider>
        </QueryClientProvider>
    );
    const { result } = renderHook(() => useNoteActions(INBOX_BOOK), { wrapper });
    return { actions: () => result.current, port, toasts };
}

describe('a note written, then moved where it goes', () => {
    it('from the ⌘N box: its toast names the list, and Undo leaves no note anywhere', async () => {
        const { actions, port, toasts } = inboxActions();
        await actions().moveNote(WRITTEN, TO_SHOP, { added: 'away' });
        expect(toasts.map((toast) => toast.title)).toEqual(['Added to shop, General']);
        toasts[0].action?.run();
        await vi.waitFor(() => expect(port.deleteNote).toHaveBeenCalledWith('shop', 'n9'));
        expect(port.unmoveNote).not.toHaveBeenCalled();
    });

    it('from the quick note: Undo puts it back into the Inbox', async () => {
        const { actions, port, toasts } = inboxActions();
        await actions().moveNote(WRITTEN, TO_SHOP, { added: 'back' });
        toasts[0].action?.run();
        await vi.waitFor(() =>
            expect(port.unmoveNote).toHaveBeenCalledWith('shop', WRITTEN, INBOX_BOOK),
        );
        expect(port.deleteNote).not.toHaveBeenCalled();
    });

    it('moved by Move: its toast names where, and no list', async () => {
        const { actions, toasts } = inboxActions();
        await actions().moveNote(WRITTEN, { ...TO_SHOP, listName: null });
        expect(toasts.map((toast) => toast.title)).toEqual(['Moved to shop']);
    });
});
