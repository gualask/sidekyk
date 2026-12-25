import type { DiffRow } from './diff-rows';

/** A place in a diff's rows: a row, by its index, and how far into its text (UTF-16). */
export interface RowPlace {
    row: number;
    at: number;
}

/** Text selected in a diff's rows, from one place to one after it. */
export interface TextSelection {
    start: RowPlace;
    end: RowPlace;
}

/** What a row shows: a line's text, or a hunk's header. */
function rowText(row: DiffRow): string {
    return row.kind === 'hunk' ? row.hunk.header : row.line.text;
}

/**
 * The text selected, a line per row. From the rows and not from the page, which has only those on
 * screen, and an empty line as a box without text.
 */
export function selectedText(rows: readonly DiffRow[], { start, end }: TextSelection): string {
    const last = end.row - start.row;
    return rows
        .slice(start.row, end.row + 1)
        .map(rowText)
        .map((text, index) =>
            text.slice(index === 0 ? start.at : 0, index === last ? end.at : undefined),
        )
        .join('\n');
}

/**
 * The rows selected: one whose start ends the selection has none of it, as when whole lines are
 * selected.
 */
export function selectedSpan({ start, end }: TextSelection): { first: number; last: number } {
    const last = end.at === 0 && end.row > start.row ? end.row - 1 : end.row;
    return { first: start.row, last };
}

/** Whether two selections have the same ends. */
export function sameSelection(a: TextSelection, b: TextSelection | null): boolean {
    const same = (one: RowPlace, other: RowPlace) => one.row === other.row && one.at === other.at;
    return b !== null && same(a.start, b.start) && same(a.end, b.end);
}
