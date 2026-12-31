import { useRef, useState } from 'react';
import { useTranslation } from '@/shared/i18n';
import { keysLabel } from '@/shared/platform/keys';
import { useCanCapture } from '../../application/captures';
import type { NoteActions } from '../../application/note-actions/note-actions';
import { useNotesPort } from '../../application/notes.port';
import { useNotesSettings } from '../../application/notes-settings';
import { type PendingImages, pastedImages, releaseImages } from '../../application/pending-images';
import { useNoteEdit } from '../../application/use-note-edit';
import { joinedText, noteParts } from '../../domain/notes';
import type { Note } from '../../domain/notes.types';
import { hasStatuses, STATUSES } from '../../domain/status';
import { CaptureButton } from '../CaptureButton';
import { NoteImages } from '../note-images/NoteImages';
import { useImageDrops } from '../use-image-drops';
import { BoxDialog } from './BoxDialog';
import { NoteFields } from './NoteFields';
import { StatusButton } from './StatusButton';
import { useFields } from './use-fields';
import { useTextSaving } from './use-text-saving';

/**
 * A card open in its box: title and description, saved as typing pauses and on closing, closed to
 * agents meanwhile (`useNoteEdit`); its images, joined at once by those pasted or dropped; its
 * column, and a capture into it. Emptied without images it goes, with Undo.
 */
export function NoteBox({
    book,
    note,
    actions,
    finalFocus,
    onClose,
}: {
    book: string;
    note: Note;
    actions: NoteActions;
    /** Gives what takes the focus as it closes. */
    finalFocus: () => HTMLElement | null;
    onClose: () => void;
}) {
    const { t } = useTranslation();
    const port = useNotesPort();
    const settings = useNotesSettings();
    const canCapture = useCanCapture();
    const box = useRef<HTMLDivElement>(null);
    const fields = useFields();
    const [parts, setParts] = useState(() => noteParts(note.text));
    // before the registration, whose end waits for the last text saved
    const typed = useTextSaving(actions, note);
    const registration = useNoteEdit(book, note.id, settings.mcpEnabled);

    const take = async (pending: readonly PendingImages[]) => {
        for (const images of pending) {
            await actions.addImages(images, { kind: 'note', id: note.id });
        }
        releaseImages(pending);
    };
    useImageDrops(box, (images) => void take([images]));

    return (
        <BoxDialog
            ref={box}
            label={t('notes.note')}
            initialFocus={fields.start}
            finalFocus={finalFocus}
            onDone={onClose}
            onClose={onClose}
            images={<NoteImages book={book} note={note} actions={actions} />}
            foot={
                <>
                    {hasStatuses(book) ? (
                        <StatusButton
                            value={note.status}
                            statuses={STATUSES}
                            onChange={(status) => void actions.setStatus(note, status)}
                        />
                    ) : null}
                    {canCapture ? (
                        <CaptureButton
                            label={t('notes.addCapture')}
                            onCapture={() => {
                                onClose();
                                void port.startCapture({
                                    kind: 'into',
                                    book,
                                    target: { kind: 'note', id: note.id },
                                });
                            }}
                        />
                    ) : null}
                    <button
                        type="button"
                        className="btn-ghost-sm ml-auto min-h-[34px] text-[13px]"
                        onClick={onClose}
                    >
                        {t('common.close')}
                        <span className="opacity-72">{keysLabel('Escape')}</span>
                    </button>
                </>
            }
        >
            {registration === 'failed' ? (
                <p role="alert" className="pb-1.5 text-xs text-ui-danger">
                    {t('agents.editorError')}
                </p>
            ) : null}
            <NoteFields
                book={book}
                fields={fields}
                parts={parts}
                readOnly={registration !== 'ready'}
                onParts={(next) => {
                    setParts(next);
                    typed(joinedText(next));
                }}
                onEnter={onClose}
                onFiles={(files) => void take(pastedImages(port, files))}
            />
        </BoxDialog>
    );
}
