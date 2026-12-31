import { useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { type Translator, useTranslation } from '@/shared/i18n';
import { useShowToast } from '@/shared/ui/toasts';
import type { Move } from '../../domain/destination';
import {
    positionAfter,
    withImageBack,
    withNotes,
    withoutNote,
    withUpdated,
} from '../../domain/notes';
import type {
    ImageTarget,
    ListTarget,
    Mark,
    MovedNote,
    Note,
    NoteImage,
    NoteStatus,
} from '../../domain/notes.types';
import { useNotesPort } from '../notes.port';
import type { PendingImages } from '../pending-images';
import { type BookChanges, bookChanges } from './book-changes';
import { listActions, listFor } from './list-actions';

/** A note to add: where, on top of its list, what it says, and the images waiting for it. */
interface NewNote {
    list: ListTarget;
    text: string;
    /** The one it starts in, if not the one every note is made with, To do. */
    status?: NoteStatus;
    images: readonly PendingImages[];
}

/**
 * What came of a note to add: the note, if one was made, and the images left out by a step that
 * failed (a toast says why), for the field to keep: never the text of a note made.
 */
export interface AddedNote {
    note: Note | undefined;
    left: PendingImages[];
}

/** How a field adds what is written in it: a note of a text and its images. */
export type AddNote = (text: string, images: readonly PendingImages[]) => Promise<AddedNote>;

/**
 * Every change to a book's notes. Each shows at once in the cache, then goes to the backend
 * after the changes made before it (`bookChanges`). What can be undone says so in a toast with
 * Undo, which undoes only that.
 */
export function useNoteActions(book: string) {
    const port = useNotesPort();
    const client = useQueryClient();
    const showToast = useShowToast();
    const i18n = useTranslation();

    return useMemo(() => {
        const changes = noteChanges(bookChanges({ book, port, client, showToast, i18n }));
        return {
            ...noteActions(changes),
            ...addActions(changes),
            ...imageActions(changes),
            ...moveActions(changes),
            ...listActions(changes),
        };
    }, [book, port, client, showToast, i18n]);
}

export type NoteActions = ReturnType<typeof useNoteActions>;

/** A book's changes, and how its notes on screen take one. */
type NoteChanges = ReturnType<typeof noteChanges>;

function noteChanges(changes: BookChanges) {
    const { book, port, i18n, update, send } = changes;
    /** A note new here, or back. */
    const put = (note: Note) => update((notes) => withNotes(notes, [note]));
    /** Notes as the backend has them now, those gone meanwhile left out. */
    const updated = (notes: readonly Note[]) => update((all) => withUpdated(all, notes));
    /** A note as on screen, with some of its fields changed. */
    const patch = (id: string, fields: Partial<Note>) =>
        update((notes) => ({
            ...notes,
            notes: notes.notes.map((note) => (note.id === id ? { ...note, ...fields } : note)),
        }));
    return {
        ...changes,
        put,
        updated,
        patch,
        /** A status begun now (null), or at the start it had, when Undo gives it back. */
        giveStatus: (id: string, status: NoteStatus, since: number | null) => {
            patch(id, { status, since: since ?? Date.now() });
            return send(
                i18n.t('notes.changeFailed'),
                () => port.setNoteStatus(book, id, status, since),
                (changed) => updated([changed]),
            );
        },
        /** Puts a note back as it was given, deleted or not. */
        restore: async (note: Note) => {
            put(note);
            await send(i18n.t('notes.undoFailed'), () => port.restoreNote(book, note), put);
        },
    };
}

/** The changes to a note in its book: its text, status and place, or taken away. */
function noteActions(changes: NoteChanges) {
    const { book, port, i18n, showToast, current, update, send } = changes;
    const { updated, patch, giveStatus, restore } = changes;
    const { t } = i18n;

    /** Deletes a note, saying nothing; whether it went. */
    const takeAway = (note: Note) => {
        update((notes) => withoutNote(notes, note.id));
        return send(t('notes.deleteFailed'), () => port.deleteNote(book, note.id).then(() => true));
    };

    return {
        /** Saves a note's text; whether it was saved, so a failure is tried again. */
        setText: async (id: string, text: string) => {
            patch(id, { text });
            const saved = await send(
                t('notes.saveFailed'),
                () => port.setNoteText(book, id, text),
                (note) => updated([note]),
            );
            return saved !== undefined;
        },
        /**
         * Gives a note a status, begun now; the one it has changes nothing. Done says so, with
         * Undo, which gives back the status and the start it had: any other shows by itself.
         */
        setStatus: async (note: Note, status: NoteStatus) => {
            if (note.status === status) return;
            const changed = await giveStatus(note.id, status, null);
            if (!changed || status !== 'done') return;
            showToast({
                title: t('notes.done'),
                action: {
                    label: t('notes.undo'),
                    run: () => void giveStatus(note.id, note.status, note.since),
                },
            });
        },
        /** Puts a note in `list` right after its note `after`, or on top (null). */
        place: (note: Note, list: string, after: string | null) => {
            const notes = current();
            if (notes) {
                const position = positionAfter(notes.notes, note.id, list, after);
                patch(note.id, { list, position });
            }
            void send(
                t('notes.moveFailed'),
                () => port.placeNote(book, note.id, list, after),
                updated,
            );
        },
        /** Deletes a note; the toast brings it back as it was. */
        remove: async (note: Note) => {
            if (!(await takeAway(note))) return;
            showToast({
                title: t('notes.deleted'),
                action: { label: t('notes.undo'), run: () => void restore(note) },
            });
        },
        /** Tells where a note just added here is, as it is not on screen: Undo takes it away. */
        toldAdded: (note: Note, place: Move) =>
            showToast({
                title: addedTitle(place, i18n),
                action: { label: t('notes.undo'), run: () => void takeAway(note) },
            }),
    };
}

/** The notes added, and the images added to one. */
function addActions(changes: NoteChanges) {
    const { book, port, i18n, send, put, giveStatus } = changes;
    const { t } = i18n;

    /** Adds images to a note, or to a new one; the note as stored, or undefined. */
    const addImages = (pending: PendingImages, target: ImageTarget) =>
        send(t('notes.addImageFailed'), () => pending.add(book, target), put);

    return {
        /**
         * A note on top of a list: made by its text, or by its first image without one, then given
         * its status, before the images left, which take a while.
         */
        addNote: async ({ list, text, status, images }: NewNote): Promise<AddedNote> => {
            const into = await listFor(changes, list);
            if (into === undefined) return { note: undefined, left: [...images] };
            const begun = async (made: Note | undefined) => {
                if (made && status && made.status !== status) {
                    await giveStatus(made.id, status, null);
                }
                return made;
            };
            let note: Note | undefined;
            if (text.trim() !== '') {
                const add = () => port.addNote(book, into, text);
                note = await begun(await send(t('notes.addFailed'), add, put));
                if (!note) return { note, left: [...images] };
            }
            for (const [index, pending] of images.entries()) {
                const added = note
                    ? await addImages(pending, { kind: 'note', id: note.id })
                    : await begun(await addImages(pending, { kind: 'new', list: into }));
                if (!added) return { note, left: images.slice(index) };
                note = added;
            }
            return { note, left: [] };
        },
        addImages,
    };
}

/** The changes to a note's images. */
function imageActions(changes: NoteChanges) {
    const { book, port, i18n, showToast, current, send } = changes;
    const { updated, patch, restore } = changes;
    const { t } = i18n;

    return {
        /**
         * Marks a note's image anew: `draw` gives the PNG of the marks over the image as given
         * (none without marks). The note as stored, or undefined when it failed.
         */
        markImage: (
            note: Note,
            image: NoteImage,
            marks: Mark[],
            draw: () => Promise<Uint8Array<ArrayBuffer> | null>,
        ) =>
            send(
                t('notes.markImageFailed'),
                async () => port.markImage(book, note.id, image.id, marks, await draw()),
                (marked) => updated([marked]),
            ),
        /** Takes an image out of a note; the toast puts it back, the rest as it is by then. */
        removeImage: async (note: Note, image: NoteImage) => {
            patch(note.id, { images: note.images.filter((i) => i.id !== image.id) });
            const changed = await send(
                t('notes.removeImageFailed'),
                () => port.removeImage(book, note.id, image.id),
                (removed) => updated([removed]),
            );
            if (!changed) return;
            showToast({
                title: t('notes.imageRemoved'),
                action: {
                    label: t('notes.undo'),
                    run: () => void restore(withImageBack(current(), note, image)),
                },
            });
        },
    };
}

/** A note going to another book or list. */
function moveActions(changes: NoteChanges) {
    const { book, port, i18n, showToast, update, forget, send, put } = changes;
    const { t } = i18n;

    /** Back in its place: the backend knows what changed since, where the note is by then. */
    const putBack = (note: Note, { to }: MovedNote) =>
        send(t('notes.undoFailed'), () => port.unmoveNote(to, note, book), put);

    return {
        /**
         * Moves a note to another book or list (the Move dialog); Undo puts it back in its book,
         * list and place. The book it went to is read again when it shows. `added`: a note just
         * written into the Inbox for there (the quick note), as the toast then says; its Undo leaves
         * it in the Inbox, so that a note written from another app is never lost.
         */
        moveNote: async (note: Note, move: Move, { added = false }: { added?: boolean } = {}) => {
            update((notes) => withoutNote(notes, note.id));
            const moved = await send(t('notes.moveFailed'), () =>
                port.moveNote(book, note.id, move.to, move.list),
            );
            if (!moved) return;
            if (moved.to === book) put(moved.note);
            forget(moved.to);
            const undo = async () => {
                await putBack(note, moved);
                forget(moved.to);
            };
            showToast({
                title: added ? addedTitle(move, i18n) : t('notes.moved', { name: move.name }),
                action: { label: t('notes.undo'), run: () => void undo() },
            });
        },
    };
}

/** What the toast of a note just written says: where it was added. */
function addedTitle({ name, listName }: Move, { t }: Translator): string {
    return listName
        ? t('notes.addedToList', { name, list: listName })
        : t('notes.addedTo', { name });
}
