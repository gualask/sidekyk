import { type CaptureEvent, contentOf, type Note, type NotesPort, ownPart } from '@/modules/notes';
import { failure } from './failure';
import { REPOSITORY_IMAGES } from './fixture-files';
import { newId } from './new-id';

/** The capture's part of the notes port. */
export type FixtureCapturePort = Pick<
    NotesPort,
    | 'canCapture'
    | 'startCapture'
    | 'onCapture'
    | 'writeCapture'
    | 'dropCrops'
    | 'cropPng'
    | 'cropUrl'
    | 'openCaptureSettings'
>;

/**
 * The capture in a browser tab: a capture picks the hero image a moment later, as if an area had
 * been dragged, and the capture window opens on it (`onTaken`), as the backend opens it. A draft's
 * crops are the hero image's bytes; writing one goes through the notes' own commands.
 */
export function fixtureCapture(
    notes: Pick<NotesPort, 'addImage' | 'markImage' | 'setNoteText'>,
    onTaken: (width: number, height: number) => void,
): FixtureCapturePort {
    const crops = new Map<string, Uint8Array<ArrayBuffer>>();
    /** A crop's bytes; one the draft no longer holds fails. */
    const cropOf = (crop: string) => {
        const bytes = crops.get(crop);
        if (!bytes) throw failure('unknown');
        return bytes;
    };
    const listeners = new Set<(event: CaptureEvent) => void>();
    const heroUrl = REPOSITORY_IMAGES['public/hero.png'].url;
    return {
        canCapture: async () => true,
        startCapture: async (into) => {
            const area = await fetch(heroUrl);
            const bytes = new Uint8Array(await area.arrayBuffer());
            const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
            const { width, height } = bitmap;
            bitmap.close();
            const crop = newId();
            crops.set(crop, bytes);
            setTimeout(() => {
                for (const listener of listeners) {
                    listener({ kind: 'taken', crop, width, height, into });
                }
                onTaken(width, height);
            }, 300);
        },
        onCapture: (listener) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        // as the backend's `write_capture`, step by step: each crop, a new note made by the first,
        // its marks or those of an image there, then the text
        writeCapture: async ({ book, target, text, images }) => {
            let part = target.kind === 'part' ? target.part : null;
            let note: Note | undefined;
            for (const image of images) {
                let id = image.kind === 'image' ? image.id : undefined;
                if (image.kind === 'crop') {
                    const into = part ? ({ kind: 'part', part } as const) : target;
                    note = await notes.addImage(book, into, cropOf(image.crop));
                    part ??= ownPart(note.id);
                    id = contentOf([note], part)?.images.at(-1)?.id;
                }
                if (part && id && (image.marks.length > 0 || image.kind === 'image')) {
                    note = await notes.markImage(book, part, id, image.marks, image.drawn);
                }
            }
            if (part && text !== null) note = await notes.setNoteText(book, part, text);
            if (!note) throw failure('unknown');
            for (const image of images) if (image.kind === 'crop') crops.delete(image.crop);
            return note;
        },
        dropCrops: async (dropped) => {
            for (const crop of dropped) crops.delete(crop);
        },
        cropPng: async (crop) =>
            new Blob([crops.get(crop) ?? new Uint8Array()], { type: 'image/png' }),
        cropUrl: () => heroUrl,
        openCaptureSettings: async () => undefined,
    };
}
