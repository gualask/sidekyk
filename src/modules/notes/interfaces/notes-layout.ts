import type { NoteLines } from '@/shared/notes/note-lines';

/** Grows a text field with what it holds, up to its CSS max height. */
export function autosize(field: HTMLTextAreaElement | null) {
    if (!field) return;
    field.style.height = 'auto';
    field.style.height = `${field.scrollHeight}px`;
}

/** A note's text field wrapping its long lines or not. */
export function wrapLines(field: HTMLTextAreaElement | null, lines: NoteLines) {
    if (field) field.wrap = lines === 'wrap' ? 'soft' : 'off';
}

/** A note's text field wrapping its long lines or not, its height fitted to what it holds then. */
export function fitLines(field: HTMLTextAreaElement | null, lines: NoteLines) {
    wrapLines(field, lines);
    autosize(field);
}

/** How a note's text field lays out long lines: wrapped, or on one line with a sideways scroll. */
export function linesClass(lines: NoteLines): string {
    return lines === 'wrap'
        ? 'break-words whitespace-pre-wrap'
        : 'overflow-x-auto [overflow-wrap:normal] whitespace-pre';
}
