import type { PointerEvent as ReactPointerEvent } from 'react';

/**
 * Follows a drag from a pointer pressed on `event`'s element, which captures the pointer: `move`
 * with each position, `end` when the button comes up (or the system cancels), whether it moved.
 * Only the main button drags.
 */
export function trackDrag(
    event: ReactPointerEvent<HTMLElement>,
    move: (pointer: PointerEvent) => void,
    end: (moved: boolean) => void,
) {
    if (event.button !== 0) return;
    event.preventDefault();
    const bar = event.currentTarget;
    bar.setPointerCapture(event.pointerId);
    let moved = false;
    const onMove = (pointer: PointerEvent) => {
        moved = true;
        move(pointer);
    };
    const onEnd = () => {
        bar.removeEventListener('pointermove', onMove);
        bar.removeEventListener('pointerup', onEnd);
        bar.removeEventListener('pointercancel', onEnd);
        end(moved);
    };
    bar.addEventListener('pointermove', onMove);
    bar.addEventListener('pointerup', onEnd);
    bar.addEventListener('pointercancel', onEnd);
}

/** How far a hand still on the mouse may move it, in CSS pixels. */
const TREMOR = 5;

/** Whether the pointer moved from a place to another, more than a hand still on it does. */
export function hasMoved(from: PointerPlace, to: PointerPlace): boolean {
    return Math.hypot(to.clientX - from.clientX, to.clientY - from.clientY) >= TREMOR;
}

/** Where the pointer is in the window. */
export type PointerPlace = Pick<PointerEvent, 'clientX' | 'clientY'>;

/** What a press that became a drag moves (`trackPress`). */
export interface PressDrag {
    move: (pointer: PointerEvent) => void;
    /** The button came up there. */
    drop: (pointer: PointerEvent) => void;
    /** It is over, dropped or given up: last, and once. */
    end: () => void;
}

/**
 * Follows a press that may be a click, and leaves it one until it moves: then `start` gives what it
 * drags, or null to leave the press alone. `Esc` gives a drag up, and the click a drag ends with
 * reaches nothing. Returns what stops it all.
 */
export function trackPress(press: PointerEvent, start: () => PressDrag | null): () => void {
    const listening = new AbortController();
    const { signal } = listening;
    let drag: PressDrag | null = null;
    // it is no click any more, even once given up
    let dragged = false;
    const giveUp = () => {
        drag?.end();
        drag = null;
    };
    const stop = () => {
        listening.abort();
        giveUp();
    };
    const onMove = (pointer: PointerEvent) => {
        // it came up where the page does not hear it
        if (pointer.buttons === 0) return stop();
        if (!dragged) {
            if (!hasMoved(press, pointer)) return;
            drag = start();
            if (!drag) return stop();
            dragged = true;
        }
        drag?.move(pointer);
    };
    const onUp = (pointer: PointerEvent) => {
        if (!dragged) return stop();
        window.addEventListener('click', swallow, { capture: true, signal });
        drag?.drop(pointer);
        // after its click, and after what the drop changed shows
        window.setTimeout(stop);
    };
    const onKey = (event: KeyboardEvent) => {
        if (!drag || event.key !== 'Escape') return;
        swallow(event);
        giveUp();
    };
    window.addEventListener('pointermove', onMove, { signal });
    window.addEventListener('pointerup', onUp, { signal });
    window.addEventListener('pointercancel', stop, { signal });
    window.addEventListener('keydown', onKey, { capture: true, signal });
    return stop;
}

function swallow(event: Event) {
    event.preventDefault();
    event.stopPropagation();
}
