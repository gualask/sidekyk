import {
    type DeletedList,
    type ListTarget,
    type Note,
    type NoteList,
    type ProjectNotes,
    positionAfter,
} from '@/modules/notes';
import { failure } from './failure';
import { newId } from './new-id';

/** A book's notes in memory, as the backend's store keeps them: its lists, its notes, the list open. */
export interface Book {
    lists: NoteList[];
    notes: Note[];
    openList: string;
}

/** A book without notes: one list, `General`, open. */
export function emptyBook(): Book {
    const list = { id: newId(), name: 'General' };
    return { lists: [list], notes: [], openList: list.id };
}

/** The book as it is, copied: what the port answers. */
export function snapshot(book: Book): ProjectNotes {
    return {
        lists: book.lists.map((l) => ({ ...l })),
        notes: book.notes.map((n) => ({ ...n })),
        openList: book.openList,
    };
}

/** A note of the book, by id; `note_missing` for any other. */
export function noteOf(book: Book, id: string): Note {
    const found = book.notes.find((n) => n.id === id);
    if (!found) throw failure('note_missing');
    return found;
}

/** A list of the book, by id; `note_list_missing` for any other. */
export function listOf(book: Book, id: string): NoteList {
    const found = book.lists.find((l) => l.id === id);
    if (!found) throw failure('note_list_missing');
    return found;
}

/** A new note at the top of a list of the book, without images. */
export function addedNote(book: Book, list: string, text: string): Note {
    listOf(book, list);
    const now = Date.now();
    const added: Note = {
        id: newId(),
        list,
        position: positionAfter(book.notes, '', list, null),
        text,
        edited: now,
        status: 'todo',
        since: now,
        images: [],
    };
    book.notes.push(added);
    return added;
}

/** Puts a note in, in place of the one with its id if any. */
export function replace(book: Book, put: Note) {
    book.notes = [...book.notes.filter((n) => n.id !== put.id), { ...put }];
}

/** `note` as the Inbox takes it, to do: as the backend's `entering`. */
export function offBoard(note: Note): Note {
    const since = note.status === 'todo' ? note.since : Date.now();
    return { ...note, status: 'todo', since };
}

/** `was`, moved to `book`, as it goes back where it was: as the backend's `sent_back`. */
export function sentBack(book: Book, was: Note, hasStatuses: boolean): Note {
    const now = book.notes.find((n) => n.id === was.id);
    if (!now) return was;
    const { status, since } = hasStatuses ? now : was;
    return { ...now, list: was.list, position: was.position, status, since };
}

export function takeOut(book: Book, id: string) {
    book.notes = book.notes.filter((n) => n.id !== id);
}

/** Takes a list out; when it was open, the first left opens. */
export function removeList(book: Book, id: string) {
    book.lists = book.lists.filter((l) => l.id !== id);
    if (book.openList === id) book.openList = book.lists[0].id;
}

/** The list a moved note goes to, made when asked for. */
export function targetList(book: Book, target: ListTarget): string {
    if (target.kind === 'open') return book.openList;
    if (target.kind === 'list') return listOf(book, target.id).id;
    return pushList(book, target.name).id;
}

/** A new list, last; the open one stays. */
export function pushList(book: Book, name: string): NoteList {
    const added = { id: newId(), name: name.trim() };
    book.lists.push(added);
    return added;
}

/** Takes a book's list out with its notes; the last list stays. */
export function takeList(book: Book, id: string): DeletedList {
    const gone = listOf(book, id);
    const index = book.lists.indexOf(gone);
    if (book.lists.length === 1) throw failure('unknown');
    removeList(book, id);
    const notes = book.notes.filter((n) => n.list === id);
    book.notes = book.notes.filter((n) => n.list !== id);
    return { list: gone, index, notes };
}

/** Puts a deleted list back where it was, with its notes, open. */
export function putList(book: Book, deleted: DeletedList) {
    book.lists.splice(Math.min(deleted.index, book.lists.length), 0, { ...deleted.list });
    for (const back of deleted.notes) replace(book, back);
    book.openList = deleted.list.id;
}

/** The first list of the book of that name, case aside: as the backend's `list_called`. */
function listCalled(book: Book, name: string): NoteList | undefined {
    const wanted = name.toLowerCase();
    return book.lists.find((l) => l.name.toLowerCase() === wanted);
}

/** Puts notes in a list of the book, below its own in their order: as the backend's `put_below`. */
export function putBelow(book: Book, list: string, notes: readonly Note[]) {
    const there = book.notes.filter((n) => n.list === list).map((n) => n.position);
    let last = Math.max(-1, ...there);
    for (const moved of [...notes].sort((a, b) => a.position - b.position)) {
        last += 1;
        replace(book, { ...moved, list, position: last });
    }
}

/**
 * Puts notes in the book's list of that name, made after its lists when it has none: as the
 * backend's `absorb`. Returns the list's id, and whether it was there already.
 */
export function absorb(
    book: Book,
    name: string,
    notes: readonly Note[],
): { into: string; joined: boolean } {
    const same = listCalled(book, name);
    const into = (same ?? pushList(book, name)).id;
    putBelow(book, into, notes);
    return { into, joined: same !== undefined };
}

/**
 * Puts notes in a list of their own, last, named after `label` too when the name is taken, then
 * numbered: as the backend's `adopt`.
 */
export function adopt(book: Book, name: string, notes: readonly Note[], label: string) {
    let free = name;
    for (let number = 1; listCalled(book, free); number += 1) {
        free = number === 1 ? `${name} (${label})` : `${name} (${label}) ${number}`;
    }
    putBelow(book, pushList(book, free).id, notes);
}
