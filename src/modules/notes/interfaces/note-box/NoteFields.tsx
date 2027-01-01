import type { KeyboardEvent } from 'react';
import { useTranslation } from '@/shared/i18n';
import type { NoteLines } from '@/shared/notes/note-lines';
import { hasModifier } from '@/shared/platform/shortcut';
import { type SplitText, withTitle } from '../../domain/notes';
import { NoteField } from '../NoteField';
import { useReferenceField } from '../references/use-reference-field';
import type { Field, Fields } from './use-fields';

/**
 * The two fields that write a note: its title, then its description, which takes the room left and
 * scrolls past it. `↵` in the title is `onEnter`, `⇧↵` goes to the description; there it breaks the
 * line. Several lines pasted in the title go on in the description (`withTitle`). The files and the
 * addresses in both are tinted, a file suggested after `@` (`useReferenceField`).
 */
export function NoteFields({
    book,
    fields,
    text,
    readOnly,
    onText,
    onEnter,
    onFiles,
}: {
    /** The book the note is for, whose files the fields suggest. */
    book: string;
    fields: Fields;
    text: SplitText;
    readOnly: boolean;
    onText: (text: SplitText) => void;
    onEnter: () => void;
    /** Takes files pasted in either field. */
    onFiles: (files: readonly File[]) => void;
}) {
    const { t } = useTranslation();
    const titleKey = (event: KeyboardEvent) => {
        if (event.key !== 'Enter' || hasModifier(event)) return;
        event.preventDefault();
        if (event.shiftKey) fields.description.current?.focus();
        else onEnter();
    };
    const shared = { book, last: fields.last, readOnly, onFiles };
    return (
        <>
            <PartField
                {...shared}
                field={fields.title}
                label={t('notes.title')}
                text={text.title}
                lines="wrap"
                place="shrink-0"
                className="max-h-[90px] text-[15px]/[1.5] font-semibold text-ui-text"
                onText={(title) => onText(withTitle(text, title))}
                onKey={titleKey}
            />
            <PartField
                {...shared}
                field={fields.description}
                label={t('notes.description')}
                text={text.description}
                // it gives up its room before the sub-tasks do (`BoxSubtasks`)
                place="mt-1.5 flex min-h-[42px] flex-auto shrink-9999 flex-col"
                className="min-h-0 flex-auto text-[13.5px]/[1.55] text-ui-text-dim"
                onText={(description) => onText({ ...text, description })}
            />
        </>
    );
}

/** One of the two: as tall as its text, up to its room. */
function PartField({
    book,
    field,
    last,
    label,
    text,
    lines,
    readOnly,
    place,
    className,
    onText,
    onFiles,
    onKey,
}: {
    book: string;
    field: Field;
    last: Field;
    label: string;
    text: string;
    /** How its long lines show; as the setting says when not told. */
    lines?: NoteLines;
    readOnly: boolean;
    /** Its place among what is around it, as classes. */
    place: string;
    className: string;
    onText: (text: string) => void;
    onFiles: (files: readonly File[]) => void;
    /** A key the field's list of files left. */
    onKey?: (event: KeyboardEvent) => void;
}) {
    const change = (value: string) => {
        if (!readOnly) onText(value);
    };
    const references = useReferenceField({ book, field, text, onText: change });
    return (
        <div className={`relative ${place}`}>
            <NoteField
                {...references.field}
                field={field}
                text={text}
                onText={change}
                lines={lines}
                fitted
                readOnly={readOnly}
                placeholder={label}
                aria-label={label}
                className={`block w-full overflow-auto bg-transparent ${className}`}
                onFocus={(event) => {
                    last.current = event.currentTarget;
                }}
                onPaste={(event) => {
                    // a screenshot, a file of the file manager: the backend refuses what is no image
                    const files = [...event.clipboardData.files];
                    if (files.length === 0) return;
                    event.preventDefault();
                    if (!readOnly) onFiles(files);
                }}
                onKeyDown={(event) => {
                    // the list's own: `Esc` closes it, not the box
                    if (references.keyDown(event)) event.stopPropagation();
                    else onKey?.(event);
                }}
            />
            {references.layer}
        </div>
    );
}
