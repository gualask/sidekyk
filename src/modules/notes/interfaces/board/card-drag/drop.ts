import type { NoteActions } from '../../../application/note-actions/note-actions';
import type { Note, NotePart, Subtask } from '../../../domain/notes.types';
import { statusIn, statusNow } from '../../../domain/status';
import { openCard } from '../../cards/open-cards';
import type { Landing } from './landing';

/** Changes what was dropped on a board of `notes` as where it lands says. */
export function drop(
    notes: readonly Note[],
    actions: NoteActions,
    { note: id, subtask: subtaskId }: NotePart,
    landing: Landing,
) {
    const note = notes.find((each) => each.id === id);
    if (!note) return;
    if (subtaskId === null) return dropCard(notes, actions, note, landing);
    const subtask = note.subtasks.find((each) => each.id === subtaskId);
    if (subtask) dropSubtask(notes, actions, note, subtask, landing);
}

/**
 * A card takes the status of the column it lands in, then its place there; or goes into another.
 */
function dropCard(notes: readonly Note[], actions: NoteActions, note: Note, landing: Landing) {
    if (landing.kind === 'column') {
        void actions.setStatus(note, statusIn(landing.column, statusNow(note).status));
        if (landing.column !== 'done') actions.place(note, landing.after);
    } else if (landing.kind === 'card') {
        intoCard(notes, landing.note, (into) => void actions.nest(note, into));
    }
}

/**
 * A sub-task takes its place in its card, or the last of another; in a column it is a card, with
 * the status of that. Done has its own order: there it is right below its card, should it come
 * back.
 */
function dropSubtask(
    notes: readonly Note[],
    actions: NoteActions,
    note: Note,
    subtask: Subtask,
    landing: Landing,
) {
    if (landing.kind === 'row') {
        void actions.placeSubtask(note, subtask, note, landing.after);
    } else if (landing.kind === 'card') {
        intoCard(notes, landing.note, (into) => {
            void actions.placeSubtask(note, subtask, into, into.subtasks.at(-1)?.id ?? null);
        });
    } else {
        const { column, after } = landing;
        const status = statusIn(column, subtask.status);
        void actions.takeOut(note, subtask, status, column === 'done' ? note.id : after);
    }
}

/** Opens the card something goes into, to show it there, then puts it in; nothing once it is gone. */
function intoCard(notes: readonly Note[], id: string, put: (into: Note) => void) {
    const into = notes.find((each) => each.id === id);
    if (!into) return;
    openCard(into.id);
    put(into);
}
