import type { NoteActions } from '../../../application/note-actions/note-actions';
import type { Note, NotePart } from '../../../domain/notes.types';
import { statusIn, statusNow } from '../../../domain/status';
import type { Landing } from './landing';

/**
 * Changes what was dropped on a board of `notes` as where it lands says: a sub-task takes its place
 * in its card; a card the status of its column, then its place there, if it lands at one.
 */
export function drop(
    notes: readonly Note[],
    actions: NoteActions,
    { note: id, subtask: subtaskId }: NotePart,
    landing: Landing,
) {
    const note = notes.find((each) => each.id === id);
    if (!note) return;
    if (landing.kind === 'row') {
        const subtask = note.subtasks.find((each) => each.id === subtaskId);
        if (subtask) actions.placeSubtask(note, subtask, landing.after);
        return;
    }
    void actions.setStatus(note, statusIn(landing.column, statusNow(note).status));
    if (landing.kind === 'place') actions.place(note, landing.after);
}
