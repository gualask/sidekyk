import { type Ref, useEffect, useImperativeHandle, useRef } from 'react';
import { useTranslation } from '@/shared/i18n';
import { useSessionState } from '@/shared/ui/session-state';
import { useCanCapture } from '../../application/captures';
import type { AddNote } from '../../application/note-actions/note-actions';
import { useNotesPort } from '../../application/notes.port';
import type { PendingImages } from '../../application/pending-images';
import { INBOX_BOOK } from '../../domain/notes.types';
import { CaptureButton } from '../CaptureButton';
import { NoteField } from '../NoteField';
import { PendingList } from '../note-images/PendingList';
import { useReferenceField } from '../references/use-reference-field';
import { NO_DRAFT, useNoteDraft } from '../use-note-draft';

/** What the field is asked from outside. */
export interface ComposerHandle {
    /** Takes images dropped among the notes. */
    take: (images: readonly PendingImages[]) => void;
}

/**
 * The Inbox's field, on top of its notes: whatever comes to mind, in one text. `↵` adds the note,
 * `⇧↵` breaks the line, a paste into the empty field adds it at once; images as `useNoteDraft`
 * says, addresses as `useReferenceField`. A note half written waits for the session. Where the
 * system captures, an icon at its right starts a capture for a new note here.
 */
export function Composer({
    ref,
    list,
    focus,
    onFocused,
    onAdd,
    hint,
    dropping,
}: {
    ref: Ref<ComposerHandle>;
    /** The Inbox's one list. */
    list: string;
    /** The field takes the focus (as it shows). */
    focus: boolean;
    onFocused: () => void;
    onAdd: AddNote;
    /** A line below the field, or null. */
    hint: string | null;
    /** Files are dragged over the notes, not over a card: they would come here. */
    dropping: boolean;
}) {
    const { t } = useTranslation();
    const port = useNotesPort();
    const canCapture = useCanCapture();
    const field = useRef<HTMLTextAreaElement>(null);
    const draft = useNoteDraft(useSessionState('inbox-draft', NO_DRAFT), onAdd);
    useImperativeHandle(ref, () => ({ take: draft.take }));
    const references = useReferenceField({
        book: INBOX_BOOK,
        field,
        text: draft.field.text,
        onText: draft.field.onText,
    });
    useEffect(() => {
        if (!focus) return;
        field.current?.focus();
        onFocused();
    }, [focus, onFocused]);

    return (
        <div className="relative px-3 pt-2.5 pb-1">
            <NoteField
                {...draft.field}
                {...references.field}
                field={field}
                fitted
                placeholder={t('notes.composer')}
                aria-label={t('inbox.newNote')}
                className={`block max-h-[132px] w-full rounded-lg border bg-ui-surface-subtle py-[7px] pl-2.5 text-[13px]/[1.5] text-ui-text focus:border-ui-accent ${
                    canCapture ? 'pr-9' : 'pr-2.5'
                } ${dropping ? 'border-ui-accent' : 'border-ui-border'}`}
                onKeyDown={(event) => {
                    if (!references.keyDown(event)) draft.field.onKeyDown(event);
                }}
            />
            {references.layer}
            {canCapture ? (
                <CaptureButton
                    label={t('notes.capture')}
                    className="absolute top-[13px] right-4 h-7 w-7"
                    onCapture={() =>
                        void port.startCapture({
                            kind: 'into',
                            book: INBOX_BOOK,
                            target: { kind: 'new', list },
                        })
                    }
                />
            ) : null}
            <PendingList pending={draft.pending} onDrop={draft.drop} />
            {hint ? <p className="px-0.5 pt-1 text-[11.5px] text-ui-text-muted">{hint}</p> : null}
        </div>
    );
}
