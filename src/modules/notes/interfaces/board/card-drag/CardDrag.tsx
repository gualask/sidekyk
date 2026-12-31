import { type RefObject, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { Landing, Point } from './landing';
import { useCardDrag } from './use-card-drag';

/** Where the card lands: a line, over its copy, which would hide it. */
const LINE = 'z-10 rounded-full bg-ui-accent';
/** The same in Done, which has its own order: the whole column. */
const LIT = 'rounded-[9px] bg-ui-accent/15';

/**
 * A board's cards dragged to another column or another place of theirs (`useCardDrag`), and what
 * shows it, over the whole window: the card's copy under the pointer, the place it left dimmed,
 * where it lands. Over everything, so nothing under the pointer answers to it meanwhile. By
 * itself, since each frame of a drag renders it: the board stays still.
 */
export function CardDrag({
    board,
    onTake,
    onDrop,
}: {
    /** The element with the columns, which scrolls sideways. */
    board: RefObject<HTMLElement | null>;
    /** A card is about to be dragged. */
    onTake: () => void;
    /** A note's card was dropped where it changes column or place. */
    onDrop: (id: string, landing: Landing) => void;
}) {
    const card = useCardDrag(board, { onTake, onDrop });
    if (!card) return null;
    const { copy, corner, place, landing } = card;
    return createPortal(
        <div
            aria-hidden="true"
            className="fixed inset-0 z-50 cursor-grabbing overflow-hidden font-sans"
        >
            {place ? (
                <div className="absolute rounded-[9px] bg-ui-surface opacity-65" style={place} />
            ) : null}
            {landing?.mark ? (
                <div
                    className={`absolute ${landing.column === 'done' ? LIT : LINE}`}
                    style={landing.mark}
                />
            ) : null}
            <CardCopy copy={copy} corner={corner} />
        </div>,
        document.body,
    );
}

/** The copy of a card held by the pointer: raised over the board, a little tilted. */
function CardCopy({ copy, corner }: { copy: HTMLElement; corner: Point }) {
    const holder = useRef<HTMLDivElement>(null);
    useLayoutEffect(() => holder.current?.replaceChildren(copy), [copy]);
    return (
        <div
            ref={holder}
            inert
            className="absolute top-0 left-0 rounded-[9px] shadow-[0_12px_32px_var(--ui-shadow-soft)] ring-1 ring-ui-border-hover will-change-transform"
            style={{ transform: `translate(${corner.x}px, ${corner.y}px) rotate(1.5deg)` }}
        />
    );
}
