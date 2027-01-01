/**
 * The statuses a note takes over time, and what the one it has decides: whether it is open, its
 * column on the board, the order of a book's notes. The backend's rules
 * (`src-tauri/crates/core/src/notes/domain/status.rs`), for the page, which shows a change before
 * the backend answers.
 */
import type { MessageKey } from '@/shared/i18n';
import { INBOX_BOOK, type Note, type NoteStatus, type StatusEntry } from './notes.types';

/** The columns of a board, from the left: as they are shown, and as a card dropped finds them. */
export const COLUMNS = ['todo', 'in_progress', 'review', 'done'] as const;

/** A column of a board. */
export type Column = (typeof COLUMNS)[number];

/** What each column is called. */
export const COLUMN_NAMES: Record<Column, MessageKey> = {
    todo: 'board.todo',
    in_progress: 'board.inProgress',
    review: 'board.review',
    done: 'board.done',
};

/** The statuses, in the order of a note's life. */
export const STATUSES: readonly NoteStatus[] = [
    'todo',
    'in_progress',
    'question',
    'to_confirm',
    'done',
];

/** What each status is called where one is chosen: in Review, why it is there too. */
export const STATUS_NAMES: Record<NoteStatus, MessageKey> = {
    todo: COLUMN_NAMES.todo,
    in_progress: COLUMN_NAMES.in_progress,
    question: 'board.reviewQuestion',
    to_confirm: 'board.reviewToConfirm',
    done: COLUMN_NAMES.done,
};

/** What a note in Review waits for, as its tag says; null in the other columns. */
export const REVIEW_REASONS: Record<NoteStatus, MessageKey | null> = {
    todo: null,
    in_progress: null,
    question: 'board.question',
    to_confirm: 'board.toConfirm',
    done: null,
};

/** Whether a book's notes have a status: a project's do, the Inbox's do not. */
export function hasStatuses(book: string): boolean {
    return book !== INBOX_BOOK;
}

/**
 * The status a note begins with in a book: to do where notes have none. The backend's
 * `NoteBook::begun` (`src-tauri/crates/core/src/notes/domain/book/mod.rs`).
 */
export function begunIn(book: string, status: NoteStatus): NoteStatus {
    return hasStatuses(book) ? status : 'todo';
}

/** The column a status is in: a question and work to confirm both wait for a review. */
export function columnOf(status: NoteStatus): Column {
    return status === 'question' || status === 'to_confirm' ? 'review' : status;
}

/**
 * The status a note takes brought to a column by hand: the one it has when it is there already; in
 * Review, work to confirm, as a question is told from its menu.
 */
export function statusIn(column: Column, status: NoteStatus): NoteStatus {
    if (columnOf(status) === column) return status;
    return column === 'review' ? 'to_confirm' : column;
}

/** The status a note has, and when it began: the last it took. */
export function statusNow({ statuses }: Pick<Note, 'statuses'>): StatusEntry {
    return statuses[statuses.length - 1];
}

/** A note's statuses with `status` begun at `since`; as they are when it has it already. */
export function withStatus(
    statuses: readonly StatusEntry[],
    status: NoteStatus,
    since: number,
): StatusEntry[] {
    const last = statuses[statuses.length - 1];
    return last.status === status ? [...statuses] : [...statuses, { status, since }];
}

/** A note's statuses without the last, if it began at `since` and is not the only one (undo). */
export function withoutStatus(statuses: readonly StatusEntry[], since: number): StatusEntry[] {
    const last = statuses[statuses.length - 1];
    return last.since === since && statuses.length > 1 ? statuses.slice(0, -1) : [...statuses];
}

/** Whether a note is still to do: open until done. */
export function isOpen(note: Pick<Note, 'statuses'>): boolean {
    return statusNow(note).status !== 'done';
}

/** The statuses a new note may start in: the open ones. */
export const START_STATUSES = STATUSES.filter((status) => status !== 'done');

/** The open notes, from the top. */
export function openNotes(notes: readonly Note[]): Note[] {
    return notes.filter(isOpen).sort((a, b) => a.position - b.position);
}

/** The done notes, the last done first. */
export function doneNotes(notes: readonly Note[]): Note[] {
    return notes
        .filter((note) => !isOpen(note))
        .sort((a, b) => statusNow(b).since - statusNow(a).since);
}

/** Whether a column's cards are in the user's order: Done has its own, the last done first. */
export function inUserOrder(column: Column): boolean {
    return column !== 'done';
}

/** A board's notes column by column, each in its order. */
export function columnsOf(notes: readonly Note[]): Record<Column, Note[]> {
    const columns: Record<Column, Note[]> = {
        todo: [],
        in_progress: [],
        review: [],
        done: doneNotes(notes),
    };
    for (const note of openNotes(notes)) columns[columnOf(statusNow(note).status)].push(note);
    return columns;
}

/**
 * The number a note at `index` of its column shows: its place among what is to do, whose order says
 * what comes first; none in the other columns. An agent reads the same one («do number 2»: `to_do`,
 * `src-tauri/crates/core/src/notes/domain/store/agents/pages.rs`).
 */
export function noteNumber(note: Note, index: number): number | null {
    return statusNow(note).status === 'todo' ? index + 1 : null;
}
