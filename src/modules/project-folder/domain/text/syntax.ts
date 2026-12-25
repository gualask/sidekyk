import { lineTextEnd } from '@/shared/format/text-lines';
import type { DiffLine } from '../diff/diff-parser';
import type { DiffSides } from '../diff/sides';
import type { LineColors, SyntaxColors, SyntaxTone } from '../project-folder.types';

/** Lines asked for at once: the backend colors a version whole, then serves it a block at a time. */
export const COLOR_BLOCK = 256;

type Side = keyof DiffSides;

/** What a viewer's lines are colored from: the sides of a file in a project. */
export interface FileSyntax {
    folderId: string;
    sides: DiffSides;
}

/** A block of lines of one side, from its first line. */
export interface ColorBlock {
    side: Side;
    first: number;
}

/** A line's colored parts. */
export type LineSpans = LineColors['spans'];

/** The blocks read, by `blockKey`. */
export type ReadBlocks = ReadonlyMap<string, SyntaxColors>;

export function blockKey({ side, first }: ColorBlock): string {
    return `${side}:${first}`;
}

/**
 * FNV-1a over the UTF-16 units, as the backend hashes each line it colors: a `\r` at its end left
 * out, which a diff may not have though the file does (`core.autocrlf`).
 */
export function lineCheck(text: string): number {
    const end = lineTextEnd(text);
    let hash = 0x811c9dc5;
    for (let index = 0; index < end; index++) {
        hash = Math.imul(hash ^ text.charCodeAt(index), 0x01000193) >>> 0;
    }
    return hash;
}

/** The side a line takes its colors from and its number there; null for a note. */
function lineSource(line: DiffLine): { side: Side; number: number } | null {
    if (line.kind === 'note') return null;
    if (line.kind === 'del') {
        return line.oldNumber === null ? null : { side: 'old', number: line.oldNumber };
    }
    return line.newNumber === null ? null : { side: 'new', number: line.newNumber };
}

/** The block a line falls in, and its place there; null for a note. */
function lineBlock(line: DiffLine): { block: ColorBlock; offset: number } | null {
    const source = lineSource(line);
    if (!source) return null;
    const offset = (source.number - 1) % COLOR_BLOCK;
    return { block: { side: source.side, first: source.number - offset }, offset };
}

/** The blocks these lines fall in, each once, on the sides there are. */
export function blocksOf(lines: Iterable<DiffLine>, sides: DiffSides): ColorBlock[] {
    const blocks = new Map<string, ColorBlock>();
    for (const line of lines) {
        const found = lineBlock(line);
        if (found && sides[found.block.side]) blocks.set(blockKey(found.block), found.block);
    }
    return [...blocks.values()];
}

/** A line's colors from the blocks read, only while its text is the one they were colored for. */
export function lineColors(read: ReadBlocks, line: DiffLine): LineSpans | undefined {
    const found = lineBlock(line);
    const colors = found ? read.get(blockKey(found.block))?.lines[found.offset] : undefined;
    return colors?.check === lineCheck(line.text) ? colors.spans : undefined;
}

/**
 * A part of a line: its tone (null for the text's own color), the match it is in, if any, and
 * whether a wrapped row starts with it.
 */
export interface TextPart {
    text: string;
    tone: SyntaxTone | null;
    /** The index of the match it is in, among the line's. */
    found: number | null;
    breakBefore: boolean;
}

type Range = readonly [start: number, end: number];

/** Where a line of `length` is cut: its ends, its breaks, and the ends of its spans and matches, in order. */
function cutsOf(
    length: number,
    spans: LineSpans,
    found: readonly Range[],
    breaks: readonly number[],
    changed?: Range,
): number[] {
    const cuts = new Set([0, length, ...breaks]);
    if (changed) {
        cuts.add(changed[0]);
        cuts.add(changed[1]);
    }
    for (const [start, end] of [...spans, ...found]) {
        cuts.add(Math.min(start, length));
        cuts.add(Math.min(end, length));
    }
    return [...cuts].sort((a, b) => a - b);
}

/**
 * A line cut where its colors and the matches of the find bar start and end, so a match marks the
 * colored text under it, where its wrapped rows start (`breaks`, see `soft-wrap/wrap.ts`), and at
 * the ends of its `changed` stretch. Every list is in order and without overlaps.
 */
export function textParts(
    text: string,
    spans: LineSpans,
    found: readonly Range[],
    breaks: readonly number[] = [],
    changed?: Range,
): TextPart[] {
    let nextBreak = 0;
    const parts: TextPart[] = [];
    let span = 0;
    let match = 0;
    let start = 0;
    for (const end of cutsOf(text.length, spans, found, breaks, changed)) {
        if (end === start) continue;
        while ((spans[span]?.[1] ?? Number.POSITIVE_INFINITY) <= start) span++;
        while ((found[match]?.[1] ?? Number.POSITIVE_INFINITY) <= start) match++;
        const toned = spans[span];
        const inMatch = found[match];
        const breakBefore = breaks[nextBreak] === start;
        if (breakBefore) nextBreak++;
        parts.push({
            text: text.slice(start, end),
            tone: toned && toned[0] <= start ? toned[2] : null,
            found: inMatch && inMatch[0] <= start ? match : null,
            breakBefore,
        });
        start = end;
    }
    return parts;
}
