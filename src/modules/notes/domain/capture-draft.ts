import { type MarkHistory, markHistory, sameMarks } from './marks';
import type { NoteContent } from './notes';
import {
    type CaptureImage,
    type CaptureInto,
    type ImageTarget,
    INBOX_BOOK,
    type Mark,
    type NoteImage,
} from './notes.types';

/**
 * The capture window's draft (`docs/features/capture-window.md`): the crops of a note in the
 * making, or the images of a part of a note there with crops added, each with its marks' history;
 * the image selected, the text, where it goes. Nothing is written until `↵`.
 */

/** Where a draft goes: a new note of a book, or a part of one there, fixed. */
export interface DraftDestination {
    book: string;
    target: ImageTarget;
}

/** A crop just taken, as the backend holds it. */
export interface Crop {
    crop: string;
    width: number;
    height: number;
}

/** An image of the draft: a crop of its own, or one there already, with its marks' history. */
export type DraftImage =
    | ({ kind: 'crop'; history: MarkHistory } & Crop)
    | { kind: 'image'; image: NoteImage; history: MarkHistory };

export interface CaptureDraft {
    destination: DraftDestination;
    images: DraftImage[];
    /** The index of the image shown. */
    selected: number;
    text: string;
    /** The text it started with: that of the part it goes to, else empty. */
    startText: string;
}

const NO_MARKS: Mark[] = [];

/**
 * Where a capture starts going: where its entry says (a new note of a book, a part of one there);
 * else the book last chosen for a capture this session; before any, the project on screen; with
 * none, the Inbox.
 */
export function initialDestination(
    into: CaptureInto,
    last: string | null,
    onScreen: string | null,
): DraftDestination {
    if (into.kind === 'into') return { book: into.book, target: into.target };
    return { book: last ?? onScreen ?? INBOX_BOOK, target: { kind: 'new', status: 'todo' } };
}

/**
 * A draft starting with `crop`, going to `destination`: with the images and the text of the part it
 * names (`there`), null for a new note.
 */
export function newDraft(
    destination: DraftDestination,
    there: NoteContent | null,
    crop: Crop,
): CaptureDraft {
    const own: DraftImage[] = (there?.images ?? []).map((image) => ({
        kind: 'image',
        image,
        history: markHistory(image.marked?.marks ?? NO_MARKS),
    }));
    const text = there?.text ?? '';
    return withCrop({ destination, images: own, selected: 0, text, startText: text }, crop);
}

/** What names an image of the draft: its crop, or the id of one there already. */
export function draftImageId(image: DraftImage): string {
    return image.kind === 'crop' ? image.crop : image.image.id;
}

/** The draft with `crop` after its images, selected. */
export function withCrop(draft: CaptureDraft, crop: Crop): CaptureDraft {
    const image: DraftImage = { kind: 'crop', ...crop, history: markHistory(NO_MARKS) };
    const images = [...draft.images, image];
    return { ...draft, images, selected: images.length - 1 };
}

/**
 * The draft without its crop at `index`, the selection kept on the image it was on (the one
 * before, when it was this one). The images there already, and a new note's last crop, stay.
 */
export function withoutCrop(draft: CaptureDraft, index: number): CaptureDraft {
    if (!canRemove(draft, index)) return draft;
    const images = draft.images.filter((_, at) => at !== index);
    const selected =
        draft.selected > index || (draft.selected === index && index === images.length)
            ? draft.selected - 1
            : draft.selected;
    return { ...draft, images, selected: Math.max(0, selected) };
}

/** Whether the image at `index` can be taken out: a crop, unless a new note's only one. */
export function canRemove(draft: CaptureDraft, index: number): boolean {
    const crops = draft.images.filter((image) => image.kind === 'crop').length;
    const alone = draft.destination.target.kind === 'new' && crops === 1;
    return draft.images[index]?.kind === 'crop' && !alone;
}

/** The draft with `step` images further on (`-1` before), round. */
export function steppedTo(draft: CaptureDraft, step: number): CaptureDraft {
    const count = draft.images.length;
    return { ...draft, selected: (draft.selected + step + count) % count };
}

/** The draft with the image at `index`'s marks changed. */
export function withHistory(
    draft: CaptureDraft,
    index: number,
    change: (history: MarkHistory) => MarkHistory,
): CaptureDraft {
    const images = draft.images.map((image, at) =>
        at === index ? { ...image, history: change(image.history) } : image,
    );
    return { ...draft, images };
}

/** The crops the draft holds; none without a draft. */
export function draftCrops(draft: CaptureDraft | null): string[] {
    return (draft?.images ?? []).flatMap((image) => (image.kind === 'crop' ? [image.crop] : []));
}

/** Whether an image there already has marks other than those it came with. */
function remarked(image: Extract<DraftImage, { kind: 'image' }>): boolean {
    return !sameMarks(image.history.present, image.image.marked?.marks ?? NO_MARKS);
}

/** Whether discarding the draft loses something: marks placed, or text changed. */
export function draftChanged(draft: CaptureDraft): boolean {
    const marked = draft.images.some((image) =>
        image.kind === 'crop' ? image.history.present.length > 0 : remarked(image),
    );
    return marked || draft.text !== draft.startText;
}

/**
 * The images the draft writes, in order, without their PNGs: every crop, and those there already
 * whose marks changed.
 */
export function draftImages(draft: CaptureDraft): CaptureImage[] {
    return draft.images.flatMap((image): CaptureImage[] => {
        const marks = image.history.present;
        if (image.kind === 'crop') return [{ kind: 'crop', crop: image.crop, marks, drawn: null }];
        return remarked(image) ? [{ kind: 'image', id: image.image.id, marks, drawn: null }] : [];
    });
}

/** The text the draft writes: a new note's, or that of a part there when it changed (else none). */
export function draftText(draft: CaptureDraft): string | null {
    if (draft.destination.target.kind === 'new') return draft.text;
    return draft.text === draft.startText ? null : draft.text;
}

/** Where focus is in the capture window. */
export type CaptureFocus = 'image' | 'text';

/** What `↵` does: the selected mark's text written, the note written (and copied), a new line. */
export type EnterAction = 'markText' | 'write' | 'writeAndCopy' | 'newLine';

/**
 * What `↵` does where the focus is: `⌘↵` writes and copies anywhere; on the image, with a mark
 * selected it writes its text, else the note; in the text, `⇧↵` a new line, else the note.
 */
export function enterAction(
    focus: CaptureFocus,
    { selected, shift, mod }: { selected: boolean; shift: boolean; mod: boolean },
): EnterAction {
    if (mod) return 'writeAndCopy';
    if (focus === 'image') return selected ? 'markText' : 'write';
    return shift ? 'newLine' : 'write';
}
