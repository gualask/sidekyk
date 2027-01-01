import { noteName } from '../../domain/notes';
import type { Note, Subtask, SubtaskStatus } from '../../domain/notes.types';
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
        /** Puts a sub-task right after another of its note, or on top (null): it shows by itself. */
        placeSubtask: (note: Note, { id }: Subtask, after: string | null) => {
            update((notes) => withSubtaskPlaced(notes, note.id, id, after, Date.now()));
            void send(
                t('subtasks.moveFailed'),
                () => port.placeSubtask(book, note.id, id, after),
                updated,
            );
        },
        /** Makes a note the last sub-task of another. */
        nest: async (note: Note, into: Note) => {
            update((notes) => withNested(notes, note, into.id, Date.now()));
            const done = await send(
                t('notes.moveFailed'),
                () => port.nestNote(book, note.id, into.id),
                updated,
            );
            const title = noteName(into.text, i18n);
            if (done) toldWithUndo(t('subtasks.nested', { title }), () => restore(note));
        },
        /** Makes a sub-task a note right below its own, with its status. */
        takeOut: async (note: Note, subtask: Subtask) => {
            update((notes) => withTakenOut(notes, note.id, subtask, book, Date.now()));
            const done = await send(
                t('subtasks.moveFailed'),
                () => port.takeSubtaskOut(book, note.id, subtask.id),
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
