import { type KeyboardEvent, type RefObject, useRef, useState } from 'react';
import { useTranslation } from '@/shared/i18n';
import { CopyIcon } from '@/shared/ui/CopyIcon';
import { type CopyState, copyLabel } from '@/shared/ui/hooks/use-copy-to-clipboard';
import { useCanCapture } from '../../../application/captures';
import type { NoteActions } from '../../../application/note-actions/note-actions';
import { useNotesPort } from '../../../application/notes.port';
import { noteTime, ownPart } from '../../../domain/notes';
import type { Note, NotePart } from '../../../domain/notes.types';
import { hasStatuses, isOpen, noteNumber, statusNow } from '../../../domain/status';
import { canNest } from '../../../domain/subtasks';
import { NoteImages } from '../../note-images/NoteImages';
import { placesDown } from '../../places-down';
import { rowAround } from '../../subtasks/subtask-attributes';
import { CARD_ATTRIBUTE, menuButton } from '../card-attributes';
import { useOpenCard } from '../open-cards';
import { CardSubtasks } from './CardSubtasks';
import { NoteMenu, type NoteOrder } from './NoteMenu';
import { NoteText } from './NoteText';
import { ReviewTag } from './ReviewTag';
import { useKeptFocus } from './use-kept-focus';
import { useWholeCard } from './use-whole-card';

/**
 * A card at rest: its fill sets it apart from the panel, no border; under the pointer a step
 * lighter, its shadow a little deeper: it can be clicked.
 */
const LOOK =
    'border-transparent bg-ui-surface-raised shadow-[0_1px_2px_var(--ui-shadow-soft)] transition-[background-color,box-shadow] duration-150 hover:bg-ui-surface-raised-hover hover:shadow-[0_2px_8px_var(--ui-shadow-soft)]';
/** Files dragged over it: its border lit. */
const DROPPING = 'border-ui-accent bg-ui-surface-raised';
/** Open whole: a border and a shadow set it apart from the cards under it, of the same fill. */
const WHOLE =
    'border-ui-border-hover bg-ui-surface-raised-hover shadow-[0_12px_32px_var(--ui-shadow-soft)]';
/** Its buttons: with the pointer or the keyboard's focus on it, or its menu open. */
const ON_DEMAND =
    'opacity-0 group-hover/card:opacity-100 group-has-focus-visible/card:opacity-100 has-data-popup-open:opacity-100';

/**
 * One note: its title, after its number in To do, and its description, two lines each, its
 * sub-tasks, if any, as a count that opens them in place, its images, then its tag and its time. A
 * text cut there shows whole under the pointer or the focus (`useWholeCard`). Clicked, it opens in
 * its box (`onOpen`). On a board it is dragged from any point (`CardDrag`); with the focus in it,
 * `⌥↑` and `⌥↓` move it a place up or down, or the sub-task whose row has the focus. Files dropped
 * on it join its images. Copy and ⋯ come over the end of its last line, on its own color, so that
 * tag and time have the card's width while they are not there.
 */
export function NoteCard({
    book,
    note,
    flash,
    onOpen,
    actions,
    copied,
    onCopy,
    closeWhole,
    focused,
    order,
    onNest,
    onMove,
    dropping,
}: {
    /** The book the note is in. */
    book: string;
    note: Note;
    /** What of it is lit up for a moment, just brought into view: it, or one of its sub-tasks. */
    flash: NotePart | null;
    /** Opens it in its box, to change it, or one of its sub-tasks (null for none). */
    onOpen: (subtask: string | null) => void;
    actions: NoteActions;
    copied: CopyState;
    onCopy: () => void;
    /** Closes the card open whole, one at a time among those that share it. */
    closeWhole: RefObject<(() => void) | null>;
    /** The note whose card has the focus, among those that share it (`useKeptFocus`). */
    focused: RefObject<string | null>;
    /** Its place in its column, for a note whose place the user chooses. */
    order: NoteOrder | null;
    /** Makes it a sub-task of the note above it; null where there is none. */
    onNest: (() => void) | null;
    /** Opens the Move dialog for the note. */
    onMove: () => void;
    /** Files are dragged over it. */
    dropping: boolean;
}) {
    const onBoard = hasStatuses(book);
    const number = order && noteNumber(note, order.index);
    const part = ownPart(note.id);
    const whole = useWholeCard(closeWhole);
    const keptFocus = useKeptFocus(note, focused);
    const subtaskField = useRef<HTMLTextAreaElement>(null);
    const rows = useShownRows(note);
    const i18n = useTranslation();
    const port = useNotesPort();
    // the capture window opens on the note, its images and text in it
    const capture = useCanCapture()
        ? () => void port.startCapture({ kind: 'into', book, target: { kind: 'part', part } })
        : null;
    const look = dropping ? DROPPING : whole.shown ? WHOLE : LOOK;
    const moveByKey = (event: KeyboardEvent) => {
        const by = placesDown(event);
        if (!order || by === 0 || rowAround(event.target)) return;
        event.preventDefault();
        event.stopPropagation();
        whole.close();
        order.moveTo(order.index + by);
    };
    const openIn = (subtask: string | null) => {
        whole.close();
        onOpen(subtask);
    };

    return (
        <div {...whole.placeProps}>
            <article
                {...keptFocus}
                className={`group/card relative flex flex-col gap-0.5 rounded-[9px] border px-2.5 py-2 ${look} ${
                    onBoard ? 'cursor-grab select-none' : ''
                } ${flash?.subtask === null ? 'note-flash' : ''}`}
                style={whole.cardStyle}
                aria-label={i18n.t('common.note')}
                // before its ⋯, which an arrow opens
                onKeyDownCapture={moveByKey}
                {...{ [CARD_ATTRIBUTE]: note.id }}
            >
                <div {...whole.bodyProps}>
                    <NoteText
                        {...whole.textProps}
                        book={book}
                        text={note.text}
                        number={number}
                        done={!isOpen(note)}
                        whole={whole.shown}
                        dragged={onBoard}
                        onOpen={() => openIn(null)}
                    />
                    <CardSubtasks
                        note={note}
                        actions={actions}
                        flash={flash?.subtask ?? null}
                        field={subtaskField}
                        open={rows.shown}
                        // at rest first: its room in the column is held while it is open whole
                        onToggle={() => {
                            whole.close();
                            rows.toggle();
                        }}
                        onAdd={(text) => actions.addSubtask(note, text)}
                        onOpen={openIn}
                        onMenuClosed={whole.menuClosed}
                        leave={() => menuButton(keptFocus.ref.current)?.focus()}
                        onLeft={rows.left}
                    />
                </div>
                <NoteImages book={book} part={part} images={note.images} actions={actions} />
                <div className="mt-1 flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px]/[17px] text-ui-text-muted">
                    <ReviewTag status={statusNow(note).status} />
                    <span>{noteTime(note, Date.now(), i18n)}</span>
                </div>
                <div
                    className={`absolute right-1 bottom-1 flex rounded-md bg-inherit pl-1 ${ON_DEMAND}`}
                >
                    <CopyButton copied={copied} onCopy={onCopy} />
                    <NoteMenu
                        note={note}
                        onBoard={onBoard}
                        actions={actions}
                        order={order}
                        onNest={canNest(note) ? onNest : null}
                        onMove={onMove}
                        subtaskField={subtaskField}
                        onAddSubtask={() => {
                            whole.close();
                            rows.add();
                        }}
                        onCapture={capture}
                        onClosed={whole.menuClosed}
                    />
                </div>
            </article>
        </div>
    );
}

/**
 * Whether a card shows its sub-tasks; one without any, the field alone, while its first is being
 * written.
 */
function useShownRows({ id, subtasks }: Note) {
    const [open, setOpen] = useOpenCard(id);
    const [adding, setAdding] = useState(false);
    const split = subtasks.length > 0;
    // the first is there
    if (adding && split) setAdding(false);
    return {
        shown: split ? open : adding,
        toggle: () => setOpen(!open),
        /** Shows the field that adds one. */
        add: () => {
            setOpen(true);
            setAdding(true);
        },
        /** The field was left with nothing in it. */
        left: () => setAdding(false),
    };
}

/** Copies the note, saying so for a moment. */
function CopyButton({ copied, onCopy }: { copied: CopyState; onCopy: () => void }) {
    const i18n = useTranslation();
    const label = copyLabel(copied, i18n.t('notes.copy'), i18n);
    return (
        <button
            type="button"
            className="btn-icon h-6 w-6"
            title={label}
            aria-label={label}
            onClick={onCopy}
        >
            <CopyIcon copied={copied} />
        </button>
    );
}
