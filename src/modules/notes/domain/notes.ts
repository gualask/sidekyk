import type { Translator } from '@/shared/i18n';
import { timeAgo } from '@/shared/time/relative-time';
import type { Note, NoteImage, NoteList, ProjectNotes } from './notes.types';

/** A card shows this many lines until it is opened. */
const SHOWN_LINES = 4;

/** The open notes of a list, from the top. */
export function openNotes(notes: readonly Note[], list: string): Note[] {
    return notes
        .filter((note) => note.list === list && note.done === null)
        .sort((a, b) => a.position - b.position);
}

/** The done notes of a list, the last done first. */
export function doneNotes(notes: readonly Note[], list: string): Note[] {
    return notes
        .filter((note) => note.list === list && note.done !== null)
        .sort((a, b) => (b.done ?? 0) - (a.done ?? 0));
}

/** The list a book opens on; the first if the one remembered is gone. */
export function openListOf(notes: ProjectNotes): NoteList {
    return notes.lists.find((list) => list.id === notes.openList) ?? notes.lists[0];
}

/** How many notes of each list are open, by list. */
export function openCounts(notes: readonly Note[]): Map<string, number> {
    const counts = new Map<string, number>();
    for (const note of notes) {
        if (note.done === null) counts.set(note.list, (counts.get(note.list) ?? 0) + 1);
    }
    return counts;
}

/** The lines of a note, trailing blank ones left out. */
export function lineCount(text: string): number {
    return text.trimEnd().split('\n').length;
}

/** A note's first line that is not blank: what names it in a row (reorder, the palette). */
export function noteTitle(text: string): string {
    return (
        text
            .split('\n')
            .map((line) => line.trim())
            .find((line) => line !== '') ?? ''
    );
}

/** What a card says under its text: when it was written or done, and its length once cut. */
export function noteMeta(note: Note, now: number, i18n: Translator): string {
    const { t } = i18n;
    const at = note.done ?? note.edited;
    const when = timeAgo(Math.floor(at / 1000), Math.floor(now / 1000), i18n);
    const lines = lineCount(note.text);
    return [
        note.done === null ? when : t('notes.doneWhen', { when }),
        lines > SHOWN_LINES ? t('notes.lines', { count: lines }) : '',
    ]
        .filter(Boolean)
        .join(', ');
}

/** The notes with those changed in place; one no longer there stays gone. */
export function withUpdated(project: ProjectNotes, changed: readonly Note[]): ProjectNotes {
    const byId = new Map(changed.map((note) => [note.id, note]));
    return { ...project, notes: project.notes.map((note) => byId.get(note.id) ?? note) };
}

/** The notes with those given in place, or added when not there: a note written or put back. */
export function withNotes(project: ProjectNotes, notes: readonly Note[]): ProjectNotes {
    const ids = new Set(notes.map((note) => note.id));
    return { ...project, notes: [...project.notes.filter((note) => !ids.has(note.id)), ...notes] };
}

/**
 * The note `was` with `image`, taken out of it since, back in its place: as the note is now among
 * `notes`, or as it was when it is gone.
 */
export function withImageBack(notes: ProjectNotes | undefined, was: Note, image: NoteImage): Note {
    const now = notes?.notes.find((note) => note.id === was.id);
    if (!now) return was;
    const place = was.images.findIndex((i) => i.id === image.id);
    return { ...now, images: [...now.images.slice(0, place), image, ...now.images.slice(place)] };
}

/** The notes without one. */
export function withoutNote(project: ProjectNotes, id: string): ProjectNotes {
    return { ...project, notes: project.notes.filter((note) => note.id !== id) };
}

/**
 * The position a note takes at `index` among the open notes of a list, as the backend gives it:
 * between its new neighbors. Shown at once, before the backend answers.
 */
export function positionAt(open: readonly Note[], id: string, index: number): number {
    const others = open.filter((note) => note.id !== id);
    const at = Math.max(0, Math.min(index, others.length));
    const before = others[at - 1]?.position;
    const after = others[at]?.position;
    if (before === undefined) return after === undefined ? 0 : after - 1;
    if (after === undefined) return before + 1;
    return (before + after) / 2;
}

/**
 * The file of a note's image, or of its thumbnail, as the backend names it
 * (`src-tauri/crates/core/src/notes/domain/images.rs`).
 */
export function imageFile(image: NoteImage, thumb: boolean): string {
    if (thumb) return `${image.id}.thumb.png`;
    return `${image.id}.${image.kind === 'jpeg' ? 'jpg' : image.kind}`;
}

/** The image as given: itself, or the one under its marks, as large. */
export function sourceImage(image: NoteImage): NoteImage {
    return image.marked ? { ...image, ...image.marked.source, marked: null } : image;
}

/** How tall a card's thumbnails are, in CSS pixels; their width follows, within bounds. */
const THUMB_HEIGHT = 72;
const THUMB_WIDTH = { min: 40, max: 200 };

/**
 * The box a card gives an image's thumbnail: known before it loads, so the card's height never
 * moves. A very wide or tall image is cropped to its middle.
 */
export function thumbBox(image: NoteImage): { width: number; height: number } {
    const width = Math.round((THUMB_HEIGHT * image.width) / Math.max(1, image.height));
    return {
        width: Math.min(THUMB_WIDTH.max, Math.max(THUMB_WIDTH.min, width)),
        height: THUMB_HEIGHT,
    };
}
