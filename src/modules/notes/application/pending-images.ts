import type { ImageTarget, Note } from '../domain/notes.types';
import type { NotesPort } from './notes.port';

/**
 * Images on their way to a note: a file pasted, or those of a drop. `add` gives them to a note, or
 * to a new one, all or none. Whoever holds them revokes the previews.
 */
export interface PendingImages {
    names: string[];
    /** Object URL of a pasted image, revoked once added or left out; none: the names show. */
    previews: string[];
    add: (target: ImageTarget) => Promise<Note>;
}

/**
 * Images pasted into a book, each file on its own, to be added through the port: one the backend
 * refuses waits alone, the others added.
 */
export function pastedImages(
    port: Pick<NotesPort, 'addImage'>,
    book: string,
    files: readonly File[],
): PendingImages[] {
    return files.map((file) => ({
        names: [file.name],
        previews: file.type.startsWith('image/') ? [URL.createObjectURL(file)] : [],
        add: async (target) =>
            port.addImage(book, target, new Uint8Array(await file.arrayBuffer())),
    }));
}
