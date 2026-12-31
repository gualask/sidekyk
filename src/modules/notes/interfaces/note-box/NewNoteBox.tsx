import { type ComponentProps, useMemo, useRef, useState } from 'react';
import { useTranslation } from '@/shared/i18n';
import type { PanelTarget } from '@/shared/panels/panel';
import { keysLabel } from '@/shared/platform/keys';
import { useCanCapture } from '../../application/captures';
import { useNoteActions } from '../../application/note-actions/note-actions';
import { useNotesPort } from '../../application/notes.port';
import { pastedImages } from '../../application/pending-images';
import { chipsPlace, type MoveSubject } from '../../domain/destination';
import type { ImageTarget, NoteStatus } from '../../domain/notes.types';
import { hasStatuses, START_STATUSES } from '../../domain/status';
import { notesTarget } from '../../domain/targets';
import { CaptureButton } from '../CaptureButton';
import { CompactDestination } from '../destination-field/CompactDestination';
import { useChoice } from '../destination-field/use-choice';
import { useDestination } from '../destination-field/use-destination';
import { PendingList } from '../note-images/PendingList';
import { useImageDrops } from '../use-image-drops';
import { BoxDialog } from './BoxDialog';
import { NoteFields } from './NoteFields';
import { StatusButton } from './StatusButton';
import { useCardDraft } from './use-card-draft';
import { useFields } from './use-fields';

/**
 * The box that writes a new card: title, description and images, then where it goes, its column and
 * a capture. It goes to `book`, on the list that opens on, in To do, unless told otherwise, each time
 * it opens; what was written stays when it closes without adding (`useCardDraft`). Added to the notes
 * on screen, the card comes into view there; elsewhere a toast says where, with Undo.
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
    const port = useNotesPort();
    const canCapture = useCanCapture();
    const box = useRef<HTMLDivElement>(null);
    const where = useRef<HTMLInputElement>(null);
    const fields = useFields();
    const { destination, into, onBoard, status, setStatus, draft, add, capture } = useNewCard({
        book,
        shown,
        onShow,
        onClose,
        onMissing: (what) => (what === 'place' ? where : fields.title).current?.focus(),
    });
    const choice = useChoice(true, destination);
    useImageDrops(box, (images) => draft.take([images]));

    return (
        <BoxDialog
            ref={box}
            label={t('common.newTodo')}
            initialFocus={fields.start}
            onDone={() => void add()}
            onClose={onClose}
            images={<PendingList pending={draft.pending} onDrop={draft.drop} />}
            foot={
                <>
                    <CompactDestination
                        destination={destination}
                        choice={choice}
                        input={where}
                        onWrite={() => void add()}
                        onBack={fields.back}
                    />
                    {onBoard ? (
                        <StatusButton
                            value={status}
                            statuses={START_STATUSES}
                            onChange={setStatus}
                        />
                    ) : null}
                    {canCapture ? (
                        <CaptureButton
                            label={t('notes.capture')}
                            onCapture={() => void capture()}
                        />
                    ) : null}
                    <button
                        type="button"
                        className="btn-primary-sm min-h-[34px] shrink-0 text-[13px]"
                        disabled={draft.missing === 'all'}
                        onClick={() => void add()}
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
                parts={draft.parts}
                readOnly={draft.adding}
                onParts={draft.setParts}
                onEnter={() => void add()}
                onFiles={(files) => draft.take(pastedImages(port, files))}
            />
        </BoxDialog>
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
    const destination = useDestination(
        useMemo<MoveSubject>(() => ({ kind: 'new', book, list: null }), [book]),
    );
    const place = chipsPlace(destination.state);
    // while another is being chosen, still for the first
    const into = place?.to ?? book;
    const onBoard = hasStatuses(into);
    const [status, setStatus] = useState<NoteStatus>('todo');
    const actions = useNoteActions(into);
    const draft = useCardDraft((text, images) =>
        actions.addNote({
            list: place?.list ?? { kind: 'open' },
            text,
            status: onBoard ? status : undefined,
            images,
        }),
    );

    /** Adds the card and closes, unless something is missing. The card added, if any. */
    const add = async () => {
        if (!place || draft.missing) {
            onMissing(place ? 'title' : 'place');
            return undefined;
        }
        const note = await draft.add();
        if (!note) return undefined;
        onClose();
        const onScreen = into === shown && actions.isListOpen(note.list);
        if (onScreen) onShow(notesTarget(note.list, note.id));
        else actions.toldAdded(note, place);
        return note;
    };
    /** What a capture goes into: the card, added first; with nothing written, one of its own. */
    const captureTarget = async (): Promise<ImageTarget | null> => {
        if (!place || draft.missing !== 'all') {
            const note = await add();
            return note ? { kind: 'note', id: note.id } : null;
        }
        const list = await actions.listFor(place.list);
        if (list === undefined) return null;
        onClose();
        return { kind: 'new', list };
    };
    const capture = async () => {
        const target = await captureTarget();
        if (target) await port.startCapture({ kind: 'into', book: into, target });
    };
    return { destination, into, onBoard, status, setStatus, draft, add, capture };
}
