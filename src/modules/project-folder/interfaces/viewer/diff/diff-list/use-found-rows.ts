import { useEffect, useEffectEvent, useMemo } from 'react';
import type { FindMatch } from '../../../../domain/text/find';
import type { LineWrapper } from '../../../../domain/text/soft-wrap/wrap';
import { type Box, type DiffLayout, lineRowBox, shownWhole } from '../diff-layout';
import type { LineFound } from './DiffRows';

/** The matches of the text looked for. */
export interface FoundText {
    matches: readonly FindMatch[];
    /** The index of the match being read. */
    current: number;
    /** The match the user went to last, a new object each time. */
    goneTo: FindMatch | null;
}

/**
 * The text looked for, row by row (`LineFound` of a row's index), and the match gone to brought
 * on screen, centred when it is off screen or under the find bar: the row of a wrapped line it is
 * on. Only as the user goes to it: the file read again, or a list laid out again (a sidebar
 * dragged), does not scroll back.
 */
export function useFoundRows({
    found,
    scrollElement,
    layout,
    topSpace,
    wrapper,
}: {
    found: FoundText | null;
    scrollElement: HTMLDivElement;
    layout: DiffLayout;
    /** Room above the first row, in pixels, which the find bar covers. */
    topSpace: number;
    wrapper: LineWrapper | null;
}): (index: number) => LineFound | undefined {
    const foundRows = useMemo(() => rangesByRow(found?.matches ?? []), [found?.matches]);
    const currentMatch = found ? found.matches[found.current] : undefined;
    const bringToView = useEffectEvent((match: FindMatch) => {
        // in the list's offsets the screen starts `topSpace` above `scrollTop`, and the bar covers
        // that band
        const { scrollTop, clientHeight } = scrollElement;
        const shown = clientHeight - topSpace;
        const box = matchBox(layout, wrapper, match);
        if (shownWhole(box, scrollTop, scrollTop + shown)) return;
        scrollElement.scrollTop = box.top + box.height / 2 - shown / 2;
    });
    const goneTo = found?.goneTo;
    useEffect(() => {
        if (goneTo) bringToView(goneTo);
    }, [goneTo]);
    return (index) => {
        const ranges = foundRows.get(index);
        return ranges && { ranges, current: currentIn(ranges, index, currentMatch) };
    };
}

/** Where a match is in the list: in the line's row it starts on, when the line wraps. */
function matchBox(layout: DiffLayout, wrapper: LineWrapper | null, match: FindMatch): Box {
    const breaks = wrapper?.breaksOf(match.row).breaks ?? [];
    return lineRowBox(layout, match.row, breaks.filter((at) => at <= match.start).length);
}

/** Which of the ranges of row `row` is the match being read; null when it is on another row. */
function currentIn(
    ranges: LineFound['ranges'],
    row: number,
    match: FindMatch | undefined,
): number | null {
    return match?.row === row ? ranges.findIndex(([start]) => start === match.start) : null;
}

/** The matches' ranges, by the row they are on. */
function rangesByRow(matches: readonly FindMatch[]): Map<number, [number, number][]> {
    const byRow = new Map<number, [number, number][]>();
    for (const { row, start, end } of matches) {
        const ranges = byRow.get(row) ?? [];
        ranges.push([start, end]);
        byRow.set(row, ranges);
    }
    return byRow;
}
