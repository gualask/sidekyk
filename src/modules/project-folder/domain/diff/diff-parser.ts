import { splitLines } from '@/shared/format/text-lines';

import { MAX_PAIRED_LENGTH } from './changed-range';

type DiffLineKind = 'context' | 'add' | 'del' | 'note';

export type LineEnd = 'crlf' | 'lf' | 'none';

export interface DiffLine {
    /** Position inside the hunk. Hunks never change once parsed, so it is a stable identity. */
    id: number;
    kind: DiffLineKind;
    text: string;
    oldNumber: number | null;
    newNumber: number | null;
    /**
     * A removed line, or the added line it pairs with, that differs from the other only in
     * whitespace or line ending (`pairReplacements`): its line end, `none` on a file's last line
     * without one.
     */
    formatting?: LineEnd;
    /** The opposite line of a short replacement, for a mounted row to compare. */
    pairedText?: string;
}

export interface DiffHunk {
    /** The `@@ … @@` line as git printed it. */
    header: string;
    oldStart: number;
    oldLines: number;
    newStart: number;
    newLines: number;
    /** The enclosing function or section git names after the header, if any. */
    section: string;
    lines: DiffLine[];
}

export interface ParsedDiff {
    binary: boolean;
    hunks: DiffHunk[];
    /** The lines added and removed. */
    changedLines: number;
    /** Of those, the ones that differ only in formatting (`formatting`). */
    formattingLines: number;
}

/**
 * `@@ -1,3 +1,4 @@ fn`, or `@@@ -1,3 -1,3 +1,4 @@@` for a combined (conflict) diff. What git names
 * after it is the file's text, which may hold a character `.` stops at (a lone `\r`).
 */
const HUNK_HEADER = /^(@{2,}) (.+?) \1(?: (.*))?$/s;

function parseRange(range: string): { start: number; lines: number } {
    const [start = '0', lines = '1'] = range.slice(1).split(',');
    return { start: Number(start), lines: Number(lines) };
}

function lineKind(prefix: string): DiffLineKind {
    if (prefix.includes('+')) return 'add';
    if (prefix.includes('-')) return 'del';
    return 'context';
}

/** Whitespace as `git diff -w` takes it: space, tab, line feed, vertical tab, form feed, CR. */
function isSpace(code: number): boolean {
    return code === 32 || (code >= 9 && code <= 13);
}

/** Whether two lines are the same once all their whitespace is left out, without copying them. */
export function sameButWhitespace(a: string, b: string): boolean {
    let i = 0;
    let j = 0;
    for (;;) {
        while (i < a.length && isSpace(a.charCodeAt(i))) i += 1;
        while (j < b.length && isSpace(b.charCodeAt(j))) j += 1;
        if (i === a.length || j === b.length) return i === a.length && j === b.length;
        if (a.charCodeAt(i) !== b.charCodeAt(j)) return false;
        i += 1;
        j += 1;
    }
}

/**
 * The lines of `kind` from `index` on, by index into `into`, with a side's `\ No newline at end
 * of file` note among them; returns the index past them.
 */
function takeRun(
    lines: readonly DiffLine[],
    index: number,
    kind: 'add' | 'del',
    into: number[],
): number {
    let at = index;
    for (; at < lines.length; at += 1) {
        const line = lines[at] as DiffLine;
        if (line.kind === kind) into.push(at);
        else if (line.kind !== 'note') break;
    }
    return at;
}

/** How the line at `index` ends: a note after it says it has no line end. */
function lineEnd(lines: readonly DiffLine[], index: number): LineEnd {
    if (lines[index + 1]?.kind === 'note') return 'none';
    return lines[index]?.text.endsWith('\r') ? 'crlf' : 'lf';
}

/**
 * Pairs the replaced lines, and returns how many differ only in formatting: in each block of
 * removed then added lines of equal counts, the n-th removed with the n-th added (`pairBlock`).
 * Blocks of unequal counts are left alone, as lines moved or rewritten: pairing them would guess.
 */
function pairReplacements(lines: readonly DiffLine[]): number {
    let marked = 0;
    let index = 0;
    const removed: number[] = [];
    const added: number[] = [];
    while (index < lines.length) {
        if (lines[index]?.kind !== 'del') {
            index += 1;
            continue;
        }
        removed.length = 0;
        added.length = 0;
        index = takeRun(lines, takeRun(lines, index, 'del', removed), 'add', added);
        if (removed.length === added.length) marked += pairBlock(lines, removed, added);
    }
    return marked;
}

/**
 * Pairs each n-th removed line with the n-th added: marked when they differ only in whitespace,
 * and counted; otherwise given each other's text (`pairTexts`).
 */
function pairBlock(lines: readonly DiffLine[], removed: number[], added: number[]): number {
    let marked = 0;
    for (let n = 0; n < removed.length; n++) {
        const was = removed[n] as number;
        const now = added[n] as number;
        const old = lines[was] as DiffLine;
        const line = lines[now] as DiffLine;
        if (!sameButWhitespace(old.text, line.text)) {
            pairTexts(old, line);
            continue;
        }
        old.formatting = lineEnd(lines, was);
        line.formatting = lineEnd(lines, now);
        marked += 2;
    }
    return marked;
}

/** Gives each of two short lines the other's text, which a mounted row compares. */
function pairTexts(old: DiffLine, line: DiffLine) {
    if (old.text.length > MAX_PAIRED_LENGTH || line.text.length > MAX_PAIRED_LENGTH) return;
    old.pairedText = line.text;
    line.pairedText = old.text;
}

/** A hunk being read: its prefix columns, one per parent, and its next line's number on each side. */
interface OpenHunk {
    hunk: DiffHunk;
    parents: number;
    oldNumber: number;
    newNumber: number;
}

/** A hunk from its header (`@@`, or one `@` more per parent past the first of a combined diff). */
function openHunk(line: string, header: RegExpExecArray): OpenHunk {
    const [, ats = '@@', ranges = '', section = ''] = header;
    const parts = ranges.split(' ');
    const oldRange = parseRange(parts.find((p) => p.startsWith('-')) ?? '-0,0');
    const newRange = parseRange(parts.find((p) => p.startsWith('+')) ?? '+0,0');
    const hunk: DiffHunk = {
        header: line,
        oldStart: oldRange.start,
        oldLines: oldRange.lines,
        newStart: newRange.start,
        newLines: newRange.lines,
        section,
        lines: [],
    };
    return {
        hunk,
        parents: ats.length - 1,
        oldNumber: oldRange.start,
        newNumber: newRange.start,
    };
}

/** Whether a header line before the first hunk says the file is binary. */
function isBinaryNotice(line: string): boolean {
    return line.startsWith('Binary files ') || line === 'GIT binary patch';
}

/** A `\ No newline at end of file` note, at `id` in its hunk: on neither side. */
function noteLine(id: number, text: string): DiffLine {
    return { id, kind: 'note', text, oldNumber: null, newNumber: null };
}

/**
 * A line added, removed or kept, at `id` in its hunk, after its prefix columns; its numbers on the
 * sides it is on. A combined diff's lines have only their new side's.
 */
function contentLine(
    id: number,
    line: string,
    { parents, oldNumber, newNumber }: OpenHunk,
): DiffLine {
    const kind = lineKind(line.slice(0, parents));
    const combined = parents > 1;
    return {
        id,
        kind,
        text: line.slice(parents),
        oldNumber: kind === 'add' || combined ? null : oldNumber,
        newNumber: kind === 'del' ? null : newNumber,
    };
}

/** Reads the next line of a hunk; whether it was added or removed. */
function readLine(open: OpenHunk, line: string): boolean {
    const { lines } = open.hunk;
    if (line.startsWith('\\')) {
        lines.push(noteLine(lines.length, line));
        return false;
    }
    const entry = contentLine(lines.length, line, open);
    lines.push(entry);
    if (entry.kind !== 'add') open.oldNumber += 1;
    if (entry.kind !== 'del') open.newNumber += 1;
    return entry.kind !== 'context';
}

/**
 * Parses the unified diff of one file. Headers before the first hunk are skipped, so prefix
 * settings such as `diff.noprefix` do not matter. A file that became a link, or a link a file, has
 * two sections, the old one's removal and the new one's addition: both are read. A combined diff
 * has one prefix column per parent and no single old side, so its lines carry only new-side
 * numbers.
 */
export function parseUnifiedDiff(text: string): ParsedDiff {
    const hunks: DiffHunk[] = [];
    let binary = false;
    let combined = false;
    let changedLines = 0;
    let section: string | null = null;
    // none in a section's headers, before its first hunk
    let open: OpenHunk | null = null;

    for (const line of splitLines(text)) {
        // no line of a hunk starts so: a section of the file, or another file's, left out
        const opensSection = line.startsWith('diff --');
        if (opensSection && section !== null && line !== section) break;
        if (opensSection) {
            section = line;
            open = null;
            continue;
        }

        const header = HUNK_HEADER.exec(line);
        if (header) {
            open = openHunk(line, header);
            hunks.push(open.hunk);
            combined = open.parents > 1;
            continue;
        }

        if (!open) {
            binary = binary || isBinaryNotice(line);
            continue;
        }
        if (readLine(open, line)) changedLines += 1;
    }

    // a combined diff's lines have a side per parent: no pair to compare
    let formattingLines = 0;
    if (!combined) for (const hunk of hunks) formattingLines += pairReplacements(hunk.lines);
    return { binary, hunks, changedLines, formattingLines };
}
