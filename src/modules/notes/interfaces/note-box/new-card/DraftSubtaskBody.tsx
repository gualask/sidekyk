import { type RefObject, useEffect, useEffectEvent, useState } from 'react';
import { useTranslation } from '@/shared/i18n';
import { useCanCapture } from '../../../application/captures';
import { useNotesPort } from '../../../application/notes.port';
import { pastedImages } from '../../../application/pending-images';
import { joinedText, splitText } from '../../../domain/notes';
import { SUBTASK_STATUSES } from '../../../domain/subtasks';
import { CaptureButton } from '../../CaptureButton';
import { PendingList } from '../../note-images/PendingList';
import { useImageDrops } from '../../use-image-drops';
import { BoxBody } from '../BoxBody';
import { LeaveButton, NoteAbove } from '../BoxButtons';
import { NoteFields } from '../NoteFields';
import { StatusButton } from '../StatusButton';
import { useFields, useStartFocus } from '../use-fields';
import type { DraftSubtask, useCardDraft } from './use-card-draft';

/**
 * A sub-task of a new card, in the card's box: as one there (`PartBody`), but all of it waits to be
 * added with the card. Left with nothing in it, it goes.
 */
export function DraftSubtaskBody({
    box,
    book,
    draft,
    subtask,
    onNote,
    onLeave,
    onCapture,
}: {
    /** The box: files dragged over it are the sub-task's. */
    box: RefObject<HTMLDivElement | null>;
    /** The book the card is for, whose files the fields suggest. */
    book: string;
    draft: ReturnType<typeof useCardDraft>;
    subtask: DraftSubtask;
    /** Goes to the card. */
    onNote: () => void;
    onLeave: () => void;
    onCapture: () => void;
}) {
    const { t } = useTranslation();
    const port = useNotesPort();
    const canCapture = useCanCapture();
    const fields = useFields();
    useStartFocus(fields);
    const [text, setText] = useState(() => splitText(subtask.text));
    const { patch, remove, imagesOf } = draft.subtasks;
    const images = imagesOf(subtask.id);
    useImageDrops(box, (dropped) => images.take([dropped]));
    const end = useEffectEvent(() => {
        if (subtask.text === '' && subtask.pending.length === 0) remove(subtask);
    });
    useEffect(() => () => end(), []);

    return (
        <BoxBody
            above={<NoteAbove text={joinedText(draft.text)} onOpen={onNote} />}
            images={<PendingList pending={subtask.pending} onDrop={images.drop} />}
            foot={
                <>
                    <StatusButton
                        label="subtasks.status"
                        value={subtask.status}
                        statuses={SUBTASK_STATUSES}
                        onChange={(status) => patch(subtask.id, { status })}
                    />
                    {canCapture ? (
                        <CaptureButton label={t('notes.addCapture')} onCapture={onCapture} />
                    ) : null}
                    <LeaveButton back onLeave={onLeave} />
                </>
            }
        >
            <NoteFields
                book={book}
                fields={fields}
                text={text}
                readOnly={draft.adding}
                onText={(next) => {
                    setText(next);
                    patch(subtask.id, { text: joinedText(next) });
                }}
                onEnter={onLeave}
                onFiles={(files) => images.take(pastedImages(port, files))}
            />
        </BoxBody>
    );
}
