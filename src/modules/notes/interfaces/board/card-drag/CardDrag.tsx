import { type RefObject, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { Landing, Taken } from './landing';
import { type Dragged, useCardDrag } from './use-card-drag';

/** A place between two: a line, over the copy, which would hide it. */
const LINE = 'absolute z-10 rounded-full bg-ui-accent';
/** All of a column, which has its own order. */
const LIT = 'absolute rounded-[9px] bg-ui-accent/15';

/**
 * A board's cards dragged to another column or another place of theirs, their sub-tasks to another
 * place in their card (`useCardDrag`), and what shows it, over the whole window: the copy under the
 * pointer, the place it left dimmed, where it lands. Over everything, so nothing under the pointer
 * answers to it meanwhile. By itself, since each frame of a drag renders it: the board stays still.
 */
export function CardDrag({
    board,
    onTake,
    onDrop,
}: {
    /** The element with the columns, which scrolls sideways. */
    board: RefObject<HTMLElement | null>;
    /** A card is about to be dragged, or a sub-task of one. */
    onTake: () => void;
    /** It was dropped where that changes something. */
    onDrop: (taken: Taken, landing: Landing) => void;
}) {
    const dragged = useCardDrag(board, { onTake, onDrop });
    if (!dragged) return null;
    const { taken, place, landing } = dragged;
    return createPortal(
        <div
            aria-hidden="true"
            className="fixed inset-0 z-50 cursor-grabbing overflow-hidden font-sans"
        >
            {place ? (
                <div
                    // into what is around it: the panel for a card, its card for a sub-task
                    className={`absolute rounded-[9px] opacity-65 ${
                        taken.subtask === null ? 'bg-ui-surface' : 'bg-ui-surface-raised'
                    }`}
                    style={place}
                />
            ) : null}
            {landing?.mark ? (
                <div className={landing.kind === 'column' ? LIT : LINE} style={landing.mark} />
            ) : null}
            <Copy {...dragged} />
        </div>,
        document.body,
    );
}

/** What the pointer holds: raised over the board, a little tilted. */
function Copy({ taken, copy, corner }: Dragged) {
    const holder = useRef<HTMLDivElement>(null);
    useLayoutEffect(() => holder.current?.replaceChildren(copy), [copy]);
    return (
        <div
            ref={holder}
            inert
            // the shadow is this one's; a row alone, nothing joins it to the next
            className={`absolute top-0 left-0 rounded-[9px] bg-ui-surface-raised shadow-[0_12px_32px_var(--ui-shadow-soft)] ring-1 ring-ui-border-hover will-change-transform ${
                taken.subtask === null ? '*:shadow-none' : 'px-2 py-0.5 *:before:hidden'
            }`}
            style={{ transform: `translate(${corner.x}px, ${corner.y}px) rotate(1.5deg)` }}
        />
    );
}
