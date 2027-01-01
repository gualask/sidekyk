/**
 * The changes to a book's notes that make, order and undo sub-tasks. The backend's rules
 * (`src-tauri/crates/core/src/notes/domain/book/subtasks.rs`), for the page, which shows a change
 * before the backend answers, and for the fixtures. What each change names is there: whoever calls
 * looks first. A note it does not touch stays the same object.
 */
import { positionAfter, withItemAfter, withItemAt, withoutNote } from './notes';
import type { Note, NoteStatus, Subtask, SubtaskStatus } from './notes.types';
import { statusNow } from './status';

/** The statuses of a sub-task, in the order of its life. */
export const SUBTASK_STATUSES: readonly SubtaskStatus[] = ['todo', 'in_progress', 'done'];

/** How many of some sub-tasks are done. */
export function doneCount(subtasks: readonly Pick<Subtask, 'status'>[]): number {
    return subtasks.filter(({ status }) => status === 'done').length;
}

/** Whether a note may go into another, as the backend's `checked_nest` says: one with no sub-tasks. */
export function canNest({ subtasks }: Pick<Note, 'subtasks'>): boolean {
    return subtasks.length === 0;
}

/** What is left of a note's status in a sub-task, which waits for nobody. */
function statusInside(status: NoteStatus): SubtaskStatus {
    return status === 'question' || status === 'to_confirm' ? 'todo' : status;
}

/** The notes with the sub-tasks of `note` changed at `now`; the same list changes nothing. */
function withSubtasks(
    notes: readonly Note[],
    note: string,
    now: number,
    change: (subtasks: Subtask[]) => Subtask[],
): Note[] {
    return notes.map((each) => {
        if (each.id !== note) return each;
        const subtasks = change(each.subtasks);
        return subtasks === each.subtasks ? each : { ...each, edited: now, subtasks };
    });
}

/** The notes with a sub-task added below those of `note`. */
export function withSubtask(
    notes: readonly Note[],
    note: string,
    subtask: Subtask,
    now: number,
): Note[] {
    return withSubtasks(notes, note, now, (subtasks) => [...subtasks, subtask]);
}

/** The notes with a sub-task of `note` given a status. */
export function withSubtaskStatus(
    notes: readonly Note[],
    note: string,
    id: string,
    status: SubtaskStatus,
    now: number,
): Note[] {
    return withSubtasks(notes, note, now, (subtasks) =>
        subtasks.some((each) => each.id === id && each.status !== status)
            ? subtasks.map((each) => (each.id === id ? { ...each, status } : each))
            : subtasks,
    );
}

/** The notes without a sub-task of `note`. */
export function withoutSubtask(
    notes: readonly Note[],
    note: string,
    id: string,
    now: number,
): Note[] {
    return withSubtasks(notes, note, now, (subtasks) => subtasks.filter((each) => each.id !== id));
}

/**
 * The notes with a sub-task of `note` in `into`, that note or another, right after its sub-task
 * `after`, or on top (null).
 */
export function withSubtaskPlaced(
    notes: readonly Note[],
    note: string,
    id: string,
    into: string,
    after: string | null,
    now: number,
): Note[] {
    const moved = notes.find((each) => each.id === note)?.subtasks.find((each) => each.id === id);
    if (!moved) return [...notes];
    const without = into === note ? notes : withoutSubtask(notes, note, id, now);
    return withSubtasks(without, into, now, (subtasks) => withItemAfter(subtasks, moved, after));
}

/** The notes with one made the last sub-task of `into`: under way or done as it was, else to do. */
export function withNested(
    notes: readonly Note[],
    { id, text, images, statuses }: Note,
    into: string,
    now: number,
): Note[] {
    const status = statusInside(statusNow({ statuses }).status);
    return withSubtask(withoutNote(notes, id), into, { id, text, status, images }, now);
}

/**
 * The notes with a sub-task of `note` made a note, its record begun with `status`, right after the
 * note `after`, or on top (null).
 */
export function withTakenOut(
    notes: readonly Note[],
    note: string,
    { id, text, images }: Subtask,
    status: NoteStatus,
    after: string | null,
    now: number,
): Note[] {
    const made: Note = {
        id,
        position: positionAfter(notes, id, after),
        text,
        edited: now,
        statuses: [{ status, since: now }],
        images,
        subtasks: [],
    };
    return [...withoutSubtask(notes, note, id, now), made];
}

/** What the note or the sub-task `id` is by now, if anything, and the notes without it. */
function takenAway(notes: readonly Note[], id: string, now: number) {
    const note = notes.find((each) => each.id === id);
    if (note) return { note, subtask: undefined, rest: withoutNote(notes, id) };
    const holder = notes.find(({ subtasks }) => subtasks.some((each) => each.id === id));
    if (!holder) return { note, subtask: undefined, rest: [...notes] };
    const subtask = holder.subtasks.find((each) => each.id === id);
    return { note, subtask, rest: withoutSubtask(notes, holder.id, id, now) };
}

/**
 * The notes with a sub-task of `note` that was deleted, or went elsewhere, back at `index` with the
 * status it had (undo): with what was written since where it is by now, which goes; as it was, once
 * gone.
 */
export function withSubtaskBack(
    notes: readonly Note[],
    note: string,
    was: Subtask,
    index: number,
    now: number,
): Note[] {
    const { note: made, subtask: moved, rest } = takenAway(notes, was.id, now);
    const { text, images } = made ?? moved ?? was;
    return withSubtasks(rest, note, now, (subtasks) =>
        withItemAt(subtasks, { ...was, text, images }, index),
    );
}

/**
 * What became of `was`, a note, as it goes back where it was (undo), and the notes without it: with
 * what was written since, in it or in the sub-task it was made; as it was, once gone. A note still
 * there keeps the record it has by now with `recordKept`.
 */
export function takenBack(
    notes: readonly Note[],
    was: Note,
    recordKept: boolean,
    now: number,
): { note: Note; rest: Note[] } {
    const { note: here, subtask: made, rest } = takenAway(notes, was.id, now);
    if (here) {
        const statuses = recordKept ? here.statuses : was.statuses;
        return { note: { ...here, position: was.position, statuses }, rest };
    }
    const { text, images } = made ?? was;
    return { note: { ...was, text, images }, rest };
}

/** The notes with one that was deleted, or made a sub-task, back as `takenBack` gives it. */
export function withNoteBack(notes: readonly Note[], was: Note, now: number): Note[] {
    const { note, rest } = takenBack(notes, was, false, now);
    return [...rest, note];
}
