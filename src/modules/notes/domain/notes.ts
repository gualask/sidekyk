import type { Translator } from '@/shared/i18n';
import { timeAgo } from '@/shared/time/relative-time';
import type { TextRange } from './entities';
import type { Note, NoteImage, NoteList, ProjectNotes } from './notes.types';
import { isOpen } from './status';

/** The list a book opens on; the first if the one remembered is gone. */
export function openListOf(notes: ProjectNotes): NoteList {
    return notes.lists.find((list) => list.id === notes.openList) ?? notes.lists[0];
}

/**
 * Where a note's title and description are in its text: its first line that is not blank, and all
 * from the next such line, without the blanks around them; null when there is none. The backend
 * splits it the same way (`text_parts`, `src-tauri/crates/core/src/notes/domain/text.rs`).
 */
export function textParts(text: string): {
    title: TextRange | null;
    description: TextRange | null;
} {
    const start = text.search(/\S/);
    if (start < 0) return { title: null, description: null };
    const line = text.slice(start).split('\n', 1)[0];
    const title = { start, end: start + line.trimEnd().length };
    const next = text.slice(title.end).search(/\S/);
    if (next < 0) return { title, description: null };
    // from the start of its line: a list's first item keeps its indentation
    const description = {
        start: text.lastIndexOf('\n', title.end + next) + 1,
        end: text.trimEnd().length,
    };
    return { title, description };
}

/** A note's title: what names it on one line (the Move dialog, the capture window). */
export function noteTitle(text: string): string {
    const { title } = textParts(text);
    return title ? text.slice(title.start, title.end) : '';
}

/** What goes between a title and a description written apart: a blank line. */
const PARAGRAPH = '\n\n';

/** A note's text in the two fields that write it, and what goes between them. */
export interface NoteParts {
    title: string;
    description: string;
    between: string;
}

/** The parts of a note not written yet. */
export const NO_PARTS: NoteParts = { title: '', description: '', between: PARAGRAPH };

/** A note's text taken apart for its fields: joined again (`joinedText`), it is as it was. */
export function noteParts(text: string): NoteParts {
    const { title, description } = textParts(text);
    if (!title) return NO_PARTS;
    return {
        title: text.slice(title.start, title.end),
        description: description ? text.slice(description.start, description.end) : '',
        between: description ? text.slice(title.end, description.start) : PARAGRAPH,
    };
}

/** The text of a title and a description, the blanks around them left out; either may be empty. */
export function joinedText({ title, description, between }: NoteParts): string {
    // from the start of its first line: a list's first item keeps its indentation
    const below = description.trimEnd().replace(/^\s*\n/, '');
    return [title.trim(), below].filter((part) => part !== '').join(between);
}

/**
 * The parts once `title` was written in the title's field. Of several lines, pasted there, the first
 * is the title, the rest goes on top of the description.
 */
export function withTitle(parts: NoteParts, title: string): NoteParts {
    if (!title.includes('\n')) return { ...parts, title };
    const pasted = noteParts(title);
    const lines = [pasted.description, parts.description].filter((part) => part !== '');
    return { ...parts, title: pasted.title, description: lines.join('\n') };
}

/** The time a card tells: when its note was last changed, was started, or was done. */
export function noteTime(note: Note, now: number, i18n: Translator): string {
    if (note.status === 'in_progress') return startTime(note.since, now, i18n);
    const at = isOpen(note) ? note.edited : note.since;
    const when = timeAgo(Math.floor(at / 1000), Math.floor(now / 1000), i18n);
    return isOpen(note) ? when : i18n.t('notes.doneWhen', { when });
}

/** Since when work goes on, the hour today and the day before: never for how long, as it passes. */
function startTime(since: number, now: number, { t, formatTag }: Translator): string {
    const start = new Date(since);
    if (start.toDateString() === new Date(now).toDateString()) {
        const time = new Intl.DateTimeFormat(formatTag, { hour: 'numeric', minute: '2-digit' });
        return t('notes.sinceTime', { time: time.format(start) });
    }
    const day = new Intl.DateTimeFormat(formatTag, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
    });
    return t('notes.sinceDay', { day: day.format(start) });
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
 * The position a note takes in `list` right after its note `after`, or on top (null): between its
 * new neighbors, done ones included. Shown at once, before the backend answers with the one it
 * gives (`position_between`, `src-tauri/crates/core/src/notes/domain/book/notes.rs`).
 */
export function positionAfter(
    notes: readonly Note[],
    id: string,
    list: string,
    after: string | null,
): number {
    const others = notes
        .filter((note) => note.list === list && note.id !== id)
        .sort((a, b) => a.position - b.position);
    const at = others.findIndex((note) => note.id === after) + 1;
    const above = others[at - 1]?.position;
    const below = others[at]?.position;
    if (above === undefined) return below === undefined ? 0 : below - 1;
    if (below === undefined) return above + 1;
    return (above + below) / 2;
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
