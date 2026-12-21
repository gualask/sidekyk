import { type RefObject, useCallback, useEffect, useState } from 'react';

/** Which ends of a row scrolled sideways hide something. */
export interface HiddenEnds {
    before: boolean;
    after: boolean;
}

/**
 * Which ends of `strip`, a row that scrolls sideways, hide some of `row`, what it holds: measured
 * as either resizes (the window, a chip renamed) and as `measure` says (`onScroll`), with no
 * timer. Its scroll position may be a fraction of a pixel on a dense display: under one is none.
 */
export function useHiddenEnds(
    strip: RefObject<HTMLElement | null>,
    row: RefObject<HTMLElement | null>,
) {
    const [ends, setEnds] = useState<HiddenEnds>({ before: false, after: false });
    const measure = useCallback(() => {
        const box = strip.current;
        if (!box) return;
        const before = box.scrollLeft >= 1;
        const after = box.scrollLeft + box.clientWidth <= box.scrollWidth - 1;
        setEnds((current) =>
            current.before === before && current.after === after ? current : { before, after },
        );
    }, [strip]);
    useEffect(() => {
        const observer = new ResizeObserver(measure);
        for (const element of [strip.current, row.current]) {
            if (element) observer.observe(element);
        }
        return () => observer.disconnect();
    }, [strip, row, measure]);
    return { ...ends, measure };
}
