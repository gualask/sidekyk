// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@/shared/testing/render-hook';
import { type ToastRequest, ToastsProvider } from '@/shared/ui/toasts';
import type { Move } from '../../domain/destination';
import {
    type ImageTarget,
    INBOX_BOOK,
    type Note,
    type NoteImage,
    type ProjectNotes,
} from '../../domain/notes.types';
import { type NotesPort, NotesProvider } from '../notes.port';
import { notesKey } from '../notes.queries';
import type { PendingImages } from '../pending-images';
import { useNoteActions } from './note-actions';

/** A note just written into the Inbox. */
const WRITTEN: Note = {
    id: 'n1',
    list: 'inbox',
    position: 0,
    text: 'buy bulbs',
    edited: 0,
    done: null,
    images: [],
};

/** The same note where it went: another book gives it another id. */
const THERE: Note = { ...WRITTEN, id: 'n9', list: 'general' };

const TO_SHOP: Move = { to: 'shop', list: { kind: 'open' }, name: 'shop', listName: 'General' };

/** The Inbox's actions over a backend that takes them all, and the toasts shown. */
function inboxActions(note = WRITTEN) {
    const port = {
        moveNote: vi.fn(async () => ({ to: 'shop', note: THERE })),
        unmoveNote: vi.fn(async () => WRITTEN),
        deleteNote: vi.fn(async () => undefined),
        removeImage: vi.fn(async () => ({ ...note, images: [] })),
        setNoteText: vi.fn(async (_book: string, _id: string, text: string) => ({
            ...note,
            images: [],
            text,
        })),
        restoreNote: vi.fn(async (_book: string, restored: Note) => restored),
        addNote: vi.fn(async (_book: string, list: string, text: string) => ({
            ...note,
            id: 'n2',
            list,
            text,
        })),
        setNoteDone: vi.fn(async (_book: string, _id: string, done: boolean) => ({
            ...note,
            done: done ? 1 : null,
        })),
    };
    const toasts: ToastRequest[] = [];
    const client = new QueryClient();
    client.setQueryData(notesKey(INBOX_BOOK), {
        lists: [{ id: 'inbox', name: 'Inbox' }],
        notes: [note],
        openList: 'inbox',
    });
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>
            <ToastsProvider value={(toast) => toasts.push(toast)}>
                <NotesProvider value={port as unknown as NotesPort}>{children}</NotesProvider>
            </ToastsProvider>
        </QueryClientProvider>
    );
    const { result } = renderHook(() => useNoteActions(INBOX_BOOK), { wrapper });
    const shown = () => client.getQueryData<ProjectNotes>(notesKey(INBOX_BOOK))?.notes ?? [];
    return { actions: () => result.current, port, toasts, shown };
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

describe('an image taken out of a note', () => {
    it('comes back with Undo, and what was written since stays', async () => {
        const image: NoteImage = {
            id: 'i1',
            kind: 'png',
            width: 1,
            height: 1,
            bytes: 1,
            marked: null,
        };
        const note = { ...WRITTEN, images: [image] };
        const { actions, port, toasts } = inboxActions(note);
        await actions().removeImage(note, image);
        await actions().setText(note.id, 'buy bulbs, four');
        toasts[0].action?.run();
        await vi.waitFor(() =>
            expect(port.restoreNote).toHaveBeenCalledWith(INBOX_BOOK, {
                ...note,
                text: 'buy bulbs, four',
            }),
        );
    });
});

describe('a note done or deleted', () => {
    it('says so with Undo, which opens it again; opened again, nothing is said', async () => {
        const { actions, port, toasts, shown } = inboxActions();
        await actions().setDone(WRITTEN, true);
        expect(toasts.map((toast) => toast.title)).toEqual(['Done']);
        toasts[0].action?.run();
        await vi.waitFor(() => expect(shown()[0].done).toBeNull());
        expect(port.setNoteDone).toHaveBeenLastCalledWith(INBOX_BOOK, 'n1', false);
        expect(toasts).toHaveLength(1);
    });

    it('leaves at once, and Undo brings it back as it was', async () => {
        const { actions, toasts, shown } = inboxActions();
        const removed = actions().remove(WRITTEN);
        expect(shown()).toEqual([]);
        await removed;
        expect(toasts.map((toast) => toast.title)).toEqual(['Note deleted']);
        toasts[0].action?.run();
        await vi.waitFor(() => expect(shown()).toEqual([WRITTEN]));
    });

    it('just added, is taken away by Undo for good', async () => {
        const { actions, port, toasts, shown } = inboxActions();
        actions().toldAdded(WRITTEN, 'Inbox');
        toasts[0].action?.run();
        await vi.waitFor(() => expect(port.deleteNote).toHaveBeenCalledWith(INBOX_BOOK, 'n1'));
        expect(shown()).toEqual([]);
        expect(toasts.map((toast) => toast.title)).toEqual(['Added to Inbox']);
    });
});

describe('a note added with images', () => {
    /** Images waiting, and what they were added to; `fails` refuses them. */
    const pending = (name: string, asked: ImageTarget[], fails = false): PendingImages => ({
        names: [name],
        previews: [],
        add: async (target) => {
            asked.push(target);
            if (fails) throw new Error('not an image');
            return { ...WRITTEN, id: target.kind === 'note' ? target.id : 'n3' };
        },
    });

    it('goes in with its text, then each image; one refused stays, with those after it', async () => {
        const { actions, toasts } = inboxActions();
        const asked: ImageTarget[] = [];
        const refused = pending('b.pdf', asked, true);
        const after = pending('c.png', asked);
        const images = [pending('a.png', asked), refused, after];
        const { note, left } = await actions().addWithImages('inbox', 'bulbs', images);
        expect([note?.id, left]).toEqual(['n2', [refused, after]]);
        expect(asked).toEqual([
            { kind: 'note', id: 'n2' },
            { kind: 'note', id: 'n2' },
        ]);
        expect(toasts).toHaveLength(1);
    });

    it('is made by its first image when it has no text', async () => {
        const { actions, port } = inboxActions();
        const asked: ImageTarget[] = [];
        const images = [pending('a.png', asked), pending('b.png', asked)];
        const { note, left } = await actions().addWithImages('inbox', ' ', images);
        expect([note?.id, left]).toEqual(['n3', []]);
        expect(asked).toEqual([
            { kind: 'new', list: 'inbox' },
            { kind: 'note', id: 'n3' },
        ]);
        expect(port.addNote).not.toHaveBeenCalled();
    });
});
