import type { ImageTarget, Note } from '../domain/notes.types';
import type { ImageDrop, NotesPort } from './notes.port';

/**
 * Images on their way to a note: a file pasted, or those of a drop. Of no book until added: where a
 * note being written goes may still change. Whoever holds them lets their previews go
 * (`releaseImages`; `waitingImages` in a draft).
 */
export interface PendingImages {
    /** Tells them from any other: the same file may come twice. */
    id: number;
    names: string[];
    /** Object URL of a pasted image; none: the names show. */
    previews: string[];
    /** Gives them to a note of a book, or to a new one there, all or none. */
    add: (book: string, target: ImageTarget) => Promise<Note>;
}

let lastId = 0;

function pendingImages(images: Omit<PendingImages, 'id'>): PendingImages {
    lastId += 1;
    return { id: lastId, ...images };
}

/**
 * Images pasted, each file on its own, to be added through the port: one the backend refuses
 * waits alone, the others added.
 */
export function pastedImages(
    port: Pick<NotesPort, 'addImage'>,
    files: readonly File[],
): PendingImages[] {
    return files.map((file) =>
        pendingImages({
            names: [file.name],
            previews: file.type.startsWith('image/') ? [URL.createObjectURL(file)] : [],
            add: async (book, target) =>
                port.addImage(book, target, new Uint8Array(await file.arrayBuffer())),
        }),
    );
}

/** Images dropped, all those of a drop together: named, without previews. */
export function droppedImages({
    names,
    add,
}: Pick<Extract<ImageDrop, { kind: 'drop' }>, 'names' | 'add'>): PendingImages {
    return pendingImages({ names, previews: [], add });
}

/** Frees what images hold for their previews, once added or left out. */
export function releaseImages(pending: readonly PendingImages[]) {
    for (const images of pending) {
        for (const url of images.previews) URL.revokeObjectURL(url);
    }
}

/** What becomes of the images waiting in a draft (`pending`), changed as `setDraft` changes it. */
export function waitingImages<Draft extends { pending: readonly PendingImages[] }>(
    setDraft: (change: (draft: Draft) => Draft) => void,
) {
    const change = (next: (pending: readonly PendingImages[]) => readonly PendingImages[]) =>
        setDraft((draft) => ({ ...draft, pending: next(draft.pending) }));
    return {
        /** Images pasted or dropped wait with the rest. */
        take: (images: readonly PendingImages[]) => change((pending) => [...pending, ...images]),
        /** Images left out of the note. */
        drop: (images: PendingImages) => {
            releaseImages([images]);
            change((pending) => pending.filter((each) => each !== images));
        },
        /**
         * Images sent to a note: they go, but for those `left` out by a step that failed, which wait
         * again before what came meanwhile.
         */
        sent: (images: readonly PendingImages[], left: readonly PendingImages[]) => {
            releaseImages(images.filter((each) => !left.includes(each)));
            change((pending) => [...left, ...pending.filter((each) => !images.includes(each))]);
        },
    };
}
