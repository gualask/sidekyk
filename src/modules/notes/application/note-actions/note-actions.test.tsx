// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import type { MoveBook } from '../../domain/destination';
import { ownPart } from '../../domain/notes';
import {
    type ImageTarget,
    INBOX_BOOK,
    type Note,
    type NoteImage,
    type NotePart,
    type NoteStatus,
} from '../../domain/notes.types';
import { withoutStatus, withStatus } from '../../domain/status';
import { begun, testNote } from '../../domain/testing';
import type { NotesPort } from '../notes.port';
import { droppedImages } from '../pending-images';
import { actionsOver } from './testing';

/** A note just written into the Inbox. */
const WRITTEN = testNote('n1', { text: 'buy bulbs' });

const SHOP: MoveBook = { book: 'shop', name: 'shop', folder: null };

/** When the backend begins a status given. */
const NOW = 9;

/** The Inbox's actions over a backend that takes them all, and the toasts shown. */
function inboxActions(note = WRITTEN) {
    let { statuses } = note;
    const port = {
        moveNote: vi.fn(async () => ({ to: 'shop', note: WRITTEN })),
        unmoveNote: vi.fn(async () => WRITTEN),
        deleteNote: vi.fn(async () => undefined),
        removeImage: vi.fn(async () => note),
        setNoteText: vi.fn(async (_book: string, _part: NotePart, text: string) => ({
            ...note,
            text,
        })),
        restoreImage: vi.fn(async () => note),
        restoreNote: vi.fn(async (_book: string, restored: Note) => restored),
        addNote: vi.fn(async (_book: string, text: string, status: NoteStatus) =>
            testNote('n2', { text, statuses: begun(status) }),
        ),
        setNoteStatus: vi.fn(async (_book: string, id: string, status: NoteStatus) => {
            statuses = withStatus(statuses, status, NOW);
            return { ...note, id, statuses };
        }),
        undoNoteStatus: vi.fn(async (_book: string, id: string, since: number) => {
            statuses = withoutStatus(statuses, since);
            return { ...note, id, statuses };
        }),
    };
    const over = actionsOver(INBOX_BOOK, [note], port as unknown as NotesPort);
    return { ...over, port };
}

describe('a note moved', () => {
    it('just written, for there: Undo puts it back into the Inbox', async () => {
        const { actions, port, toasts } = inboxActions();
        await actions().moveNote(WRITTEN, SHOP, { added: true });
        expect(toasts.map((toast) => toast.title)).toEqual(['Added to shop']);
        toasts[0].action?.run();
        await vi.waitFor(() =>
            expect(port.unmoveNote).toHaveBeenCalledWith('shop', WRITTEN, INBOX_BOOK),
        );
        expect(port.deleteNote).not.toHaveBeenCalled();
    });

    it('by Move, leaves at once and its toast says where', async () => {
        const { actions, toasts, shown } = inboxActions();
        const moved = actions().moveNote(WRITTEN, SHOP);
        expect(shown()).toEqual([]);
        await moved;
        expect(toasts.map((toast) => toast.title)).toEqual(['Moved to shop']);
    });
});

describe('an image taken out of a note', () => {
    it('goes back with Undo where it was, what was written since on screen with it', async () => {
        const image = (id: string): NoteImage => ({
            id,
            kind: 'png',
            width: 1,
            height: 1,
            bytes: 1,
            marked: null,
        });
        const [first, second] = ['i1', 'i2'].map(image);
        const note = { ...WRITTEN, images: [first, second] };
        const part = ownPart(note.id);
        const { actions, port, toasts, shown } = inboxActions(note);
        port.removeImage.mockResolvedValue({ ...note, images: [first] });
        port.setNoteText.mockResolvedValue({ ...note, images: [first], text: 'four' });
        port.restoreImage.mockResolvedValue({ ...note, text: 'four' });
        const removed = actions().removeImage(part, second);
        expect(shown()[0].images).toEqual([first]);
        await removed;
        await actions().setText(part, 'four');
        toasts[0].action?.run();
        // before the backend answers
        expect(shown()).toEqual([{ ...note, text: 'four' }]);
        await vi.waitFor(() =>
            expect(port.restoreImage).toHaveBeenCalledWith(INBOX_BOOK, part, second, 1),
        );
    });
});

describe('a note given a status', () => {
    const started: Note = { ...WRITTEN, statuses: begun('in_progress', 5) };

    it('done, says so with Undo, which takes it off the record as the backend began it', async () => {
        const { actions, port, toasts, shown } = inboxActions(started);
        await actions().setStatus(started, 'done');
        expect(toasts.map((toast) => toast.title)).toEqual(['Done']);
        const done = [...started.statuses, { status: 'done', since: NOW }];
        expect(shown()).toEqual([{ ...started, statuses: done }]);
        toasts[0].action?.run();
        await vi.waitFor(() =>
            expect(port.undoNoteStatus).toHaveBeenCalledWith(INBOX_BOOK, 'n1', NOW),
        );
        await vi.waitFor(() => expect(shown()).toEqual([started]));
        expect(toasts).toHaveLength(1);
    });

    it('done and then opened again, keeps it all in its record: Undo comes too late', async () => {
        const { actions, toasts, shown } = inboxActions(started);
        await actions().setStatus(started, 'done');
        await actions().setStatus(shown()[0], 'todo');
        const { statuses } = shown()[0];
        expect(statuses.map(({ status }) => status)).toEqual(['in_progress', 'done', 'todo']);
        // nothing is said of it
        expect(toasts).toHaveLength(1);
    });

    it('keeps when its status began if it is given the same again', async () => {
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
        actions().toldAdded(WRITTEN, { book: INBOX_BOOK, name: 'Inbox', folder: null });
        toasts[0].action?.run();
        await vi.waitFor(() => expect(port.deleteNote).toHaveBeenCalledWith(INBOX_BOOK, 'n1'));
        expect(shown()).toEqual([]);
        expect(toasts.map((toast) => toast.title)).toEqual(['Added to Inbox']);
    });
});

describe('a note added', () => {
    /** Images waiting, and what they were added to; `fails` refuses them. */
    const pending = (name: string, asked: ImageTarget[], fails = false) =>
        droppedImages({
            names: [name],
            add: async (_book, target) => {
                asked.push(target);
                if (fails) throw new Error('not an image');
                return { ...WRITTEN, id: target.kind === 'part' ? target.part.note : 'n3' };
            },
        });

    it('goes in with its text and status, then each image; one refused stays, with those after it', async () => {
        const { actions, port, toasts } = inboxActions();
        const asked: ImageTarget[] = [];
        const refused = pending('b.pdf', asked, true);
        const after = pending('c.png', asked);
        const images = [pending('a.png', asked), refused, after];
        const written = { text: 'bulbs', status: 'question', images } as const;
        const { note, left } = await actions().addNote(written);
        expect(port.addNote).toHaveBeenCalledWith(INBOX_BOOK, 'bulbs', 'question', []);
        expect([note?.id, left]).toEqual(['n2', [refused, after]]);
        expect(asked).toEqual([
            { kind: 'part', part: ownPart('n2') },
            { kind: 'part', part: ownPart('n2') },
        ]);
        expect(toasts).toHaveLength(1);
    });

    it('is made by its first image when it has no text', async () => {
        const { actions, port } = inboxActions();
        const asked: ImageTarget[] = [];
        const images = [pending('a.png', asked), pending('b.png', asked)];
        const { note, left } = await actions().addNote({
            text: ' ',
            status: 'in_progress',
            images,
        });
        expect([note?.id, left]).toEqual(['n3', []]);
        expect(asked).toEqual([
            { kind: 'new', status: 'in_progress' },
            { kind: 'part', part: ownPart('n3') },
        ]);
        expect(port.addNote).not.toHaveBeenCalled();
    });
});
