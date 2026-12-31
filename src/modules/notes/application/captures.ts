import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useEffectEvent } from 'react';
import { type Translator, useTranslation } from '@/shared/i18n';
import { sessionValue, useSessionState } from '@/shared/ui/session-state';
import { errorToast, type ToastRequest, useShowToast } from '@/shared/ui/toasts';
import {
    type CaptureDraft,
    type CapturePlace,
    type Crop,
    draftImageId,
    draftImages,
    draftText,
    initialDestination,
    newDraft,
    withCrop,
} from '../domain/capture-draft';
import { sourceImage, withNotes } from '../domain/notes';
import type {
    CaptureEvent,
    CaptureImage,
    ImageTarget,
    ListTarget,
    Mark,
    Note,
    ProjectNotes,
} from '../domain/notes.types';
import { type BookChanges, bookChanges } from './note-actions/book-changes';
import { listFor } from './note-actions/list-actions';
import { type NotesPort, useNotesPort } from './notes.port';
import { notesQuery } from './notes.queries';

const canCaptureKey = ['can-capture'] as const;
/** The capture window's draft, while it is open: kept apart from any view, as captures add to it. */
const DRAFT_KEY = 'capture-draft';
const heldDraft = sessionValue<CaptureDraft | null>(DRAFT_KEY, null);
/** The place last chosen for a capture, for the session. */
const lastPlace = sessionValue<CapturePlace | null>('capture-last-place', null);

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
 * Follows the captures (the global shortcut, the tray, Notes, a note's "Add capture", the capture
 * window's +): a crop taken joins the draft open, or starts one going where its entry says, else
 * the place last chosen, else `onScreen()` (the project on screen, if any), else the Inbox. The
 * system refusing Sidekyk the screen is told with the way to its settings; a failure plainly.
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
        const destination = initialDestination(into, lastPlace.read(), onScreen());
        try {
            let note: Note | null = null;
            if (destination.kind === 'note') {
                const notes = await client.fetchQuery(notesQuery(port, destination.book));
                note = findNote(notes, destination.note);
            }
            heldDraft.set(newDraft(destination, note, taken));
        } catch (error) {
            void port.dropCrops([crop]).catch(() => undefined);
            showToast(errorToast(t('notes.captureFailed'), error, i18n));
        }
    });
    useEffect(() => port.onCapture((event) => void told(event)), [port]);
}

function findNote(notes: ProjectNotes, id: string): Note {
    const note = notes.notes.find((note) => note.id === id);
    if (!note) throw new Error(`no note ${id}`);
    return note;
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

/** Where a draft's note goes: a new one on top of a list of a book, or a note there. */
export type CaptureWhere =
    { kind: 'new'; book: string; list: ListTarget } | { kind: 'note'; book: string; note: string };

/**
 * Writes a draft's note: the marks drawn over each image marked, its list found or made
 * (`listFor`), then the note in one step among the book's changes (`bookChanges`); the place kept as
 * the last one chosen (not a note's), the crops gone. The note written, or null when it failed (a
 * toast says why, the draft and its crops stay).
 */
export function useWriteCapture(draw: DrawMarks) {
    const port = useNotesPort();
    const client = useQueryClient();
    const showToast = useShowToast();
    const i18n = useTranslation();
    return useCallback(
        async (draft: CaptureDraft, where: CaptureWhere): Promise<Note | null> => {
            const { book } = where;
            const failed = i18n.t('notes.captureWriteFailed');
            let images: CaptureImage[];
            try {
                images = await drawn(port, draft, draw, book);
            } catch (error) {
                showToast(errorToast(failed, error, i18n));
                return null;
            }
            const changes = bookChanges({ book, port, client, showToast, i18n });
            const target = await imageTarget(changes, where);
            if (!target) return null;
            const note = await changes.send(
                failed,
                () => port.writeCapture({ book, target, text: draftText(draft), images }),
                (written) => changes.update((notes) => withNotes(notes, [written])),
            );
            if (!note) return null;
            if (where.kind === 'new') lastPlace.set({ book, list: note.list });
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

/** The note the images go to: a note there, or a new one on a list; null without its list. */
async function imageTarget(changes: BookChanges, where: CaptureWhere): Promise<ImageTarget | null> {
    if (where.kind === 'note') return { kind: 'note', id: where.note };
    const list = await listFor(changes, where.list);
    return list === undefined ? null : { kind: 'new', list };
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
