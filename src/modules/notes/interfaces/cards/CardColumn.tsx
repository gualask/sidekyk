import { useVirtualizer } from '@tanstack/react-virtual';
import { type ReactNode, type Ref, useImperativeHandle, useRef } from 'react';
import type { Note, NotePart } from '../../domain/notes.types';
import { rowElement } from '../subtasks/subtask-attributes';
import { CARDS_ATTRIBUTE } from './card-attributes';
import { openCard } from './open-cards';
import { useRevealedNote } from './use-revealed-note';

/** The room between cards, and around them, in pixels. */
const GAP = 6;
/** The room under the last one. */
const END = 12;
/** A card's height before it is measured: a title on one line and its time. */
const CARD_ESTIMATE = 64;

/** What a column is asked from outside. */
export interface CardColumnHandle {
    /** Goes back to its top: a note was added there. */
    toTop: () => void;
}

/** What a column tells the card of a note. */
export interface CardPlace {
    /** Its place in the column, from 0. */
    index: number;
    /** The note above it, if any. */
    above: Note | null;
    /** What of it is lit up for a moment, just brought into view (`reveal`): it, or a sub-task. */
    flash: NotePart | null;
    /** Brings a place of the column into view, scrolling no further than it takes. */
    show: (index: number) => void;
}

/**
 * Note cards in a column that scrolls on its own, measured as they render: only the ones on screen
 * do. A component by itself, since each step of the scroll renders it: what is around it stays
 * still. The rows are placed by their `top`: a transform would hold a card opened whole, which
 * leaves the column (`useWholeCard`).
 */
export function CardColumn({
    ref,
    notes,
    reveal,
    onRevealed,
    children,
}: {
    ref?: Ref<CardColumnHandle>;
    notes: readonly Note[];
    /**
     * A note to bring into view and light up, or a sub-task of one, whose card opens; one that is
     * not here is let go.
     */
    reveal: NotePart | null;
    onRevealed: () => void;
    /** A note's card. */
    children: (note: Note, place: CardPlace) => ReactNode;
}) {
    const scroller = useRef<HTMLDivElement>(null);
    const virtualizer = useVirtualizer({
        count: notes.length,
        getScrollElement: () => scroller.current,
        estimateSize: () => CARD_ESTIMATE,
        // a card keeps its place as others come and go
        getItemKey: (index) => notes[index].id,
        gap: GAP,
        paddingStart: GAP,
        paddingEnd: END,
        scrollPaddingStart: GAP,
        scrollPaddingEnd: END,
        overscan: 3,
    });
    const show = (index: number) => virtualizer.scrollToIndex(index);
    useImperativeHandle(ref, () => ({ toTop: () => show(0) }));
    const flash = useRevealedNote({
        reveal,
        index: notes.findIndex((note) => note.id === reveal?.note),
        show: (index, { note, subtask }) => {
            // sideways too, where columns are side by side
            scroller.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
            if (subtask) openCard(note);
            virtualizer.scrollToIndex(index, {
                align: 'center',
                // its card, open, can be taller than the column
                onSettled: (reached) => {
                    const row = reached && subtask ? rowElement(scroller.current, subtask) : null;
                    row?.scrollIntoView({ block: 'nearest' });
                },
            });
        },
        onRevealed,
    });

    return (
        <div ref={scroller} className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-1">
            <div
                {...{ [CARDS_ATTRIBUTE]: '' }}
                className="relative w-full"
                style={{ height: virtualizer.getTotalSize() }}
            >
                {virtualizer.getVirtualItems().map((row) => {
                    const note = notes[row.index];
                    return (
                        <div
                            key={row.key}
                            ref={virtualizer.measureElement}
                            data-index={row.index}
                            className="absolute left-0 w-full"
                            style={{ top: row.start }}
                        >
                            {children(note, {
                                index: row.index,
                                above: notes[row.index - 1] ?? null,
                                flash: flash?.note === note.id ? flash : null,
                                show,
                            })}
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
