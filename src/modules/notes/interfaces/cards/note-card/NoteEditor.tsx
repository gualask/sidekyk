import { type RefObject, useEffect, useRef, useState } from 'react';
import { useTranslation } from '@/shared/i18n';
import { hasShortcutModifier } from '@/shared/platform/shortcut';
import type { NoteActions } from '../../../application/note-actions/note-actions';
import { onNoteFieldKey, useNotesSettings } from '../../../application/notes-settings';
import { useNoteEdit } from '../../../application/use-note-edit';
import type { Note } from '../../../domain/notes.types';
import { linesClass, useFittedField } from '../../notes-layout';
import { useReferenceField } from '../../references/use-reference-field';
import { useTextSaving } from './use-text-saving';

/**
 * A note's text being edited: saved as typing pauses and on close, which an empty text deletes;
 * its files and addresses tinted, a file suggested after `@` (`useReferenceField`).
 */
export function NoteEditor({
    book,
    note,
    actions,
    onClose,
}: {
    book: string;
    note: Note;
    actions: NoteActions;
    onClose: () => void;
}) {
    const [text, setText] = useState(note.text);
    const settings = useNotesSettings();
    const { t } = useTranslation();
    const field = useRef<HTMLTextAreaElement>(null);
    // long lines wrap or not as the setting says (`⌥Z` switches it)
    useFittedField(field, text, settings.lines);
    const saving = useTextSaving(actions, note);
    const registration = useNoteEdit(book, note.id, settings.mcpEnabled);
    const change = (value: string) => {
        if (registration !== 'ready') return;
        setText(value);
        saving.typed(value);
    };
    const references = useReferenceField({ book, field, text, onText: change });
    useFocusAtEnd(field);

    return (
        <>
            {registration === 'failed' ? (
                <p role="alert" className="text-xs text-ui-danger">
                    {t('agents.editorError')}
                </p>
            ) : null}
            <textarea
                readOnly={registration !== 'ready'}
                ref={field}
                value={text}
                spellCheck={false}
                aria-label={t('notes.text')}
                className={`block max-h-[60vh] w-full min-w-0 resize-none overflow-auto bg-transparent text-[13px]/[1.5] text-ui-text outline-none ${linesClass(settings.lines)}`}
                {...references.field}
                onChange={(event) => change(event.target.value)}
                // `Esc` blurs a field (the workspace's keys), a click outside too
                // the window losing the focus (⌘Tab to the agent's terminal) leaves the card open:
                // the focus comes back to it
                onBlur={() => {
                    references.field.onBlur();
                    if (!document.hasFocus()) return;
                    saving.close();
                    onClose();
                }}
                onKeyDown={(event) => {
                    if (registration !== 'ready') return;
                    if (references.keyDown(event)) return;
                    if (onNoteFieldKey(event, settings)) return;
                    if (event.key === 'Enter' && hasShortcutModifier(event)) {
                        event.preventDefault();
                        event.currentTarget.blur();
                    }
                }}
            />
            {references.layer}
        </>
    );
}

/** Gives the focus to a field as it shows, the caret after its text. */
function useFocusAtEnd(field: RefObject<HTMLTextAreaElement | null>) {
    useEffect(() => {
        const element = field.current;
        if (!element) return;
        element.focus();
        element.setSelectionRange(element.value.length, element.value.length);
    }, [field]);
}
