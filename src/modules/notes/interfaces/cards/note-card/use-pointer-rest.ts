import { type PointerEvent, useEffect, useRef } from 'react';
import { hasMoved, type PointerPlace } from '@/shared/ui/pointer-drag';

/** How long the pointer is there before it counts as resting, in milliseconds. */
const REST_MS = 500;

/**
 * Tells (`onRest`) when the pointer has come to an element and been there for a moment, once each
 * time it comes. An element that came under it, dropped there or scrolled, waits for it to move:
 * nothing opens by itself under a pointer left still.
 */
export function usePointerRest(onRest: () => void) {
    // where it came in, until it moved from there
    const came = useRef<PointerPlace | null>(null);
    const waiting = useRef<number | undefined>(undefined);
    useEffect(() => () => window.clearTimeout(waiting.current), []);
    /** Tells nothing until the pointer has left and come again. */
    const stop = () => {
        came.current = null;
        window.clearTimeout(waiting.current);
    };
    return {
        stop,
        /** The element takes these. */
        props: {
            onPointerEnter: ({ clientX, clientY }: PointerEvent) => {
                came.current = { clientX, clientY };
            },
            onPointerMove: (event: PointerEvent) => {
                if (!came.current || !hasMoved(came.current, event)) return;
                came.current = null;
                waiting.current = window.setTimeout(onRest, REST_MS);
            },
            onPointerLeave: stop,
        },
    };
}
