import { type ComponentProps, type RefObject, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useTranslation } from '@/shared/i18n';
import type { PanelTarget } from '@/shared/panels/panel';
import { keysLabel } from '@/shared/platform/keys';
import { useCanCapture } from '../../../application/captures';
import { useNoteActions } from '../../../application/note-actions/note-actions';
import { useNotesPort } from '../../../application/notes.port';
import { pastedImages } from '../../../application/pending-images';
import type { MoveSubject } from '../../../domain/destination';
import { ownPart } from '../../../domain/notes';
import type { ImageTarget, NoteStatus } from '../../../domain/notes.types';
import { hasStatuses, START_STATUSES } from '../../../domain/status';
import { notesTarget } from '../../../domain/targets';
import { CaptureButton } from '../../CaptureButton';
import { CompactDestination } from '../../destination-field/CompactDestination';
import { useChoice } from '../../destination-field/use-choice';
import { useDestination } from '../../destination-field/use-destination';
import { PendingList } from '../../note-images/PendingList';
import { SubtaskField } from '../../subtasks/SubtaskField';
import type { RowActions } from '../../subtasks/SubtaskRow';
import { SubtaskRows } from '../../subtasks/SubtaskRows';
import { subtaskTitle } from '../../subtasks/subtask-attributes';
import { useImageDrops } from '../../use-image-drops';
import { BoxBody } from '../BoxBody';
import { BoxDialog } from '../BoxDialog';
import { BoxSubtasks } from '../BoxSubtasks';
import { NoteFields } from '../NoteFields';
import { StatusButton } from '../StatusButton';
import { type Fields, useFields, useStartFocus } from '../use-fields';
import { useShownPart } from '../use-shown-part';
import { DraftSubtaskBody } from './DraftSubtaskBody';
import { type DraftSubtask, useCardDraft } from './use-card-draft';

/**
 * The box that writes a new card: title, description, sub-tasks and images, then where it goes, its
 * column and a capture; a sub-task opens in it as in the card's own box (`NoteBox`). It goes to
 * `book`, in To do, unless told otherwise, each time it opens; what was written stays when it
 * closes without adding (`useCardDraft`). Added to the notes on screen, the card comes into view
 * there; elsewhere a toast says where, with Undo.
 */
export function NewNoteBox({
    book,
    shown,
    onShow,
    onClose,
}: {
    /** A project's id, or the Inbox. */
    book: string;
    /** The book whose notes are on screen under the box; null for none. */
    shown: string | null;
    /** Asks the notes on screen for one just added there. */
    onShow: (target: PanelTarget) => void;
    onClose: () => void;
}) {
    const { t } = useTranslation();
    const box = useRef<HTMLDivElement>(null);
    const where = useRef<HTMLInputElement>(null);
    const fields = useFields();
    const card = useNewCard({
        book,
        shown,
        onShow,
        onClose,
        onMissing: (what) => {
            // from a sub-task too: what is missing is the card's
            flushSync(toNote);
            (what === 'place' ? where : fields.title).current?.focus();
        },
    });
    const { subtasks } = card.draft;
    const { subtask, left, open, toNote, leave } = useShownPart(subtasks.all, null, onClose);
    const add = () => void card.add();

    return (
        <BoxDialog
            ref={box}
            label={t(subtask ? 'subtasks.subtask' : 'common.newTodo')}
            onDone={subtask ? leave : add}
            onLeave={leave}
            onClose={onClose}
        >
            {subtask ? (
                <DraftSubtaskBody
                    key={subtask.id}
                    box={box}
                    book={card.into}
                    draft={card.draft}
                    subtask={subtask}
                    onNote={toNote}
                    onLeave={leave}
                    onCapture={() => void card.capture(subtasks.all.indexOf(subtask))}
                />
            ) : (
                <NewCardBody
                    box={box}
                    where={where}
                    fields={fields}
                    card={card}
                    focusRow={left}
                    onAdd={add}
                    onOpen={open}
                />
            )}
        </BoxDialog>
    );
}

/** The new card itself in its box. */
function NewCardBody({
    box,
    where,
    fields,
    card,
    focusRow,
    onAdd,
    onOpen,
}: {
    /** The box: files dragged over it are the card's. */
    box: RefObject<HTMLDivElement | null>;
    /** The field of where it goes. */
    where: RefObject<HTMLInputElement | null>;
    fields: Fields;
    card: ReturnType<typeof useNewCard>;
    /** The sub-task whose row takes the focus as it shows; else its text does. */
    focusRow: string | null;
    onAdd: () => void;
    /** Opens a sub-task in the box. */
    onOpen: (subtask: string) => void;
}) {
    const { t } = useTranslation();
    const port = useNotesPort();
    const canCapture = useCanCapture();
    const subtaskField = useRef<HTMLTextAreaElement>(null);
    const { destination, into, onBoard, status, setStatus, draft, capture } = card;
    const { subtasks } = draft;
    const choice = useChoice(true, destination);
    useStartFocus(fields, () => (focusRow ? subtaskTitle(box.current, focusRow) : null));
    useImageDrops(box, (images) => draft.take([images]));
    const rows: RowActions<DraftSubtask> = {
        open: ({ id }) => onOpen(id),
        setStatus: ({ id }, status) => subtasks.patch(id, { status }),
        place: ({ id }, after) => subtasks.place(id, after),
        takeOut: null,
        remove: subtasks.remove,
    };

    return (
        <BoxBody
            subtasks={
                <BoxSubtasks subtasks={subtasks.all}>
                    <SubtaskRows subtasks={subtasks.all} actions={rows}>
                        <SubtaskField
                            field={subtaskField}
                            text={subtasks.writing}
                            onText={subtasks.write}
                            onAdd={subtasks.add}
                        />
                    </SubtaskRows>
                </BoxSubtasks>
            }
            images={<PendingList pending={draft.pending} onDrop={draft.drop} />}
            foot={
                <>
                    <CompactDestination
                        destination={destination}
                        choice={choice}
                        input={where}
                        onWrite={onAdd}
                        onBack={fields.back}
                    />
                    {onBoard ? (
                        <StatusButton
                            label="notes.column"
                            value={status}
                            statuses={START_STATUSES}
                            onChange={setStatus}
                        />
                    ) : null}
                    {canCapture ? (
                        <CaptureButton
                            label={t('notes.capture')}
                            onCapture={() => void capture(null)}
                        />
                    ) : null}
                    <button
                        type="button"
                        className="btn-primary-sm min-h-[34px] shrink-0 text-[13px]"
                        disabled={draft.missing === 'all'}
                        onClick={onAdd}
                    >
                        {t('notes.add')}
                        <span className="font-medium opacity-72">{keysLabel('Mod+Enter')}</span>
                    </button>
                </>
            }
        >
            <NoteFields
                book={into}
                fields={fields}
                text={draft.text}
                readOnly={draft.adding}
                onText={draft.setText}
                onEnter={onAdd}
                onFiles={(files) => draft.take(pastedImages(port, files))}
            />
        </BoxBody>
    );
}

/**
 * The card being written: what is in it, where it goes, its status, and what adds it or captures
 * into it. `onMissing` says what it still needs to be added: a place, or a title.
 */
function useNewCard({
    book,
    shown,
    onShow,
    onClose,
    onMissing,
}: ComponentProps<typeof NewNoteBox> & { onMissing: (what: 'place' | 'title') => void }) {
    const port = useNotesPort();
    const destination = useDestination(useMemo<MoveSubject>(() => ({ kind: 'new', book }), [book]));
    const place = destination.chosen;
    // while another is being chosen, still for the first
    const into = place?.book ?? book;
    const onBoard = hasStatuses(into);
    const [status, setStatus] = useState<NoteStatus>('todo');
    const actions = useNoteActions(into);
    const draft = useCardDraft((card) => actions.addNote({ ...card, status }));

    /** Adds the card and closes, unless something is missing. The card added, if any. */
    const add = async () => {
        if (!place || draft.missing) {
            onMissing(place ? 'title' : 'place');
            return undefined;
        }
        const note = await draft.add();
        if (!note) return undefined;
        onClose();
        if (into === shown) onShow(notesTarget(ownPart(note.id)));
        else actions.toldAdded(note, place);
        return note;
    };
    /**
     * What a capture goes into: the card, added first, or its sub-task at `subtask`; with nothing
     * written, a card of its own.
     */
    const captureTarget = async (subtask: number | null): Promise<ImageTarget | null> => {
        if (!place || draft.missing !== 'all') {
            const note = await add();
            if (!note) return null;
            const id = subtask === null ? null : note.subtasks[subtask].id;
            return { kind: 'part', part: { note: note.id, subtask: id } };
        }
        onClose();
        return { kind: 'new', status };
    };
    const capture = async (subtask: number | null) => {
        const target = await captureTarget(subtask);
        if (target) await port.startCapture({ kind: 'into', book: into, target });
    };
    return { destination, into, onBoard, status, setStatus, draft, add, capture };
}
