import { type ComponentProps, type RefObject, useLayoutEffect, useRef } from 'react';
import type { NoteLines } from '@/shared/notes/note-lines';
import { useNotesSettings } from '../application/notes-settings';

type Field = RefObject<HTMLTextAreaElement | null>;

/** How the field lays out long lines: wrapped, or each on its own with a sideways scroll. */
const LINES: Record<NoteLines, { wrap: 'soft' | 'off'; className: string }> = {
    wrap: { wrap: 'soft', className: 'break-words whitespace-pre-wrap' },
    scroll: {
        wrap: 'off',
        className: 'overflow-x-auto [overflow-wrap:normal] whitespace-pre',
    },
};

/**
 * The text field a note is written in, wherever it is: what every one of them does, its look and
 * its other keys being its caller's. Long lines wrap or not as the setting says, unless `lines`
 * does; `⌥Z` switches the setting from any of them, as in VS Code. `fitted`, it is as tall as its
 * text, up to its CSS max height.
 */
export function NoteField({
    field,
    text,
    onText,
    lines,
    fitted = false,
    className,
    onKeyDown,
    ...textarea
}: {
    field: Field;
    text: string;
    onText: (text: string) => void;
    lines?: NoteLines;
    fitted?: boolean;
} & Omit<ComponentProps<'textarea'>, 'ref' | 'value' | 'onChange'>) {
    const settings = useNotesSettings();
    const shown = lines ?? settings.lines;
    useFitted(field, fitted, text, shown);
    return (
        <textarea
            rows={1}
            {...textarea}
            ref={field}
            value={text}
            wrap={LINES[shown].wrap}
            spellCheck={false}
            className={`resize-none outline-none placeholder:text-ui-text-muted ${LINES[shown].className} ${className}`}
            onChange={(event) => onText(event.target.value)}
            onKeyDown={(event) => {
                // by the key's place: `⌥Z` types a character on macOS
                if (event.altKey && !event.metaKey && !event.ctrlKey && event.code === 'KeyZ') {
                    event.preventDefault();
                    settings.setLines(settings.lines === 'wrap' ? 'scroll' : 'wrap');
                } else onKeyDown?.(event);
            }}
        />
    );
}

/**
 * Keeps a `fitted` field as tall as its text, however it came there: typed, kept from before,
 * picked, gone into its note.
 */
function useFitted(field: Field, fitted: boolean, text: string, lines: NoteLines) {
    const last = useRef<{ text: string; lines: NoteLines } | null>(null);
    useLayoutEffect(() => {
        const element = field.current;
        if (!fitted || !element) return;
        if (last.current?.text === text && last.current.lines === lines) return;
        last.current = { text, lines };
        element.style.height = 'auto';
        element.style.height = `${element.scrollHeight}px`;
    });
}
