import {
    type ImageDrop,
    type ImageTarget,
    imageFile,
    type Note,
    type NoteImage,
    type NotesPort,
    sourceImage,
} from '@/modules/notes';
import { failure } from './failure';
import { newId } from './new-id';
import { addedNote, type Book, noteOf } from './note-books.fixture';

/** An image as Vite serves it, with its size on disk and in pixels. */
interface ServedImage {
    url: string;
    size: number;
    width: number;
    height: number;
}

/** The notes' images in a browser tab, and where each is, by its id. */
export type FixtureNoteImages = ReturnType<typeof fixtureNoteImages>;

/** The notes' images: Vite's URL for those the fixtures serve, one made for the bytes of others. */
export function fixtureNoteImages() {
    const urls = new Map<string, string>();
    const kept = (url: string) => {
        const id = newId();
        urls.set(id, url);
        return id;
    };
    const keptBytes = (bytes: Uint8Array<ArrayBuffer>, kind: NoteImage['kind']) =>
        kept(URL.createObjectURL(new Blob([bytes], { type: `image/${kind}` })));
    return {
        /** Where the image is: the same for the image and its thumbnail. */
        url: (id: string) => urls.get(id) ?? '',
        /** One the fixtures serve. */
        served: ({ url, size, width, height }: ServedImage): NoteImage => ({
            id: kept(url),
            kind: 'png',
            width,
            height,
            bytes: size,
            marked: null,
        }),
        /** As the backend's `add_images`: a format every webview shows, its size measured. */
        read: async (bytes: Uint8Array<ArrayBuffer>): Promise<NoteImage> => {
            const kind = kindOf(bytes);
            if (!kind) throw failure('image_unsupported');
            const bitmap = await createImageBitmap(
                new Blob([bytes], { type: `image/${kind}` }),
            ).catch(() => {
                throw failure('image_unsupported');
            });
            const image: NoteImage = {
                id: keptBytes(bytes, kind),
                kind,
                width: bitmap.width,
                height: bitmap.height,
                bytes: bytes.length,
                marked: null,
            };
            bitmap.close();
            return image;
        },
        /** A marked image's drawn PNG, under a new id. */
        drawn: (png: Uint8Array<ArrayBuffer>) => keptBytes(png, 'png'),
    };
}

/** The kind of an image's bytes, by their first ones, as the backend tells it; null for others. */
function kindOf(bytes: Uint8Array): NoteImage['kind'] | null {
    const starts = (...head: number[]) => head.every((b, i) => bytes[i] === b);
    if (starts(0x89, 0x50, 0x4e, 0x47)) return 'png';
    if (starts(0xff, 0xd8, 0xff)) return 'jpeg';
    if (starts(0x47, 0x49, 0x46)) return 'gif';
    if (starts(0x52, 0x49, 0x46, 0x46) && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP') {
        return 'webp';
    }
    return null;
}

/**
 * A drop's files, added through `addImage` as the backend adds them: all or none, the first to
 * `target`, the rest to the note it gave.
 */
async function addDropped(
    files: readonly File[],
    target: ImageTarget,
    addImage: (target: ImageTarget, bytes: Uint8Array<ArrayBuffer>) => Promise<Note>,
): Promise<Note> {
    const read = await Promise.all(
        files.map(async (file) => new Uint8Array(await file.arrayBuffer())),
    );
    if (read.some((bytes) => !kindOf(bytes))) throw failure('image_unsupported');
    const [first, ...rest] = read;
    let note = await addImage(target, first);
    for (const bytes of rest) note = await addImage({ kind: 'note', id: note.id }, bytes);
    return note;
}

/** Whether a drag brings files. */
function hasFiles(event: DragEvent): boolean {
    return event.dataTransfer?.types.includes('Files') ?? false;
}

/** The browser's own file drags, as the app's (`tauri/notes.ts`) follows the system's. */
function onBrowserImageDrop(
    addImage: NotesPort['addImage'],
    listener: (drop: ImageDrop) => void,
): () => void {
    const over = (event: DragEvent) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        listener({ kind: 'over', x: event.clientX, y: event.clientY });
    };
    const leave = (event: DragEvent) => {
        // leaving the page, not moving between its elements
        if (event.relatedTarget === null) listener({ kind: 'leave' });
    };
    const drop = (event: DragEvent) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        const dropped = [...(event.dataTransfer?.files ?? [])];
        listener({
            kind: 'drop',
            x: event.clientX,
            y: event.clientY,
            names: dropped.map((file) => file.name),
            add: (book, target) =>
                addDropped(dropped, target, (to, bytes) => addImage(book, to, bytes)),
        });
    };
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => {
        window.removeEventListener('dragover', over);
        window.removeEventListener('dragleave', leave);
        window.removeEventListener('drop', drop);
    };
}

/** The images of a book's notes, and a note's copy, which says where they are. */
export function imageCommands(book: (key: string) => Book, images: FixtureNoteImages) {
    /** As the backend's `add_images`: the image read, in the note given or a new one. */
    const addImage: NotesPort['addImage'] = async (key, target: ImageTarget, bytes) => {
        const b = book(key);
        const image = await images.read(bytes);
        const found = target.kind === 'note' ? noteOf(b, target.id) : addedNote(b, target.list, '');
        found.images = [...found.images, image];
        found.edited = Date.now();
        return { ...found };
    };
    return {
        addImage,
        // as the backend's `mark_image`: the drawn PNG under a new id, the image as given kept
        markImage: async (key, id, image, marks, drawn) => {
            const found = noteOf(book(key), id);
            const index = found.images.findIndex((i) => i.id === image);
            if (index < 0) throw failure('unknown');
            const current = found.images[index];
            const given = sourceImage(current);
            const source = { id: given.id, kind: given.kind, bytes: given.bytes };
            let replacement: NoteImage;
            if (marks.length === 0) {
                replacement = given;
            } else {
                if (!drawn) throw failure('unknown');
                replacement = {
                    ...current,
                    id: images.drawn(drawn),
                    kind: 'png',
                    bytes: drawn.length,
                    marked: { source, marks },
                };
            }
            found.images = found.images.map((i, at) => (at === index ? replacement : i));
            found.edited = Date.now();
            return { ...found };
        },
        removeImage: async (key, id, image) => {
            const found = noteOf(book(key), id);
            found.images = found.images.filter((i) => i.id !== image);
            found.edited = Date.now();
            return { ...found };
        },
        // as the backend's `copy_text`, the images where a Mac would keep them
        copyNote: async (key, id) => {
            const found = noteOf(book(key), id);
            if (found.images.length === 0) return found.text;
            const paths = found.images
                .map(
                    (i) =>
                        `/Users/dev/Library/Application Support/sidekyk/notes/${key}/${imageFile(i, false)}`,
                )
                .join('\n');
            const text = found.text.trimEnd();
            return text === '' ? paths : `${text}\n\n${paths}`;
        },
        imagePng: async (_key, image) => (await fetch(images.url(image.id))).blob(),
        imageUrl: (_key, image) => images.url(image.id),
        onImageDrop: (listener) => onBrowserImageDrop(addImage, listener),
    } satisfies Partial<NotesPort>;
}
