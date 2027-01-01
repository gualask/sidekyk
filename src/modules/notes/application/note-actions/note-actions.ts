import { useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useTranslation } from '@/shared/i18n';
import { useShowToast } from '@/shared/ui/toasts';
import type { MoveBook } from '../../domain/destination';
import { contentOf, positionAfter, withItemAt } from '../../domain/notes';
import type {
    ImageTarget,
    Mark,
    MovedNote,
    Note,
    NoteImage,
    NotePart,
    NoteStatus,
    SubtaskStatus,
} from '../../domain/notes.types';
import { statusNow, withoutStatus, withStatus } from '../../domain/status';
import { useNotesPort } from '../notes.port';
import type { PendingImages } from '../pending-images';
import { bookChanges } from './book-changes';
import { type NoteChanges, noteChanges } from './note-changes';
import { subtaskActions } from './subtask-actions';

/** A sub-task written with its note: what it says, its status, and the images waiting for it. */
export interface WrittenSubtask {
    text: string;
    status: SubtaskStatus;
    images: readonly PendingImages[];
}

/**
 * A note to add on top of its book: what it says, its status, the images waiting for it, and its
 * sub-tasks, if it was written with some.
 */
interface NewNote {
    text: string;
    status: NoteStatus;
    images: readonly PendingImages[];
    subtasks?: readonly WrittenSubtask[];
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
            ...subtaskActions(changes),
            ...addActions(changes),
            ...imageActions(changes),
            ...moveActions(changes),
        };
    }, [book, port, client, showToast, i18n]);
}

export type NoteActions = ReturnType<typeof useNoteActions>;

/** The changes to a note in its book: its text, status and place, or taken away. */
function noteActions(changes: NoteChanges) {
    const { book, port, i18n, current, send } = changes;
    const { drop, updated, patch, patchPart, restore, toldWithUndo } = changes;
    const { t } = i18n;

    /** Takes a note's status begun at `since` off its record, while it is still the last. */
    const undoStatus = (id: string, since: number) => {
        patch(id, ({ statuses }) => ({ statuses: withoutStatus(statuses, since) }));
        return send(
            t('notes.undoFailed'),
            () => port.undoNoteStatus(book, id, since),
            (changed) => updated([changed]),
        );
    };
    /** Deletes a note, saying nothing; whether it went. */
    const takeAway = (note: Note) => {
        drop(note);
        return send(t('notes.deleteFailed'), () => port.deleteNote(book, note.id).then(() => true));
    };

    return {
        /** Saves the text of a part; whether it was saved, so a failure is tried again. */
        setText: async (part: NotePart, text: string) => {
            patchPart(part, () => ({ text }));
            const saved = await send(
                t('notes.saveFailed'),
                () => port.setNoteText(book, part, text),
                (note) => updated([note]),
            );
            return saved !== undefined;
        },
        /**
         * Gives a note a status, begun now; the one it has changes nothing. Done says so, with
         * Undo, which takes it off the note's record: any other shows by itself.
         */
        setStatus: async (note: Note, status: NoteStatus) => {
            if (statusNow(note).status === status) return;
            patch(note.id, ({ statuses }) => ({
                statuses: withStatus(statuses, status, Date.now()),
            }));
            const changed = await send(
                t('notes.changeFailed'),
                () => port.setNoteStatus(book, note.id, status),
                (answer) => updated([answer]),
            );
            if (!changed || status !== 'done') return;
            const { since } = statusNow(changed);
            toldWithUndo(t('notes.done'), () => undoStatus(note.id, since));
        },
        /** Puts a note right after the note `after`, or on top (null). */
        place: (note: Note, after: string | null) => {
            const position = positionAfter(current() ?? [], note.id, after);
            patch(note.id, () => ({ position }));
            void send(t('notes.moveFailed'), () => port.placeNote(book, note.id, after), updated);
        },
        /** Deletes a note; the toast brings it back as it was. */
        remove: async (note: Note) => {
            if (await takeAway(note)) toldWithUndo(t('notes.deleted'), () => restore(note));
        },
        /** Tells where a note just added here is, as it is not on screen: Undo takes it away. */
        toldAdded: (note: Note, { name }: MoveBook) =>
            toldWithUndo(t('notes.addedTo', { name }), () => takeAway(note)),
    };
}

/** The notes added, and the images added to one. */
function addActions(changes: NoteChanges) {
    const { book, port, i18n, send, put } = changes;
    const { t } = i18n;

    /** Adds images to a part of a note, or to a new note; the note as stored, or undefined. */
    const addImages = (pending: PendingImages, target: ImageTarget) =>
        send(t('notes.addImageFailed'), () => pending.add(book, target), put);

    return {
        /**
         * A note on top of its book, begun in its status: made by its text and its sub-tasks, or by
         * its first image without any, before the images left, which take a while.
         */
        addNote: async ({ text, status, images, subtasks = [] }: NewNote): Promise<AddedNote> => {
            const waiting = imagesToAdd(images, subtasks);
            const leftFrom = (at: number) => waiting.slice(at).map(({ pending }) => pending);
            let note: Note | undefined;
            if (text.trim() !== '' || subtasks.length > 0) {
                const parts = subtasks.map(({ text, status }) => ({ text, status }));
                const add = () => port.addNote(book, text, status, parts);
                note = await send(t('notes.addFailed'), add, put);
                if (!note) return { note, left: leftFrom(0) };
            }
            const made = note?.subtasks ?? [];
            for (const [at, { pending, index }] of waiting.entries()) {
                const subtask = index === null ? null : made[index].id;
                const added = await addImages(
                    pending,
                    note
                        ? { kind: 'part', part: { note: note.id, subtask } }
                        : { kind: 'new', status },
                );
                if (!added) return { note, left: leftFrom(at) };
                note = added;
            }
            return { note, left: [] };
        },
        addImages,
    };
}

/**
 * The images to add with a note: its own, then those of its sub-tasks, each with the place of the
 * sub-task it is for among them; null for the note.
 */
function imagesToAdd(images: readonly PendingImages[], subtasks: readonly WrittenSubtask[]) {
    return [
        ...images.map((pending) => ({ pending, index: null })),
        ...subtasks.flatMap(({ images }, index) => images.map((pending) => ({ pending, index }))),
    ];
}

/** The changes to the images of a part of a note. */
function imageActions(changes: NoteChanges) {
    const { book, port, i18n, current, send, updated, patchPart, toldWithUndo } = changes;
    const { t } = i18n;

    /** Puts an image taken out back where it was, the rest as it is by then. */
    const putBack = (part: NotePart, image: NoteImage, index: number) => {
        patchPart(part, ({ images }) => ({ images: withItemAt(images, image, index) }));
        return send(
            t('notes.undoFailed'),
            () => port.restoreImage(book, part, image, index),
            (note) => updated([note]),
        );
    };

    return {
        /**
         * Marks an image anew: `draw` gives the PNG of the marks over the image as given (none
         * without marks). The note as stored, or undefined when it failed.
         */
        markImage: (
            part: NotePart,
            image: NoteImage,
            marks: Mark[],
            draw: () => Promise<Uint8Array<ArrayBuffer> | null>,
        ) =>
            send(
                t('notes.markImageFailed'),
                async () => port.markImage(book, part, image.id, marks, await draw()),
                (marked) => updated([marked]),
            ),
        /** Takes an image out; the toast puts it back. */
        removeImage: async (part: NotePart, image: NoteImage) => {
            const images = contentOf(current() ?? [], part)?.images ?? [];
            const index = images.findIndex(({ id }) => id === image.id);
            if (index < 0) return;
            patchPart(part, ({ images }) => ({ images: images.filter((i) => i.id !== image.id) }));
            const removed = await send(
                t('notes.removeImageFailed'),
                () => port.removeImage(book, part, image.id),
                (note) => updated([note]),
            );
            if (removed) toldWithUndo(t('notes.imageRemoved'), () => putBack(part, image, index));
        },
    };
}

/** A note going to another book. */
function moveActions(changes: NoteChanges) {
    const { book, port, i18n, drop, forget, send, put, toldWithUndo } = changes;
    const { t } = i18n;

    /** Back in its place: the backend knows what changed since, where the note is by then. */
    const putBack = (note: Note, { to }: MovedNote) =>
        send(t('notes.undoFailed'), () => port.unmoveNote(to, note, book), put);

    return {
        /**
         * Moves a note to another book (the Move dialog); Undo puts it back in its book and place.
         * The book it went to is read again when it shows. `added`: a note just written into the
         * Inbox for there (the quick note), as the toast then says; its Undo leaves it in the
         * Inbox, so that a note written from another app is never lost.
         */
        moveNote: async (
            note: Note,
            { book: to, name }: MoveBook,
            { added = false }: { added?: boolean } = {},
        ) => {
            drop(note);
            const moved = await send(t('notes.moveFailed'), () => port.moveNote(book, note.id, to));
            if (!moved) return;
            forget(moved.to);
            toldWithUndo(t(added ? 'notes.addedTo' : 'notes.moved', { name }), async () => {
                await putBack(note, moved);
                forget(moved.to);
            });
        },
    };
}
