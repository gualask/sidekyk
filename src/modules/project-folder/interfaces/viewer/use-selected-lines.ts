import { type RefObject, useEffect, useState } from 'react';
import { splitLines } from '@/shared/format/text-lines';
import { selectedWithin } from './selected-within';

/**
 * How many lines the text selected in `box` (the viewer) holds, as the selection changes; 0 with
 * none wholly there (`selectedWithin`). A selection ending at the start of a line, as selecting
 * whole lines does, leaves that one out. Only the selection's own event, no timer.
 */
export function useSelectedLines(box: RefObject<HTMLElement | null> | null): number {
    const [lines, setLines] = useState(0);
    useEffect(() => {
        if (!box) return;
        const count = () => {
            const selection = selectedWithin(box.current);
            setLines(selection ? splitLines(selection.toString()).length : 0);
        };
        document.addEventListener('selectionchange', count);
        return () => document.removeEventListener('selectionchange', count);
    }, [box]);
    return lines;
}
