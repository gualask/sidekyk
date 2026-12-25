import { splitLines } from '@/shared/format/text-lines';
import { lineWidth, TAB_SIZE } from '../text/soft-wrap/glyphs';
import type { DiffHunk, DiffLine } from './diff-parser';
import type { WholeFile } from './whole-file';

/**
 * The diff as one flat list, so only the rows on screen are rendered: each hunk's header then its
 * lines, or the whole file's lines alone. `hunkIndex` is -1 for a line outside every hunk.
 */
export type DiffRow =
    | { kind: 'hunk'; hunk: DiffHunk; hunkIndex: number }
    | { kind: 'line'; line: DiffLine; hunkIndex: number };

/** The changed lines, under their hunks' headers. */
export function diffRows(hunks: readonly DiffHunk[]): DiffRow[] {
    const rows: DiffRow[] = [];
    hunks.forEach((hunk, hunkIndex) => {
        rows.push({ kind: 'hunk', hunk, hunkIndex });
        for (const line of hunk.lines) rows.push({ kind: 'line', line, hunkIndex });
    });
    return rows;
}

/** Every line of the file, each with its hunk: no header, the hunks are only marked. */
export function wholeFileRows({ lines, hunkOf }: WholeFile): DiffRow[] {
    return lines.map((line, index) => ({ kind: 'line', line, hunkIndex: hunkOf[index] ?? -1 }));
}

/** The columns the label after a formatting-only line's text takes (`DiffLineRow`). */
const LINE_END_COLUMNS = 6;

/** The widest of these lines, or `widest` if none is wider, in monospace columns. */
function widestOf(lines: readonly DiffLine[], widest = 0): number {
    let found = widest;
    for (const line of lines) {
        const label = line.formatting ? LINE_END_COLUMNS : 0;
        // most lines are short: skip the tab-aware count when it cannot win
        if (line.text.length * TAB_SIZE + label > found) {
            found = Math.max(found, lineWidth(line.text) + label);
        }
    }
    return found;
}

/**
 * The widest line or hunk header, in monospace columns. Rows are positioned absolutely, so the
 * list sets its own width from this instead of growing with its content.
 */
export function widestLine(hunks: readonly DiffHunk[]): number {
    let widest = 0;
    for (const hunk of hunks)
        widest = widestOf(hunk.lines, Math.max(widest, lineWidth(hunk.header)));
    return widest;
}

/** A file's text as lines of a diff that changes none, numbered from 1, for the same viewer. */
export function textLines(text: string): DiffLine[] {
    return splitLines(text).map((line, index) => ({
        id: index,
        kind: 'context',
        text: line,
        oldNumber: index + 1,
        newNumber: index + 1,
    }));
}

/** A file's lines as rows outside every hunk, with the widest of them. */
export function textRows(lines: readonly DiffLine[]): { rows: DiffRow[]; widest: number } {
    return {
        rows: lines.map((line) => ({ kind: 'line', line, hunkIndex: -1 })),
        widest: widestOf(lines),
    };
}

/**
 * The number in the file now of the line a row shows; null for none: a hunk's header, a removed
 * line, a note, no row.
 */
export function numberNow(row: DiffRow | undefined): number | null {
    return row?.kind === 'line' ? row.line.newNumber : null;
}

/** The first row at or past a line of the file as it is now; null when the file is shorter now. */
export function rowOfLine(rows: readonly DiffRow[], line: number): number | null {
    const at = rows.findIndex((row) => (numberNow(row) ?? 0) >= line);
    return at < 0 ? null : at;
}

/**
 * The rows that hold a file's lines `first` to `last` as it is now, from the first at or past
 * `first` to the last at or before `last`: lines a note names. Null when none of them is in the
 * rows (the file is shorter now).
 */
export function rowsOfLines(
    rows: readonly DiffRow[],
    { first, last }: { first: number; last: number },
): { first: number; last: number } | null {
    const start = rowOfLine(rows, first);
    const end = rows.findLastIndex((row) => (numberNow(row) ?? last + 1) <= last);
    return start === null || end < start ? null : { first: start, last: end };
}
