/**
 * How long a card is held over another to go into it, in milliseconds: passing over it is shorter.
 */
export const HOLD_MS = 333;

/**
 * Tells a card held over from one passed over. `onHeld` once the same one has been under the
 * pointer for long enough, which nothing else tells while the pointer is still.
 */
export function holding(onHeld: () => void) {
    let over: string | null = null;
    let held = false;
    let timer = 0;
    const stop = () => window.clearTimeout(timer);
    return {
        /** What is under the pointer by now, null for none; whether it has been for long enough. */
        over: (card: string | null): boolean => {
            if (card === over) return held;
            stop();
            over = card;
            held = false;
            if (card !== null) {
                timer = window.setTimeout(() => {
                    held = true;
                    onHeld();
                }, HOLD_MS);
            }
            return false;
        },
        stop,
    };
}
