import { useRef } from 'react';
import { useTranslation } from '@/shared/i18n';
import type { NoteActions } from '../../../application/note-actions/note-actions';
import { useNotesSettings } from '../../../application/notes-settings';
import { useNoteEdit } from '../../../application/use-note-edit';
import { ownPart } from '../../../domain/notes';
import type { Note } from '../../../domain/notes.types';
import { hasStatuses, STATUSES, statusNow } from '../../../domain/status';
import { SUBTASK_STATUSES } from '../../../domain/subtasks';
import { NoteSubtasks } from '../../subtasks/NoteSubtasks';
import { NoteAbove } from '../BoxButtons';
import { BoxDialog } from '../BoxDialog';
import { BoxSubtasks } from '../BoxSubtasks';
import { StatusButton } from '../StatusButton';
import { useShownPart } from '../use-shown-part';
import { PartBody } from './PartBody';
import { useComing } from './use-coming';

/**
 * A card open in its box, or one of its sub-tasks in the same box, under the card's title
 * (`PartBody`). The card is closed to agents from its opening to the last save, whichever part
 * shows (`useNoteEdit`). Emptied with nothing else in it, a part goes, with Undo.
 */
export function NoteBox({
    book,
    note,
    opensOn,
    actions,
    finalFocus,
    onClose,
}: {
    book: string;
    note: Note;
    /** The sub-task it opens on; null for the card. */
    opensOn: string | null;
    actions: NoteActions;
    /** Gives what takes the focus as it closes. */
    finalFocus: () => HTMLElement | null;
    onClose: () => void;
}) {
    const { t } = useTranslation();
    const settings = useNotesSettings();
    const box = useRef<HTMLDivElement>(null);
    const subtaskField = useRef<HTMLTextAreaElement>(null);
    // its end waits for the last text saved, which the part sends as it goes
    const registration = useNoteEdit(book, note.id, settings.mcpEnabled);
    const coming = useComing();
    const { subtask, back, left, open, toNote, leave } = useShownPart(
        note.subtasks,
        opensOn,
        onClose,
    );
    const shared = {
        box,
        book,
        coming,
        readOnly: registration !== 'ready',
        actions,
        back,
        onLeave: leave,
        onClose,
    };

    return (
        <BoxDialog
            ref={box}
            label={t(subtask ? 'subtasks.subtask' : 'common.note')}
            finalFocus={finalFocus}
            onDone={leave}
            onLeave={leave}
            onClose={onClose}
        >
            {registration === 'failed' ? (
                <p role="alert" className="px-4 pt-3.5 -mb-2 text-xs text-ui-danger">
                    {t('agents.editorError')}
                </p>
            ) : null}
            {subtask ? (
                <PartBody
                    {...shared}
                    key={subtask.id}
                    part={{ note: note.id, subtask: subtask.id }}
                    content={subtask}
                    above={<NoteAbove text={note.text} onOpen={toNote} />}
                    status={
                        <StatusButton
                            label="subtasks.status"
                            value={subtask.status}
                            statuses={SUBTASK_STATUSES}
                            onChange={(status) => actions.setSubtaskStatus(note, subtask, status)}
                        />
                    }
                    onEmptied={() => void actions.removeSubtask(note, subtask)}
                />
            ) : (
                <PartBody
                    {...shared}
                    key={note.id}
                    part={ownPart(note.id)}
                    content={note}
                    holdsMore={note.subtasks.length > 0}
                    focusRow={left}
                    subtasks={
                        <BoxSubtasks subtasks={note.subtasks}>
                            <NoteSubtasks
                                note={note}
                                actions={actions}
                                field={subtaskField}
                                onAdd={(text) => coming.bring(actions.addSubtask(note, text))}
                                onOpen={open}
                            />
                        </BoxSubtasks>
                    }
                    status={
                        hasStatuses(book) ? (
                            <StatusButton
                                label="notes.column"
                                value={statusNow(note).status}
                                statuses={STATUSES}
                                onChange={(status) => void actions.setStatus(note, status)}
                            />
                        ) : null
                    }
                    onEmptied={() => void actions.remove(note)}
                />
            )}
        </BoxDialog>
    );
}
