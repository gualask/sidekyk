/** Where a card open whole goes in the window, in pixels, and the room it leaves in its column. */
export interface WholeBox {
    top: number;
    left: number;
    width: number;
    /** What is taller scrolls inside. */
    maxHeight: number;
    /** The card's height at rest. */
    room: number;
}

/** The room between a card open whole and the window's top and bottom. */
const EDGE = 8;

/**
 * Where a card opens whole from where it is at rest, with `hidden` pixels of its text to show: in
 * the same place and as wide, moved up as far as it needs to stay in the window.
 */
export function wholeBox(
    rest: { top: number; left: number; width: number; height: number },
    hidden: number,
    windowHeight: number,
): WholeBox {
    const lowest = windowHeight - EDGE - (rest.height + hidden);
    const top = Math.max(EDGE, Math.min(rest.top, lowest));
    return {
        top,
        left: rest.left,
        width: rest.width,
        maxHeight: windowHeight - EDGE - top,
        room: rest.height,
    };
}
