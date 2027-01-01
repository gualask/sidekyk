import { type ReactNode, type RefObject, useState } from 'react';
import { useTranslation } from '@/shared/i18n';
import { useCanCapture } from '../../../application/captures';
import type { NoteActions } from '../../../application/note-actions/note-actions';
import { useNotesPort } from '../../../application/notes.port';
import {
    type PendingImages,
    pastedImages,
    releaseImages,
} from '../../../application/pending-images';
import { joinedText, type NoteContent, splitText } from '../../../domain/notes';
import type { NotePart } from '../../../domain/notes.types';
import { CaptureButton } from '../../CaptureButton';
import { NoteImages } from '../../note-images/NoteImages';
import { subtaskTitle } from '../../subtasks/subtask-attributes';
import { useImageDrops } from '../../use-image-drops';
import { BoxBody } from '../BoxBody';
import { LeaveButton } from '../BoxButtons';
import { NoteFields } from '../NoteFields';
import { useFields, useStartFocus } from '../use-fields';
import type { Coming } from './use-coming';
import { useTextSaving } from './use-text-saving';

/**
 * A part of a note there, the note itself or one of its sub-tasks, as its box shows it: title and
 * description, saved as typing pauses and as it goes from the box; its images, joined at once by
 * those pasted or dropped; its status, and a capture into it. Emptied with nothing else in it, it
 * goes (`onEmptied`).
 */
export function PartBody({
    box,
    book,
    part,
    content,
    holdsMore = false,
    coming,
    readOnly,
    focusRow = null,
    actions,
    above,
    subtasks,
    status,
    back,
    onEmptied,
    onLeave,
    onClose,
}: {
    /** The box: files dragged over it are the part's. */
    box: RefObject<HTMLDivElement | null>;
    book: string;
    part: NotePart;
    content: NoteContent;
    /** Something other than its text and its images is in it: emptied, it stays. */
    holdsMore?: boolean;
    /** What is on its way into the note. */
    coming: Coming;
    readOnly: boolean;
    /** The sub-task whose row takes the focus as it shows; else its text does. */
    focusRow?: string | null;
    actions: NoteActions;
    /** As in `BoxBody`. */
    above?: ReactNode;
    subtasks?: ReactNode;
    /** What gives it another status; null where it has none. */
    status: ReactNode;
    /** Whether leaving it goes back to its note (`LeaveButton`). */
    back: boolean;
    onEmptied: () => void;
    onLeave: () => void;
    onClose: () => void;
}) {
    const { t } = useTranslation();
    const port = useNotesPort();
    const canCapture = useCanCapture();
    const fields = useFields();
    useStartFocus(fields, () => (focusRow ? subtaskTitle(box.current, focusRow) : null));
    const [text, setText] = useState(() => splitText(content.text));
    const typed = useTextSaving({
        text: content.text,
        isBare: () => !holdsMore && content.images.length === 0 && !coming.any(),
        onSave: (text) => actions.setText(part, text),
        onEmptied,
    });
    const take = async (pending: readonly PendingImages[]) => {
        for (const images of pending) {
            await actions.addImages(images, { kind: 'part', part });
        }
        releaseImages(pending);
    };
    const bring = (pending: readonly PendingImages[]) => void coming.bring(take(pending));
    useImageDrops(box, (images) => bring([images]));

    return (
        <BoxBody
            above={above}
            subtasks={subtasks}
            images={
                <NoteImages book={book} part={part} images={content.images} actions={actions} />
            }
            foot={
                <>
                    {status}
                    {canCapture ? (
                        <CaptureButton
                            label={t('notes.addCapture')}
                            onCapture={() => {
                                onClose();
                                void port.startCapture({
                                    kind: 'into',
                                    book,
                                    target: { kind: 'part', part },
                                });
                            }}
                        />
                    ) : null}
                    <LeaveButton back={back} onLeave={onLeave} />
                </>
            }
        >
            <NoteFields
                book={book}
                fields={fields}
                text={text}
                readOnly={readOnly}
                onText={(next) => {
                    setText(next);
                    typed(joinedText(next));
                }}
                onEnter={onLeave}
                onFiles={(files) => bring(pastedImages(port, files))}
            />
        </BoxBody>
    );
}
