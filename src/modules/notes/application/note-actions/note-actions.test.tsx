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
    type NoteStatus,
    type ProjectNotes,
} from '../../domain/notes.types';
import { testNote } from '../../domain/testing';
import { type NotesPort, NotesProvider } from '../notes.port';
import { notesKey } from '../notes.queries';
import { droppedImages } from '../pending-images';
import { useNoteActions } from './note-actions';

/** A note just written into the Inbox. */
const WRITTEN = testNote('n1', { list: 'inbox', text: 'buy bulbs' });

/** The same note where it went: another book gives it another id. */
const THERE: Note = { ...WRITTEN, id: 'n9', list: 'general' };

const TO_SHOP: Move = { to: 'shop', list: { kind: 'open' }, name: 'shop', listName: 'General' };

const INTO_INBOX = { kind: 'list', id: 'inbox' } as const;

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
        addList: vi.fn(async (_book: string, name: string) => ({ id: 'later', name })),
        addNote: vi.fn(async (_book: string, list: string, text: string) => ({
            ...note,
            id: 'n2',
            list,
            text,
        })),
        setNoteStatus: vi.fn(
            async (_book: string, id: string, status: NoteStatus, since: number | null) => ({
                ...note,
                id,
                status,
                since: since ?? 9,
            }),
        ),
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

describe('a note moved', () => {
    it('just written, for there: its toast names the list, Undo puts it back into the Inbox', async () => {
        const { actions, port, toasts } = inboxActions();
        await actions().moveNote(WRITTEN, TO_SHOP, { added: true });
        expect(toasts.map((toast) => toast.title)).toEqual(['Added to shop, General']);
        toasts[0].action?.run();
        await vi.waitFor(() =>
            expect(port.unmoveNote).toHaveBeenCalledWith('shop', WRITTEN, INBOX_BOOK),
        );
        expect(port.deleteNote).not.toHaveBeenCalled();
    });

    it('by Move: its toast names where, and no list', async () => {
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

describe('a note given a status', () => {
    it('says so with Undo, which gives back its status and when it began', async () => {
        const started: Note = { ...WRITTEN, status: 'in_progress', since: 5 };
        const { actions, port, toasts, shown } = inboxActions(started);
        await actions().setStatus(started, 'done');
        expect(toasts.map((toast) => toast.title)).toEqual(['Done']);
        expect(shown()).toEqual([{ ...started, status: 'done', since: 9 }]);
        toasts[0].action?.run();
        await vi.waitFor(() => expect(port.setNoteStatus).toHaveBeenCalledTimes(2));
        expect(port.setNoteStatus).toHaveBeenLastCalledWith(INBOX_BOOK, 'n1', 'in_progress', 5);
        expect(shown()).toEqual([started]);
        expect(toasts).toHaveLength(1);
    });

    it('opened again, is to do from now, and nothing is said', async () => {
        const done: Note = { ...WRITTEN, status: 'done', since: 5 };
        const { actions, toasts, shown } = inboxActions(done);
        await actions().setStatus(done, 'todo');
        expect(shown()).toEqual([{ ...done, status: 'todo', since: 9 }]);
        expect(toasts).toEqual([]);
    });

    it('keeps when its status began if it is given the same again', async () => {
        const started: Note = { ...WRITTEN, status: 'in_progress', since: 5 };
        const { actions, port, shown } = inboxActions(started);
        await actions().setStatus(started, 'in_progress');
        expect(port.setNoteStatus).not.toHaveBeenCalled();
        expect(shown()).toEqual([started]);
    });
});

describe('a note deleted or just added', () => {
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
        const place = { to: INBOX_BOOK, list: { kind: 'open' }, name: 'Inbox', listName: null };
        actions().toldAdded(WRITTEN, place as Move);
        toasts[0].action?.run();
        await vi.waitFor(() => expect(port.deleteNote).toHaveBeenCalledWith(INBOX_BOOK, 'n1'));
        expect(shown()).toEqual([]);
        expect(toasts.map((toast) => toast.title)).toEqual(['Added to Inbox']);
    });
});

describe('a note added', () => {
    it('to a list made for it, takes its status before its images', async () => {
        const { actions, port, shown } = inboxActions();
        const add = vi.fn(async () => ({ ...WRITTEN, id: 'n2', status: 'question' as const }));
        const { note, left } = await actions().addNote({
            list: { kind: 'new', name: 'Later' },
            text: 'bulbs',
            status: 'question',
            images: [droppedImages({ names: ['a.png'], add })],
        });
        expect(port.addList).toHaveBeenCalledWith(INBOX_BOOK, 'Later');
        expect(port.addNote).toHaveBeenCalledWith(INBOX_BOOK, 'later', 'bulbs');
        expect(port.setNoteStatus).toHaveBeenCalledWith(INBOX_BOOK, 'n2', 'question', null);
        expect(port.setNoteStatus).toHaveBeenCalledBefore(add);
        expect([note?.id, left]).toEqual(['n2', []]);
        expect(shown().map(({ id, status }) => [id, status])).toEqual([
            ['n1', 'todo'],
            ['n2', 'question'],
        ]);
    });
});

describe('a note added with images', () => {
    /** Images waiting, and what they were added to; `fails` refuses them. */
    const pending = (name: string, asked: ImageTarget[], fails = false) =>
        droppedImages({
            names: [name],
            add: async (_book, target) => {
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
        const into = { list: INTO_INBOX, status: 'todo' } as const;
        const { note, left } = await actions().addNote({ ...into, text: 'bulbs', images });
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
        const into = { list: INTO_INBOX, status: 'todo' } as const;
        const { note, left } = await actions().addNote({ ...into, text: ' ', images });
        expect([note?.id, left]).toEqual(['n3', []]);
        expect(asked).toEqual([
            { kind: 'new', list: 'inbox' },
            { kind: 'note', id: 'n3' },
        ]);
        expect(port.addNote).not.toHaveBeenCalled();
    });
});
