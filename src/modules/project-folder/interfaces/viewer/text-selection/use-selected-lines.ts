import { type RefObject, useEffect, useState } from 'react';
import { splitLines } from '@/shared/format/text-lines';
import { selectedSpan } from '../../../domain/diff/text-selection';
import { selectedRows } from './selected-rows';
import { selectedWithin } from './selected-within';

/**
 * How many lines are selected wholly in `box` (the viewer): the rows of a diff or a file's text,
 * on screen or not, or the lines a preview's text takes. A selection ending at the start of a
 * line, as selecting whole lines does, leaves that one out.
 */
function linesSelectedIn(box: HTMLElement | null): number {
    const rows = selectedRows(box);
    if (rows) {
        const { first, last } = selectedSpan(rows);
        return last - first + 1;
    }
    return splitLines(selectedWithin(box)?.toString() ?? '').length;
}

/** `linesSelectedIn` as the selection changes. Only the selection's own event, no timer. */
export function useSelectedLines(box: RefObject<HTMLElement | null> | null): number {
    const [lines, setLines] = useState(0);
    useEffect(() => {
        if (!box) return;
        const count = () => setLines(linesSelectedIn(box.current));
        document.addEventListener('selectionchange', count);
        return () => document.removeEventListener('selectionchange', count);
    }, [box]);
    return lines;
}
