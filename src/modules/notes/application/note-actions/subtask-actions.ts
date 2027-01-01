import { noteName } from '../../domain/notes';
import type { Note, NoteStatus, Subtask, SubtaskStatus } from '../../domain/notes.types';
import { begunIn } from '../../domain/status';
import {
    withNested,
    withoutSubtask,
    withSubtaskBack,
    withSubtaskPlaced,
    withSubtaskStatus,
    withTakenOut,
} from '../../domain/subtasks';
import type { NoteChanges } from './note-changes';

/**
 * The changes to the sub-tasks of a book's notes, a note made one and one made a note. One that
 * leaves its note, or goes, says so with Undo, which puts it back in its place.
 */
export function subtaskActions(changes: NoteChanges) {
    const { book, port, i18n, update, updated, send, restore, toldWithUndo } = changes;
    const { t } = i18n;

    const nested = ({ text }: Note) => t('subtasks.nested', { title: noteName(text, i18n) });
    /** Puts a sub-task of `note` back where it was, from wherever it is by then. */
    const putBack = (note: Note, was: Subtask) => {
        const index = note.subtasks.findIndex(({ id }) => id === was.id);
        update((notes) => withSubtaskBack(notes, note.id, was, index, Date.now()));
        return send(
            t('notes.undoFailed'),
            () => port.restoreSubtask(book, note.id, was, index),
            updated,
        );
    };

    return {
        /** Adds a sub-task below those of a note; whether it was added, so a failure keeps it. */
        addSubtask: async (note: Note, text: string) => {
            const added = await send(
                t('subtasks.addFailed'),
                () => port.addSubtask(book, note.id, text),
                updated,
            );
            return added !== undefined;
        },
        /** Gives a sub-task a status: it shows by itself. */
        setSubtaskStatus: (note: Note, { id }: Subtask, status: SubtaskStatus) => {
            update((notes) => withSubtaskStatus(notes, note.id, id, status, Date.now()));
            void send(
                t('subtasks.changeFailed'),
                () => port.setSubtaskStatus(book, note.id, id, status),
                updated,
            );
        },
        /**
         * Puts a sub-task in `into`, its own note or another, right after one there, or on top
         * (null). In another it says so.
         */
        placeSubtask: async (note: Note, subtask: Subtask, into: Note, after: string | null) => {
            const { id } = subtask;
            update((notes) => withSubtaskPlaced(notes, note.id, id, into.id, after, Date.now()));
            const placed = await send(
                t('subtasks.moveFailed'),
                () => port.placeSubtask(book, note.id, id, into.id, after),
                updated,
            );
            if (placed && into.id !== note.id) {
                toldWithUndo(nested(into), () => putBack(note, subtask));
            }
        },
        /** Makes a note the last sub-task of another. */
        nest: async (note: Note, into: Note) => {
            update((notes) => withNested(notes, note, into.id, Date.now()));
            const done = await send(
                t('notes.moveFailed'),
                () => port.nestNote(book, note.id, into.id),
                updated,
            );
            if (done) toldWithUndo(nested(into), () => restore(note));
        },
        /** Makes a sub-task a note with a status, right after another, or on top (null). */
        takeOut: async (note: Note, subtask: Subtask, status: NoteStatus, after: string | null) => {
            const begun = begunIn(book, status);
            update((notes) => withTakenOut(notes, note.id, subtask, begun, after, Date.now()));
            const done = await send(
                t('subtasks.moveFailed'),
                () => port.takeSubtaskOut(book, note.id, subtask.id, begun, after),
                updated,
            );
            if (done) toldWithUndo(t('subtasks.becameNote'), () => putBack(note, subtask));
        },
        removeSubtask: async (note: Note, subtask: Subtask) => {
            update((notes) => withoutSubtask(notes, note.id, subtask.id, Date.now()));
            const done = await send(
                t('subtasks.deleteFailed'),
                () => port.deleteSubtask(book, note.id, subtask.id),
                updated,
            );
            if (done) toldWithUndo(t('subtasks.deleted'), () => putBack(note, subtask));
        },
    };
}
