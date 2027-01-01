import type { ProjectInfo, ProjectLocation } from '@/shared/projects/project-info';
import { projectFolder } from '@/shared/projects/project-info';
import { INBOX_BOOK } from './notes.types';

/**
 * What a destination field sends somewhere: a note of `book`, to another one (the Move dialog), or
 * a note being written (the quick note, a new card's box, a capture), which starts for `book`.
 */
export interface MoveSubject {
    kind: 'note' | 'new';
    book: string;
}

/** A book to send to: the Inbox, or a project. */
export interface MoveBook {
    book: string;
    name: string;
    /** What tells two projects of the same name apart; null for the Inbox. */
    folder: ProjectLocation | null;
}

/**
 * The books a subject can go to, in their order: the Inbox, then the projects; a note's own not.
 */
export function moveBooks(
    { kind, book }: MoveSubject,
    projects: readonly ProjectInfo[],
    inboxName: string,
): MoveBook[] {
    const books = [
        { book: INBOX_BOOK, name: inboxName, folder: null },
        ...projects.map((project) => ({
            book: project.id,
            name: project.name,
            folder: projectFolder(project),
        })),
    ];
    return kind === 'note' ? books.filter((each) => each.book !== book) : books;
}

/** The books whose name another has too, case aside: their folders tell them apart. */
export function namesShared(books: readonly MoveBook[]): Set<MoveBook> {
    const count = new Map<string, number>();
    const names = books.map((book) => book.name.toLocaleLowerCase());
    for (const name of names) count.set(name, (count.get(name) ?? 0) + 1);
    return new Set(books.filter((_, index) => (count.get(names[index]) ?? 0) > 1));
}

/** A destination field: the book chosen, as a chip, or what is typed to choose one. */
export type MoveState = { kind: 'chosen'; book: MoveBook } | { kind: 'typing'; query: string };

/**
 * What a field starts with: for a note being written its book, once it is among `books`; nothing
 * typed otherwise.
 */
export function initialMove({ kind, book }: MoveSubject, books: readonly MoveBook[]): MoveState {
    const own = kind === 'new' ? books.find((each) => each.book === book) : undefined;
    return own ? { kind: 'chosen', book: own } : { kind: 'typing', query: '' };
}

/** What is typed in the field; over a chip it chooses again in its place. */
export function typed(state: MoveState, query: string): MoveState {
    return state.kind === 'chosen' && query === '' ? state : { kind: 'typing', query };
}

/**
 * The books suggested, none beside a chip: all in their order with nothing typed or until ranked,
 * else as `ranked` orders them (their indices, best first).
 */
export function suggested(
    state: MoveState,
    books: readonly MoveBook[],
    ranked: readonly number[] | null,
): readonly MoveBook[] {
    if (state.kind === 'chosen') return [];
    return state.query.trim() !== '' && ranked ? ranked.map((index) => books[index]) : books;
}
