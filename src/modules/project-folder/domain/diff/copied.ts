import { fillCopyTemplate } from '@/shared/copy/copy-template';
import type { Translator } from '@/shared/i18n';
import type { DiffHunk, DiffLine } from './diff-parser';
import type { DiffRow } from './diff-rows';
import { selectedSpan, selectedText, type TextSelection } from './text-selection';

/** The file a copy comes from, as `{row}` names it. */
export interface CopySource {
    path: string;
    /** The path before a rename: where removed lines were. */
    origPath: string | null;
    /** The commit shown (its short hash), whose version the line numbers are of; null for the working tree. */
    commit: string | null;
}

/** What a copy from a diff is made of, before the user's template puts it on the clipboard. */
export interface Copied {
    /**
     * Where the text is: `src/cart.ts:14`, `src/cart.ts:12-15`; `(removed)` for lines that are
     * only removed, and the commit when the diff is a commit's (`(a1b2c3d)`).
     */
    row: string;
    text: string;
    /** The lines alone, as a confirmation names them: `14`, `12-15`; empty with none. */
    lines: string;
}

const PREFIX: Record<DiffLine['kind'], string> = { context: ' ', add: '+', del: '-', note: '' };

function lineRange(start: number, count: number): string {
    return count <= 1 ? `${start}` : `${start}-${start + count - 1}`;
}

/** Lines `first` to `last` of a side, numbered as git numbers them. */
function span(numbers: readonly number[]): string {
    const first = numbers[0] ?? 0;
    return lineRange(first, (numbers.at(-1) ?? first) - first + 1);
}

/** `{row}` for lines of the new side, or for lines that were only removed. */
function located(
    source: CopySource,
    lines: string,
    removed: boolean,
    { t }: Translator,
): Copied['row'] {
    const path = removed ? (source.origPath ?? source.path) : source.path;
    const where = lines ? `${path}:${lines}` : path;
    if (removed) {
        const commit = source.commit;
        return `${where} (${commit ? t('copy.removedIn', { commit }) : t('copy.removed')})`;
    }
    return source.commit ? `${where} (${source.commit})` : where;
}

/**
 * Where lines sit, on the new side; lines that are only removed have no new side, so they point
 * at the old one instead.
 */
function placed(
    source: CopySource,
    lines: readonly DiffLine[],
    i18n: Translator,
): Pick<Copied, 'row' | 'lines'> {
    const now = lines.flatMap((line) => (line.newNumber === null ? [] : [line.newNumber]));
    if (now.length > 0) return { row: located(source, span(now), false, i18n), lines: span(now) };
    const old = lines.flatMap((line) => (line.oldNumber === null ? [] : [line.oldNumber]));
    if (old.length > 0) return { row: located(source, span(old), true, i18n), lines: span(old) };
    return { row: located(source, '', false, i18n), lines: '' };
}

/** A hunk: where it sits, and its lines with their `+` and `-`. */
export function hunkCopied(source: CopySource, hunk: DiffHunk, i18n: Translator): Copied {
    const removed = hunk.newLines === 0;
    const lines = removed
        ? lineRange(hunk.oldStart, hunk.oldLines)
        : lineRange(hunk.newStart, hunk.newLines);
    const text = hunk.lines.map((line) => `${PREFIX[line.kind]}${line.text}`).join('\n');
    return { row: located(source, lines, removed, i18n), text, lines };
}

/** One line: where it is, and its text as in the file. */
export function lineCopied(source: CopySource, line: DiffLine, i18n: Translator): Copied {
    return { ...placed(source, [line], i18n), text: line.text };
}

/** Text selected in a diff's rows, exactly, and the lines it spans. */
export function selectionCopied(
    source: CopySource,
    rows: readonly DiffRow[],
    selection: TextSelection,
    i18n: Translator,
): Copied {
    const { first, last } = selectedSpan(selection);
    const lines = rows
        .slice(first, last + 1)
        .flatMap((row): DiffLine[] => (row.kind === 'line' ? [row.line] : []));
    return { ...placed(source, lines, i18n), text: selectedText(rows, selection) };
}

/** The confirmation of a copy, naming what it took: "Copied line 14", "Copied lines 13–17". */
export function copiedLabel({ lines }: Copied, { t }: Translator): string {
    return lines.includes('-')
        ? t('copy.copiedLines', { lines: lines.replace('-', '–') })
        : t('copy.copiedLine', { lines });
}

/** Through the user's template. */
export function copiedText(template: string, copied: Copied): string {
    return fillCopyTemplate(template, copied);
}

/** Every hunk of a file through the template, one after the other. */
export function fileText(
    template: string,
    source: CopySource,
    hunks: readonly DiffHunk[],
    i18n: Translator,
): string {
    return hunks.map((hunk) => copiedText(template, hunkCopied(source, hunk, i18n))).join('\n\n');
}
