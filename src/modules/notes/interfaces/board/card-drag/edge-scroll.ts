import type { Point } from './landing';

/** How near an edge the pointer scrolls what it is over, in CSS pixels. */
const EDGE = 40;
/** How fast it goes at the edge, in pixels per millisecond. */
const SPEED = 1;

/**
 * Scrolls the board sideways, and up or down the cards under the one dragged, in `scroller`, for
 * `ms`, as the pointer nears their edges; whether anything moved.
 */
export function scrollAtEdges(
    board: HTMLElement,
    scroller: HTMLElement | null,
    { x, y }: Point,
    ms: number,
): boolean {
    const across = board.getBoundingClientRect();
    const sideways = scrolls(board, 'scrollLeft', edgeStep(x, across.left, across.right, ms));
    if (!scroller) return sideways;
    const { top, bottom } = scroller.getBoundingClientRect();
    return scrolls(scroller, 'scrollTop', edgeStep(y, top, bottom, ms)) || sideways;
}

/**
 * How far a side from `start` to `end` scrolls in `ms` with the pointer at `at`: back near its
 * start, on near its end, faster and faster toward the edge and past it as at it; at least a
 * pixel, since a scroll may keep no part of one.
 */
export function edgeStep(at: number, start: number, end: number, ms: number): number {
    const back = start + EDGE - at;
    const on = at - (end - EDGE);
    const near = Math.max(back, on) / EDGE;
    if (near <= 0) return 0;
    const step = Math.ceil(SPEED * Math.min(near, 1) ** 2 * ms);
    return back > on ? -step : step;
}

function scrolls(element: HTMLElement, side: 'scrollLeft' | 'scrollTop', step: number): boolean {
    if (step === 0) return false;
    const before = element[side];
    element[side] = before + step;
    return element[side] !== before;
}
