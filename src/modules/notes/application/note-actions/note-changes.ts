import {
    type NoteContent,
    withContent,
    withNotes,
    withoutNote,
    withUpdated,
} from '../../domain/notes';
import type { Note, NotePart } from '../../domain/notes.types';
import { withNoteBack } from '../../domain/subtasks';
import type { BookChanges } from './book-changes';

/** A book's changes, and how its notes on screen take one. */
export type NoteChanges = ReturnType<typeof noteChanges>;

/** What every change to a book's notes is made with, over the book's own (`bookChanges`). */
export function noteChanges(changes: BookChanges) {
    const { book, port, i18n, showToast, update, send } = changes;
    /** Notes as the backend has them now, those gone meanwhile left out. */
    const updated = (notes: readonly Note[]) => update((all) => withUpdated(all, notes));
    /** A note on screen changed, from what it is by now. */
    const changed = (id: string, change: (note: Note) => Note) =>
        update((notes) => notes.map((note) => (note.id === id ? change(note) : note)));
    return {
        ...changes,
        /** A note new here, or back. */
        put: (note: Note) => update((notes) => withNotes(notes, [note])),
        /** A note gone from here. */
        drop: (note: Note) => update((notes) => withoutNote(notes, note.id)),
        updated,
        /** A note on screen with some of its fields changed. */
        patch: (id: string, fields: (note: Note) => Partial<Note>) =>
            changed(id, (note) => ({ ...note, ...fields(note) })),
        /** The text or the images of a part of a note on screen changed. */
        patchPart: (part: NotePart, change: (content: NoteContent) => Partial<NoteContent>) =>
            changed(part.note, (note) => withContent(note, part, change)),
        /** Puts a note back where it was, deleted or made a sub-task (undo). */
        restore: (was: Note) => {
            update((notes) => withNoteBack(notes, was, Date.now()));
            return send(i18n.t('notes.undoFailed'), () => port.restoreNote(book, was), updated);
        },
        /** Says what came of a change, with Undo, which undoes only that. */
        toldWithUndo: (title: string, undo: () => Promise<unknown>) =>
            showToast({
                title,
                action: { label: i18n.t('notes.undo'), run: () => void undo() },
            }),
    };
}
