import {
    type KeyboardEvent,
    type RefObject,
    useEffect,
    useLayoutEffect,
    useRef,
    useState,
} from 'react';
import { useTranslation } from '@/shared/i18n';
import { hasModifier } from '@/shared/platform/shortcut';
import { KeyHint } from '@/shared/ui/KeyCaps';
import {
    type AddedUndo,
    type NoteActions,
    useNoteActions,
} from '../../application/note-actions/note-actions';
import { useNotes } from '../../application/notes.queries';
import { useNotesSettings } from '../../application/notes-settings';
import { type MoveSubject, moveOf } from '../../domain/destination';
import { INBOX_BOOK, type Note } from '../../domain/notes.types';
import { PendingList } from '../composer/Composer';
import { NO_DRAFT, useNoteDraft } from '../composer/use-note-draft';
import { ChoosingKeys, CompactDestination } from '../destination-field/CompactDestination';
import { useChoice } from '../destination-field/use-choice';
import { type Destination, useDestination } from '../destination-field/use-destination';
import { linesClass, wrapLines } from '../notes-layout';
import { useColumnImages } from '../use-image-drops';

/**
 * A note being written, and below it where it goes: Move's destination field
 * (`DestinationField`), its suggestions in a popup, its chips starting at `subject`'s book. `↵` in
 * the note adds it and closes, as a paste into the empty note does; images pasted or dropped
 * after text wait for `↵`. `Tab` goes to the destination, `⇧Tab` back; there `↵` on a suggestion
 * makes it a chip, as `Tab`, and without one adds the note; `Esc` puts the destination back as it
 * was. A note goes into the Inbox, then where its destination says, as Move moves it (a list to
 * make is made there); `undo` says what its toast's Undo does. `Esc` in the note closes, keeping
 * what was typed; where it goes is kept too, unless `fresh` starts each opening at `subject`'s
 * book. A note added starts the next one there. The quick note's view and the `⌘N` box's.
 */
export function NoteBox({
    subject,
    open,
    fresh,
    undo,
    className,
    onDone,
}: {
    subject: MoveSubject;
    open: boolean;
    fresh: boolean;
    undo: AddedUndo;
    /** The box's size and corners. */
    className: string;
    onDone: () => void;
}) {
    const { t } = useTranslation();
    const actions = useNoteActions(INBOX_BOOK);
    const settings = useNotesSettings();
    const box = useRef<HTMLElement>(null);
    const field = useRef<HTMLTextAreaElement>(null);
    const where = useRef<HTMLInputElement>(null);
    const destination = useBoxDestination(subject, open, fresh);
    const choice = useChoice(open, destination);
    const draft = useInboxDraft(box, actions, (note) => {
        // the destination as it was when the note was sent
        const move = moveOf(subject, destination.state, undefined);
        if (move) void actions.moveNote(note, move, { added: undo });
        // into the Inbox: the box over a project tells where, its Undo taking the note away;
        // the quick note's Undo never does
        else if (undo === 'away') actions.toldAdded(note, t('inbox.title'));
        destination.reset();
        onDone();
    });
    // long lines wrap or not as the setting says (`⌥Z` switches it); the field keeps its height
    useLayoutEffect(() => wrapLines(field.current, settings.lines), [settings.lines]);
    useEffect(() => {
        if (open) field.current?.focus();
    }, [open]);

    return (
        <section ref={box} className={`flex flex-col bg-ui-surface ${className}`}>
            <div className="flex min-h-0 flex-1 flex-col px-4 pt-3.5 pb-2">
                <textarea
                    ref={field}
                    spellCheck={false}
                    placeholder={t('quickNote.placeholder')}
                    aria-label={t('shortcuts.newNote')}
                    className={`min-h-0 flex-1 resize-none bg-transparent text-[15px]/[1.5] text-ui-text outline-none placeholder:text-ui-text-muted ${linesClass(settings.lines)}`}
                    {...draft.field}
                    onKeyDown={(event) =>
                        noteKey(event, onDone, () => where.current?.focus(), draft.field.onKeyDown)
                    }
                />
                <PendingList pending={draft.pending} onDrop={draft.dropPending} />
            </div>
            <div className="dialog-foot items-center py-2">
                <CompactDestination
                    destination={destination}
                    choice={choice}
                    input={where}
                    // a note written goes; else it is written next, there
                    onWrite={() => {
                        if (draft.written) draft.submit();
                        else field.current?.focus();
                    }}
                    onBack={() => field.current?.focus()}
                />
                <NoteBoxKeys choosing={choice.choosing} />
            </div>
        </section>
    );
}

/** The note's destination, kept from an opening to the next; `fresh`, each starts at `subject`'s. */
function useBoxDestination(subject: MoveSubject, open: boolean, fresh: boolean): Destination {
    const destination = useDestination(subject);
    const [wasOpen, setWasOpen] = useState(open);
    if (open !== wasOpen) {
        setWasOpen(open);
        if (open && fresh) destination.reset();
    }
    return destination;
}

/**
 * The note being written for the Inbox's one list, its images pasted or dropped on `box`; added,
 * `onAdded` takes it. Until the Inbox is read, a note has nowhere to go: it waits in the field.
 */
function useInboxDraft(
    box: RefObject<HTMLElement | null>,
    actions: NoteActions,
    onAdded: (note: Note) => void,
) {
    const { data: notes } = useNotes(INBOX_BOOK);
    const list = notes?.lists[0]?.id;
    const images = useColumnImages({
        root: box,
        book: INBOX_BOOK,
        actions,
        list: list ?? '',
        onAdded,
    });
    return useNoteDraft(useState(NO_DRAFT), {
        onAdd: (text, pending) =>
            list
                ? images.composer.onAdd(text, pending)
                : Promise.resolve({ added: false, left: [...pending] }),
        pasted: images.composer.pasted,
        dropInto: images.composer.dropInto,
    });
}

/** A key in the note: `Esc` closes, `Tab` goes to the destination, the rest is the draft's. */
function noteKey(
    event: KeyboardEvent<HTMLTextAreaElement>,
    onClose: () => void,
    onWhere: () => void,
    onOther: (event: KeyboardEvent<HTMLTextAreaElement>) => void,
) {
    if (event.key === 'Escape') {
        event.preventDefault();
        // closed once: a dialog around it does not take it too
        event.stopPropagation();
        onClose();
    } else if (event.key === 'Tab' && !hasModifier(event) && !event.shiftKey) {
        // past the images waiting
        event.preventDefault();
        onWhere();
    } else onOther(event);
}

/** The keys the box takes, as the focus is in the note or on its destination. */
function NoteBoxKeys({ choosing }: { choosing: boolean }) {
    const { t } = useTranslation();
    if (choosing) return <ChoosingKeys />;
    return (
        <>
            <span>
                <KeyHint text={t('quickNote.add')} keys={{ enter: 'Enter' }} />
            </span>
            <span>
                <KeyHint text={t('quickNote.newLine')} keys={{ keys: 'Shift+Enter' }} />
            </span>
            <span>
                <KeyHint text={t('quickNote.where')} keys={{ tab: 'Tab' }} />
            </span>
            <span>
                <KeyHint text={t('common.escCloses')} keys={{ esc: 'Escape' }} />
            </span>
        </>
    );
}
