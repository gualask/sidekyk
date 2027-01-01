import { type QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useEffectEvent } from 'react';
import { type Translator, useTranslation } from '@/shared/i18n';
import { sessionValue, useSessionState } from '@/shared/ui/session-state';
import { errorToast, type ToastRequest, useShowToast } from '@/shared/ui/toasts';
import {
    type CaptureDraft,
    type Crop,
    type DraftDestination,
    draftImageId,
    draftImages,
    draftText,
    initialDestination,
    newDraft,
    withCrop,
} from '../domain/capture-draft';
import { contentOf, type NoteContent, sourceImage, withNotes } from '../domain/notes';
import type { CaptureEvent, CaptureImage, Mark, Note, NotePart } from '../domain/notes.types';
import { bookChanges } from './note-actions/book-changes';
import { type NotesPort, useNotesPort } from './notes.port';
import { notesQuery } from './notes.queries';

const canCaptureKey = ['can-capture'] as const;
/** The capture window's draft, while it is open: kept apart from any view, as captures add to it. */
const DRAFT_KEY = 'capture-draft';
const heldDraft = sessionValue<CaptureDraft | null>(DRAFT_KEY, null);
/** The book last chosen for a capture, for the session. */
const lastBook = sessionValue<string | null>('capture-last-book', null);

/** Whether this system captures, read once: false until the backend answers. */
export function useCanCapture(): boolean {
    const port = useNotesPort();
    return (
        useQuery({
            queryKey: canCaptureKey,
            queryFn: () => port.canCapture(),
            staleTime: Number.POSITIVE_INFINITY,
        }).data ?? false
    );
}

/** Changes the draft, if one is held. */
function updateDraft(change: (draft: CaptureDraft) => CaptureDraft) {
    heldDraft.set((held) => (held ? change(held) : held));
}

/** Ends the draft: as it was by then, the crops that joined it a moment before included. */
function endDraft(): CaptureDraft | null {
    const held = heldDraft.read();
    heldDraft.set(null);
    return held;
}

/**
 * The capture window's draft, and what changes or ends it; the crops of one ended are to be let go.
 * A change shows at once, never a moment later: React would put the text back meanwhile in the
 * field it is typed in, the caret at its end and a composition cut.
 */
export function useCaptureDraft() {
    const [draft] = useSessionState<CaptureDraft | null>(DRAFT_KEY, null);
    return { draft, update: updateDraft, end: endDraft };
}

/**
 * Follows the captures, whatever started them (`CaptureInto`): a crop taken joins the draft open, or
 * starts one going where its entry says, else the book last chosen, else `onScreen()` (the project
 * on screen, if any), else the Inbox. The system refusing Sidekyk the screen is told with the way to
 * its settings; a failure plainly.
 */
export function useCaptures(onScreen: () => string | null) {
    const port = useNotesPort();
    const client = useQueryClient();
    const showToast = useShowToast();
    const i18n = useTranslation();
    const told = useEffectEvent(async (event: CaptureEvent) => {
        const { t } = i18n;
        if (event.kind === 'refused') {
            showToast(refusedToast(i18n, port));
            return;
        }
        if (event.kind === 'failed') {
            showToast({ kind: 'error', title: t('notes.captureFailed') });
            return;
        }
        const { crop, width, height, into } = event;
        const taken: Crop = { crop, width, height };
        if (heldDraft.read()) {
            updateDraft((held) => withCrop(held, taken));
            return;
        }
        const destination = initialDestination(into, lastBook.read(), onScreen());
        const { book, target } = destination;
        try {
            // a new note's draft is there at once, for the next crop to join it
            const there =
                target.kind === 'part' ? await contentThere(client, port, book, target.part) : null;
            heldDraft.set(newDraft(destination, there, taken));
        } catch (error) {
            void port.dropCrops([crop]).catch(() => undefined);
            showToast(errorToast(t('notes.captureFailed'), error, i18n));
        }
    });
    useEffect(() => port.onCapture((event) => void told(event)), [port]);
}

/** What is in a part of a note of `book`, read if it is not yet. */
async function contentThere(
    client: QueryClient,
    port: NotesPort,
    book: string,
    part: NotePart,
): Promise<NoteContent> {
    const there = contentOf(await client.fetchQuery(notesQuery(port, book)), part);
    if (!there) throw new Error(`no part of note ${part.note}`);
    return there;
}

/** The system refusing Sidekyk the screen, with the way to its settings. */
function refusedToast({ t }: Translator, port: NotesPort): ToastRequest {
    return {
        kind: 'error',
        title: t('notes.captureRefused'),
        description: t('notes.captureRefusedHint'),
        action: {
            label: t('notes.captureSettings'),
            run: () => void port.openCaptureSettings(),
        },
    };
}

/** The PNG of `marks` drawn over the image `png`, `width` x `height` (the editor's drawing). */
export type DrawMarks = (
    png: Blob,
    marks: Mark[],
    width: number,
    height: number,
) => Promise<Uint8Array<ArrayBuffer>>;

/**
 * Writes a draft's note `where` its destination is by then: the marks drawn over each image marked,
 * then the note in one step among the book's changes (`bookChanges`); a new one's book kept as the
 * last chosen, the crops gone. The note written, or null when it failed (a toast says why, the
 * draft and its crops stay).
 */
export function useWriteCapture(draw: DrawMarks) {
    const port = useNotesPort();
    const client = useQueryClient();
    const showToast = useShowToast();
    const i18n = useTranslation();
    return useCallback(
        async (draft: CaptureDraft, where: DraftDestination): Promise<Note | null> => {
            const { book, target } = where;
            const failed = i18n.t('notes.captureWriteFailed');
            let images: CaptureImage[];
            try {
                images = await drawn(port, draft, draw, book);
            } catch (error) {
                showToast(errorToast(failed, error, i18n));
                return null;
            }
            const changes = bookChanges({ book, port, client, showToast, i18n });
            const note = await changes.send(
                failed,
                () => port.writeCapture({ book, target, text: draftText(draft), images }),
                (written) => changes.update((notes) => withNotes(notes, [written])),
            );
            if (!note) return null;
            if (target.kind === 'new') lastBook.set(book);
            return note;
        },
        [client, port, draw, showToast, i18n],
    );
}

/** Lets a draft's crops go: its ×, `Esc`. */
export function useDropCrops() {
    const port = useNotesPort();
    return useCallback(
        (crops: string[]) => {
            if (crops.length > 0) void port.dropCrops(crops).catch(() => undefined);
        },
        [port],
    );
}

/** The draft's images to write, each marked one with its PNG drawn over the image under it. */
function drawn(
    port: NotesPort,
    draft: CaptureDraft,
    draw: DrawMarks,
    book: string,
): Promise<CaptureImage[]> {
    const held = new Map(draft.images.map((image) => [draftImageId(image), image]));
    return Promise.all(
        draftImages(draft).map(async (image): Promise<CaptureImage> => {
            if (image.marks.length === 0) return image;
            const own = held.get(image.kind === 'crop' ? image.crop : image.id);
            if (!own) throw new Error('an image of the draft went');
            const png =
                own.kind === 'crop'
                    ? await port.cropPng(own.crop)
                    : await port.imagePng(book, sourceImage(own.image));
            const { width, height } = own.kind === 'crop' ? own : own.image;
            return { ...image, drawn: await draw(png, image.marks, width, height) };
        }),
    );
}
