import { useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { type Translator, useTranslation } from '@/shared/i18n';
import { useShowToast } from '@/shared/ui/toasts';
import type { Move } from '../../domain/destination';
import {
    openNotes,
    positionAt,
    withImageBack,
    withNotes,
    withoutNote,
    withUpdated,
} from '../../domain/notes';
import type { ImageTarget, Mark, MovedNote, Note, NoteImage } from '../../domain/notes.types';
import { useNotesPort } from '../notes.port';
import type { PendingImages } from '../pending-images';
import { type BookChanges, bookChanges } from './book-changes';
import { listActions } from './list-actions';

/**
 * What Undo does to a note just written into the Inbox and moved where it goes: puts it back into
 * the Inbox (`back`, the quick note's: a note written from another app is never lost) or takes it
 * away (`away`, the `⌘N` box's: no note left anywhere).
 */
export type AddedUndo = 'back' | 'away';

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
    return {
        ...changes,
        put,
        /** Notes as the backend has them now, those gone meanwhile left out. */
        updated: (notes: readonly Note[]) => update((all) => withUpdated(all, notes)),
        /** A note as on screen, with some of its fields changed. */
        patch: (id: string, fields: Partial<Note>) =>
            update((notes) => ({
                ...notes,
                notes: notes.notes.map((note) => (note.id === id ? { ...note, ...fields } : note)),
            })),
        /** Puts a note back as it was given, deleted or not. */
        restore: async (note: Note) => {
            put(note);
            await send(i18n.t('notes.undoFailed'), () => port.restoreNote(book, note), put);
        },
    };
}

/** The changes to a note in its book: its text, its place, done, taken away. */
function noteActions(changes: NoteChanges) {
    const { book, port, i18n, showToast, current, update, send } = changes;
    const { updated, patch, restore } = changes;
    const { t } = i18n;

    const markDone = (note: Note, done: boolean) => {
        patch(note.id, { done: done ? Date.now() : null });
        return send(
            t('notes.changeFailed'),
            () => port.setNoteDone(book, note.id, done),
            (changed) => updated([changed]),
        );
    };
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
        /** Done, with Undo; or open again. */
        setDone: async (note: Note, done: boolean) => {
            const changed = await markDone(note, done);
            if (changed && done) {
                showToast({
                    title: t('notes.done'),
                    action: { label: t('notes.undo'), run: () => void markDone(changed, false) },
                });
            }
        },
        /** Moves a note to `index` among the open notes of `list`. */
        place: (note: Note, list: string, index: number) => {
            const notes = current();
            if (notes) {
                const position = positionAt(openNotes(notes.notes, list), note.id, index);
                patch(note.id, { list, position });
            }
            void send(
                t('notes.moveFailed'),
                () => port.placeNote(book, note.id, list, index),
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
        /**
         * Tells a note just added here where it is not shown (the `⌘N` box, into the Inbox): Undo
         * takes it away.
         */
        toldAdded: (note: Note, name: string) =>
            showToast({
                title: t('notes.addedTo', { name }),
                action: { label: t('notes.undo'), run: () => void takeAway(note) },
            }),
    };
}

/** The notes added with their images, and the changes to a note's images. */
function imageActions(changes: NoteChanges) {
    const { book, port, i18n, showToast, current, send, put, updated, patch, restore } = changes;
    const { t } = i18n;

    /** A note on top of a list; the note as stored, or undefined when it failed. */
    const add = (list: string, text: string) =>
        send(t('notes.addFailed'), () => port.addNote(book, list, text), put);
    /** Adds images to a note, or to a new one; the note as stored, or undefined. */
    const addImages = (pending: PendingImages, target: ImageTarget) =>
        send(t('notes.addImageFailed'), () => pending.add(target), put);

    return {
        /**
         * A note on top of a list with its text and the images waiting for it, in order. The
         * note as stored, if any was made, and the images left out by a step that failed (a
         * toast says why): the field keeps those, never the text of a note made.
         */
        addWithImages: async (
            list: string,
            text: string,
            pending: readonly PendingImages[],
        ): Promise<{ note: Note | undefined; left: PendingImages[] }> => {
            let note: Note | undefined;
            if (text.trim() !== '') {
                note = await add(list, text);
                if (!note) return { note, left: [...pending] };
            }
            for (const [index, images] of pending.entries()) {
                const target: ImageTarget = note
                    ? { kind: 'note', id: note.id }
                    : { kind: 'new', list };
                const added = await addImages(images, target);
                if (!added) return { note, left: pending.slice(index) };
                note = added;
            }
            return { note, left: [] };
        },
        addImages,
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
    /** Out of the book it went to, and left nowhere. */
    const takeAway = ({ to, note }: MovedNote) =>
        send(t('notes.undoFailed'), () => port.deleteNote(to, note.id));

    return {
        /**
         * Moves a note to another book or list (the Move dialog); Undo puts it back in its book,
         * list and place. The book it went to is read again when it shows. `added`: a note just
         * written into the Inbox for there (the quick note, the `⌘N` box), as the toast says, and
         * what its Undo does.
         */
        moveNote: async (note: Note, move: Move, { added }: { added?: AddedUndo } = {}) => {
            update((notes) => withoutNote(notes, note.id));
            const moved = await send(t('notes.moveFailed'), () =>
                port.moveNote(book, note.id, move.to, move.list),
            );
            if (!moved) return;
            if (moved.to === book) put(moved.note);
            forget(moved.to);
            const undo = async () => {
                await (added === 'away' ? takeAway(moved) : putBack(note, moved));
                forget(moved.to);
            };
            showToast({
                title: movedTitle(move, added !== undefined, i18n),
                action: { label: t('notes.undo'), run: () => void undo() },
            });
        },
    };
}

/** What the toast of a move says: where a note just written was added, or where another went. */
function movedTitle({ name, listName }: Move, added: boolean, { t }: Translator): string {
    if (!added) return t('notes.moved', { name });
    return listName
        ? t('notes.addedToList', { name, list: listName })
        : t('notes.addedTo', { name });
}
