import { type RefObject, useEffect, useEffectEvent, useState } from 'react';
import { flushSync } from 'react-dom';
import { type PressDrag, trackPress } from '@/shared/ui/pointer-drag';
import { COLUMNS } from '../../../domain/status';
import { CARD_ATTRIBUTE, hasMenuOpen } from '../../cards/card-attributes';
import { scrollAtEdges } from './edge-scroll';
import {
    type Box,
    COLUMN_ATTRIBUTE,
    type Landing,
    type Point,
    placeOf,
    type Taken,
    underPointer,
} from './landing';

/** The most a frame scrolls for, in milliseconds: one after a pause goes no further. */
const FRAME_MS = 32;

/** A card being dragged, as the window shows it. */
export interface DraggedCard {
    /** Its copy, at rest, which follows the pointer. */
    copy: HTMLElement;
    /** The copy's top left corner. */
    corner: Point;
    /** The place on the board it was taken from, as much as shows. */
    place: Box | null;
    /** Where it lands if dropped now; null where that changes nothing. */
    landing: Landing | null;
}

/**
 * The cards of `board` dragged with the mouse, from any point of theirs: the one being dragged, if
 * any. `onTake` as one is about to be, for it to be at rest; `onDrop` where it lands, unless it
 * stays where it was. A touch scrolls, and drags nothing.
 *
 * It listens on the board, not on each card, and works in frames, only as the pointer moves or
 * while an edge scrolls.
 */
export function useCardDrag(
    board: RefObject<HTMLElement | null>,
    { onTake, onDrop }: { onTake: () => void; onDrop: (id: string, landing: Landing) => void },
): DraggedCard | null {
    const [dragged, setDragged] = useState<DraggedCard | null>(null);
    const take = useEffectEvent(onTake);
    const drop = useEffectEvent(onDrop);
    useEffect(() => {
        const element = board.current;
        if (!element) return;
        let stop = () => {};
        const pressed = (press: PointerEvent) => {
            const card = cardPressed(press);
            if (!card) return;
            stop = trackPress(press, () => {
                if (hasMenuOpen(card)) return null;
                flushSync(() => take());
                return dragCard(element, card, press, {
                    show: setDragged,
                    drop: (id, landing) => drop(id, landing),
                });
            });
        };
        element.addEventListener('pointerdown', pressed);
        return () => {
            element.removeEventListener('pointerdown', pressed);
            stop();
        };
    }, [board]);
    return dragged;
}

/** The card a press of the mouse's main button may drag, if any. */
function cardPressed({ target, button, pointerType }: PointerEvent): HTMLElement | null {
    if (button !== 0 || pointerType !== 'mouse') return null;
    return target instanceof Element ? target.closest<HTMLElement>(`[${CARD_ATTRIBUTE}]`) : null;
}

/** Drags `card` over `board` from where it was pressed. */
function dragCard(
    board: HTMLElement,
    card: HTMLElement,
    press: PointerEvent,
    {
        show,
        drop,
    }: {
        show: (card: DraggedCard | null) => void;
        drop: (id: string, landing: Landing) => void;
    },
): PressDrag {
    const rest = card.getBoundingClientRect();
    const taken = takenFrom(card);
    const copy = card.cloneNode(true) as HTMLElement;
    copy.style.width = `${rest.width}px`;
    // where it is held, within the card even when that moved since the press, as one above it closed
    const held = {
        x: press.clientX - rest.left,
        y: Math.min(Math.max(press.clientY - rest.top, 0), rest.height),
    };
    let pointer: Point = { x: press.clientX, y: press.clientY };
    let frame = 0;
    let last = 0;
    const follow = (now: number) => {
        frame = 0;
        const { landing, scroller } = underPointer(board, taken, pointer);
        const corner = { x: pointer.x - held.x, y: pointer.y - held.y };
        const place = placeOf(board, taken.id);
        // in this frame, not in the next: the copy stays under the pointer
        flushSync(() => show({ copy, corner, place, landing }));
        if (scrollAtEdges(board, scroller, pointer, Math.min(now - last, FRAME_MS))) next();
        last = now;
    };
    const next = () => {
        frame ||= window.requestAnimationFrame(follow);
    };
    return {
        move: ({ clientX, clientY }) => {
            pointer = { x: clientX, y: clientY };
            next();
        },
        drop: ({ clientX, clientY }) => {
            const { landing } = underPointer(board, taken, { x: clientX, y: clientY });
            if (landing) drop(taken.id, landing);
        },
        end: () => {
            window.cancelAnimationFrame(frame);
            show(null);
        },
    };
}

/** A card's note, and the column it is in. */
function takenFrom(card: HTMLElement): Taken {
    const column = card.closest(`[${COLUMN_ATTRIBUTE}]`)?.getAttribute(COLUMN_ATTRIBUTE);
    return {
        id: card.getAttribute(CARD_ATTRIBUTE) ?? '',
        from: COLUMNS.find((name) => name === column) ?? 'todo',
    };
}
