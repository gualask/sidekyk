import {
    begunIn,
    contentOf,
    type NewSubtask,
    type Note,
    type NotePart,
    type NoteStatus,
    positionAfter,
    type Subtask,
    statusNow,
    withContent,
    withStatus,
} from '@/modules/notes';
import { failure } from './failure';
import { newId } from './new-id';

/** A book's notes in memory, as the backend's store keeps them. */
export interface Book {
    /** `INBOX_BOOK`, or its project's id. */
    key: string;
    notes: Note[];
}

/** The book's notes as they are, copied: what the port answers. */
export function snapshot(book: Book): Note[] {
    return book.notes.map((n) => ({ ...n }));
}

/** A note of the book, by id; `note_missing` for any other. */
export function noteOf(book: Book, id: string): Note {
    const found = book.notes.find((n) => n.id === id);
    if (!found) throw failure('note_missing');
    return found;
}

/** A sub-task of a note of the book; `note_missing` for any other. */
export function subtaskOf(book: Book, note: string, id: string): Subtask {
    const found = noteOf(book, note).subtasks.find((each) => each.id === id);
    if (!found) throw failure('note_missing');
    return found;
}

/** A sub-task to put in a note, without images. */
export function newSubtask({ text, status }: NewSubtask): Subtask {
    return { id: newId(), text, status, images: [] };
}

/** A new note on top of the book, without images. */
export function addedNote(
    book: Book,
    text: string,
    status: NoteStatus,
    subtasks: readonly NewSubtask[] = [],
): Note {
    const now = Date.now();
    const added: Note = {
        id: newId(),
        position: positionAfter(book.notes, '', null),
        text,
        edited: now,
        statuses: [{ status: begunIn(book.key, status), since: now }],
        images: [],
        subtasks: subtasks.map(newSubtask),
    };
    book.notes.push(added);
    return added;
}

/** Puts a note in, in place of the one with its id if any. */
export function replace(book: Book, put: Note) {
    book.notes = [...book.notes.filter((n) => n.id !== put.id), { ...put }];
}

/** The text and the images of a part of the book's notes; `note_missing` for any other. */
export function contentIn(book: Book, part: NotePart) {
    const content = contentOf(book.notes, part);
    if (!content) throw failure('note_missing');
    return content;
}

/** Changes the text or the images of a part, and its note's time: the note, as it is by then. */
export function changeContent(
    book: Book,
    part: NotePart,
    change: Parameters<typeof withContent>[2],
): Note {
    contentIn(book, part);
    const changed = withContent(noteOf(book, part.note), part, change);
    replace(book, { ...changed, edited: Date.now() });
    return { ...noteOf(book, part.note) };
}

/** `note` as `book` takes it: with the status it begins with there, its record going on. */
export function entering(book: Book, note: Note): Note {
    const status = begunIn(book.key, statusNow(note).status);
    return { ...note, statuses: withStatus(note.statuses, status, Date.now()) };
}

export function takeOut(book: Book, id: string) {
    book.notes = book.notes.filter((n) => n.id !== id);
}

/** Puts notes in the book, below its own in their order: as the backend's `put_below`. */
export function putBelow(book: Book, notes: readonly Note[]) {
    let last = Math.max(-1, ...book.notes.map((n) => n.position));
    for (const moved of [...notes].sort((a, b) => a.position - b.position)) {
        last += 1;
        replace(book, { ...moved, position: last });
    }
}
