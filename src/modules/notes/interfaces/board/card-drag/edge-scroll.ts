import type { Point, Under } from './landing';

/** How near an edge the pointer scrolls what it is over, in CSS pixels. */
const EDGE = 40;
/** How fast it goes at the edge, in pixels per millisecond. */
const SPEED = 1;

/**
 * Scrolls what is under the pointer, sideways and up or down, for `ms`, as it nears their edges;
 * whether anything moved.
 */
export function scrollAtEdges({ sides, scroller }: Under, { x, y }: Point, ms: number): boolean {
    const wide = sides?.getBoundingClientRect();
    const tall = scroller?.getBoundingClientRect();
    const across = wide ? edgeStep(x, wide.left, wide.right, ms) : 0;
    const down = tall ? edgeStep(y, tall.top, tall.bottom, ms) : 0;
    const sideways = scrolls(sides, 'scrollLeft', across);
    return scrolls(scroller, 'scrollTop', down) || sideways;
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

function scrolls(
    element: HTMLElement | null,
    side: 'scrollLeft' | 'scrollTop',
    step: number,
): boolean {
    if (!element || step === 0) return false;
    const before = element[side];
    element[side] = before + step;
    return element[side] !== before;
}
