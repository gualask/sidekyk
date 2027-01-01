import { type RefObject, useEffect, useEffectEvent, useState } from 'react';
import { flushSync } from 'react-dom';
import { isField } from '@/shared/ui/keys';
import { type PressDrag, trackPress } from '@/shared/ui/pointer-drag';
import { COLUMNS } from '../../../domain/status';
import { CARD_ATTRIBUTE, hasMenuOpen } from '../../cards/card-attributes';
import { rowAround, SUBTASK_ATTRIBUTE } from '../../subtasks/subtask-attributes';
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

/** Where the pointer holds the copy of a row: beside it, for the rows under it to be read. */
const BESIDE: Point = { x: -14, y: -10 };

/** A card being dragged, or a sub-task's row, as the window shows it. */
export interface Dragged {
    taken: Taken;
    /** Its copy, at rest, which follows the pointer. */
    copy: HTMLElement;
    /** The copy's top left corner. */
    corner: Point;
    /** The place on the board it was taken from, as much as shows. */
    place: Box | null;
    /** Where it lands if dropped now; null where that changes nothing. */
    landing: Landing | null;
}

/** What a board says of its drags. */
interface BoardDrags {
    /** Something is about to be taken: its card is to be at rest. */
    onTake: () => void;
    /** It was dropped where it lands, unless it stays where it was. */
    onDrop: (taken: Taken, landing: Landing) => void;
}

/**
 * The cards of `board` dragged with the mouse, from any point of theirs, and their sub-tasks by
 * their rows: what is being dragged, if anything. A touch scrolls, and drags nothing.
 *
 * It listens on the board, not on each card, and works in frames, only as the pointer moves or
 * while an edge scrolls.
 */
export function useCardDrag(
    board: RefObject<HTMLElement | null>,
    { onTake, onDrop }: BoardDrags,
): Dragged | null {
    const [dragged, setDragged] = useState<Dragged | null>(null);
    const take = useEffectEvent(onTake);
    const drop = useEffectEvent(onDrop);
    useEffect(() => {
        const element = board.current;
        if (!element) return;
        let stop = () => {};
        const pressed = (press: PointerEvent) => {
            const card = cardPressed(press);
            if (!card) return;
            const row = rowAround(press.target);
            stop = trackPress(press, () => {
                if (hasMenuOpen(card)) return null;
                flushSync(() => take());
                const taken = takenFrom(card, row);
                return drag(element, taken, row ?? card, press, {
                    show: setDragged,
                    drop: (landing) => drop(taken, landing),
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

/** The card a press of the mouse's main button may drag, if any: in a field it selects text. */
function cardPressed({ target, button, pointerType }: PointerEvent): HTMLElement | null {
    if (button !== 0 || pointerType !== 'mouse' || isField(target)) return null;
    return target instanceof Element ? target.closest<HTMLElement>(`[${CARD_ATTRIBUTE}]`) : null;
}

/** What a press on a card takes: the sub-task whose `row` it is on, or the card. */
function takenFrom(card: HTMLElement, row: HTMLElement | null): Taken {
    const column = card.closest(`[${COLUMN_ATTRIBUTE}]`)?.getAttribute(COLUMN_ATTRIBUTE);
    return {
        note: card.getAttribute(CARD_ATTRIBUTE) ?? '',
        subtask: row?.getAttribute(SUBTASK_ATTRIBUTE) ?? null,
        from: COLUMNS.find((name) => name === column) ?? 'todo',
    };
}

/**
 * Drags `element`, the card or the row of what is `taken`, over `board` from where it was pressed.
 */
function drag(
    board: HTMLElement,
    taken: Taken,
    element: HTMLElement,
    press: PointerEvent,
    {
        show,
        drop,
    }: {
        show: (dragged: Dragged | null) => void;
        drop: (landing: Landing) => void;
    },
): PressDrag {
    const rest = element.getBoundingClientRect();
    const copy = copyOf(element, rest);
    const held = taken.subtask === null ? pointIn(rest, press) : BESIDE;
    let pointer: Point = { x: press.clientX, y: press.clientY };
    const frames = inFrames((ms) => {
        const under = underPointer(board, taken, pointer);
        const corner = { x: pointer.x - held.x, y: pointer.y - held.y };
        const place = placeOf(board, taken);
        // in this frame, not in the next: the copy stays under the pointer
        flushSync(() => show({ taken, copy, corner, place, landing: under.landing }));
        return scrollAtEdges(under, pointer, ms);
    });
    return {
        move: ({ clientX, clientY }) => {
            pointer = { x: clientX, y: clientY };
            frames.next();
        },
        drop: ({ clientX, clientY }) => {
            const { landing } = underPointer(board, taken, { x: clientX, y: clientY });
            if (landing) drop(landing);
        },
        end: () => {
            frames.stop();
            show(null);
        },
    };
}

/**
 * Runs `step` in the next frame, once however often that is asked, and in those after for as long
 * as it says so; it is told the time since the one before, `FRAME_MS` at most.
 */
function inFrames(step: (ms: number) => boolean) {
    let frame = 0;
    let last = 0;
    const next = () => {
        frame ||= window.requestAnimationFrame((now) => {
            frame = 0;
            const again = step(Math.min(now - last, FRAME_MS));
            last = now;
            if (again) next();
        });
    };
    return { next, stop: () => window.cancelAnimationFrame(frame) };
}

/** A copy of what is at `rest`, as it looks there. */
function copyOf(element: HTMLElement, rest: DOMRect): HTMLElement {
    const copy = element.cloneNode(true) as HTMLElement;
    copy.style.width = `${rest.width}px`;
    // a row takes the size of its text from what is around it
    copy.style.fontSize = getComputedStyle(element).fontSize;
    return copy;
}

/**
 * Where in a card at `rest` it was pressed, from its corner: within it even when it moved since, as
 * one above it closed.
 */
function pointIn(rest: DOMRect, press: PointerEvent): Point {
    return {
        x: press.clientX - rest.left,
        y: Math.min(Math.max(press.clientY - rest.top, 0), rest.height),
    };
}
