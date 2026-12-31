import type { KeyboardEvent, RefObject } from 'react';
import { useTranslation } from '@/shared/i18n';
import { CopyIcon } from '@/shared/ui/CopyIcon';
import { type CopyState, copyLabel } from '@/shared/ui/hooks/use-copy-to-clipboard';
import { isKeyTaken } from '@/shared/ui/keys';
import { useCanCapture } from '../../../application/captures';
import type { NoteActions } from '../../../application/note-actions/note-actions';
import { useNotesPort } from '../../../application/notes.port';
import { noteTime } from '../../../domain/notes';
import type { Note } from '../../../domain/notes.types';
import { hasStatuses, isOpen, noteNumber } from '../../../domain/status';
import { NoteImages } from '../../note-images/NoteImages';
import { CARD_ATTRIBUTE } from '../card-attributes';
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
 * One note: its title, after its number in To do, and its description, two lines each, its images,
 * then its tag and its time. A text cut there shows whole under the pointer or the focus
 * (`useWholeCard`). Clicked, it opens in its box (`onOpen`). On a board it is dragged from any point
 * (`CardDrag`); with the focus in it, `⌥↑` and `⌥↓` move it a place up or down. Files dropped on it
 * join its images. Copy and ⋯ come over the end of its last line, on its own color, so that tag and
 * time have the card's width while they are not there.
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
    onMove,
    dropping,
}: {
    /** The book the note is in. */
    book: string;
    note: Note;
    /** Lit up for a moment: just brought into view. */
    flash: boolean;
    /** Opens it in its box, to change it. */
    onOpen: () => void;
    actions: NoteActions;
    copied: CopyState;
    onCopy: () => void;
    /** Closes the card open whole, one at a time among those that share it. */
    closeWhole: RefObject<(() => void) | null>;
    /** The note whose card has the focus, among those that share it (`useKeptFocus`). */
    focused: RefObject<string | null>;
    /** Its place in its column, for a note whose place the user chooses. */
    order: NoteOrder | null;
    /** Opens the Move dialog for the note. */
    onMove: () => void;
    /** Files are dragged over it. */
    dropping: boolean;
}) {
    const onBoard = hasStatuses(book);
    const number = order && noteNumber(note, order.index);
    const whole = useWholeCard(closeWhole);
    const keptFocus = useKeptFocus(note.id, focused);
    const i18n = useTranslation();
    const port = useNotesPort();
    // the capture window opens on the note, its images and text in it
    const capture = useCanCapture()
        ? () =>
              void port.startCapture({
                  kind: 'into',
                  book,
                  target: { kind: 'note', id: note.id },
              })
        : null;
    const look = dropping ? DROPPING : whole.shown ? WHOLE : LOOK;
    const moveByKey = (event: KeyboardEvent) => {
        const by = placesDown(event);
        if (!order || by === 0) return;
        event.preventDefault();
        event.stopPropagation();
        whole.close();
        order.moveTo(order.index + by);
    };

    return (
        <div {...whole.placeProps}>
            <article
                {...keptFocus}
                className={`group/card relative flex flex-col gap-0.5 rounded-[9px] border px-2.5 py-2 ${look} ${
                    onBoard ? 'cursor-grab select-none' : ''
                } ${flash ? 'note-flash' : ''}`}
                style={whole.cardStyle}
                aria-label={i18n.t('notes.note')}
                // before its ⋯, which an arrow opens
                onKeyDownCapture={moveByKey}
                {...{ [CARD_ATTRIBUTE]: note.id }}
            >
                <NoteText
                    {...whole.textProps}
                    book={book}
                    text={note.text}
                    number={number}
                    done={!isOpen(note)}
                    whole={whole.shown}
                    dragged={onBoard}
                    onOpen={() => {
                        whole.close();
                        onOpen();
                    }}
                />
                <NoteImages book={book} note={note} actions={actions} />
                <div className="mt-1 flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px]/[17px] text-ui-text-muted">
                    <ReviewTag status={note.status} />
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
                        onMove={onMove}
                        onCapture={capture}
                        onClosed={whole.menuClosed}
                    />
                </div>
            </article>
        </div>
    );
}

/** How many places down its column a key moves the card with the focus: 1, -1 for up, or none. */
function placesDown(event: KeyboardEvent): number {
    const { altKey, metaKey, ctrlKey, shiftKey, key, target } = event;
    if (!altKey || metaKey || ctrlKey || shiftKey || isKeyTaken(target)) return 0;
    if (key === 'ArrowDown') return 1;
    return key === 'ArrowUp' ? -1 : 0;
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
