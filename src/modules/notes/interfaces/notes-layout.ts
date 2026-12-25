import { type RefObject, useLayoutEffect, useRef } from 'react';
import type { NoteLines } from '@/shared/notes/note-lines';

/** A note's text field wrapping its long lines or not. */
export function wrapLines(field: HTMLTextAreaElement | null, lines: NoteLines) {
    if (field) field.wrap = lines === 'wrap' ? 'soft' : 'off';
}

/**
 * Keeps a note's text field as tall as the `text` it holds, however it came there (typed, kept
 * from before, picked, gone into its note), up to its CSS max height; its long lines wrapped or
 * not.
 */
export function useFittedField(
    field: RefObject<HTMLTextAreaElement | null>,
    text: string,
    lines: NoteLines,
) {
    const fitted = useRef<{ text: string; lines: NoteLines } | null>(null);
    useLayoutEffect(() => {
        const element = field.current;
        if (!element || (fitted.current?.text === text && fitted.current.lines === lines)) return;
        fitted.current = { text, lines };
        wrapLines(element, lines);
        element.style.height = 'auto';
        element.style.height = `${element.scrollHeight}px`;
    });
}

/** How a note's text field lays out long lines: wrapped, or on one line with a sideways scroll. */
export function linesClass(lines: NoteLines): string {
    return lines === 'wrap'
        ? 'break-words whitespace-pre-wrap'
        : 'overflow-x-auto [overflow-wrap:normal] whitespace-pre';
}
