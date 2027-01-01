import { defaultRangeExtractor, type Range } from '@tanstack/react-virtual';
import type { RowPlace, TextSelection } from '../../../domain/diff/text-selection';
import { selectedWithin } from './selected-within';

/** The attribute a diff's row is told by in the page, holding its index. */
export const ROW_ATTRIBUTE = 'data-row';
/** The attributes of what a row holds: a line's number and sign, and its text. */
export const GUTTER_ATTRIBUTE = 'data-gutter';
export const TEXT_ATTRIBUTE = 'data-text';

/** The row of a diff a node of the page belongs to; null outside them. */
export function rowOf(node: Node | null): HTMLElement | null {
    const element = node instanceof Element ? node : node?.parentElement;
    return element?.closest<HTMLElement>(`[${ROW_ATTRIBUTE}]`) ?? null;
}

/** Which row of its diff a row is. */
export function indexOf(row: HTMLElement): number {
    return Number(row.getAttribute(ROW_ATTRIBUTE));
}

/**
 * Where a point of the page is in a diff's rows: in a row's text, or at the end of it that is nearer
 * (the gutter is before it). Null outside the rows.
 */
function placeOf(node: Node | null, offset: number): RowPlace | null {
    const row = rowOf(node);
    const text = row?.querySelector(`[${TEXT_ATTRIBUTE}]`);
    if (!node || !row || !text) return null;
    const before = document.createRange();
    before.selectNodeContents(text);
    const side = before.comparePoint(node, offset);
    if (side < 0) before.collapse(true);
    else if (side === 0) before.setEnd(node, offset);
    return { row: indexOf(row), at: before.toString().length };
}

/**
 * The page's selection as text of a diff's rows, when both its ends are in rows within `element`;
 * null otherwise.
 */
export function selectedRows(element: Node | null): TextSelection | null {
    const selection = selectedWithin(element);
    if (!selection) return null;
    const anchor = placeOf(selection.anchorNode, selection.anchorOffset);
    const focus = placeOf(selection.focusNode, selection.focusOffset);
    if (!anchor || !focus) return null;
    const down = anchor.row === focus.row ? anchor.at <= focus.at : anchor.row < focus.row;
    return down ? { start: anchor, end: focus } : { start: focus, end: anchor };
}

/**
 * The rows a virtualized `list` keeps in the page: those on screen, and those of the selection's
 * ends in it. The page would forget where a selection started once that row went, even one just
 * begun (the button down, nothing selected yet) or dragged out of the list for a moment.
 */
export function shownAndSelected(range: Range, list: Node | null): number[] {
    const kept = new Set(defaultRangeExtractor(range));
    const selection = document.getSelection();
    for (const end of [selection?.anchorNode, selection?.focusNode]) {
        const row = end && list?.contains(end) ? rowOf(end) : null;
        const index = row ? indexOf(row) : range.count;
        // the file may have been read again, shorter
        if (index < range.count) kept.add(index);
    }
    return [...kept].sort((a, b) => a - b);
}
