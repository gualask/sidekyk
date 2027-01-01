import { useVirtualizer, type VirtualItem } from '@tanstack/react-virtual';
import { type RefObject, useEffect, useRef } from 'react';
import { useSyntaxColors } from '../../../../application/queries/syntax-colors';
import type { CopySource } from '../../../../domain/diff/copied';
import type { DiffHunk, DiffLine } from '../../../../domain/diff/diff-parser';
import type { DiffRow } from '../../../../domain/diff/diff-rows';
import type { LineWrapper } from '../../../../domain/text/soft-wrap/wrap';
import { blocksOf, type FileSyntax } from '../../../../domain/text/syntax';
import { ROW_ATTRIBUTE, shownAndSelected } from '../../text-selection/selected-rows';
import {
    CODE_TEXT,
    type DiffLayout,
    heightOf,
    hunksBetween,
    LINE_CHROME_WIDTH,
    openingOffset,
    type Span,
} from '../diff-layout';
import { CopyFlash, HoveredTarget, HunkBrackets, MarkedRows } from './DiffOverlays';
import { DiffLineRow, HunkHeaderRow } from './DiffRows';
import { type FoundText, useFoundRows } from './use-found-rows';
import { type HunkReader, useHunkReader } from './use-hunk-reader';
import { useRowCopy } from './use-row-copy';
import { useScrollKept } from './use-scroll-kept';

/** The rows drawn past each end of the screen. */
const OVERSCAN = 30;

/**
 * A diff's rows as one virtualized list, the same in both views: only the rows on screen are in
 * the DOM. Everything copies with a click, through the user's template: a line, or a hunk from
 * its lines' numbers or its header; text selected with the mouse copies itself, exactly, when
 * the button comes up. What a click would copy lights up under the pointer, and once copied
 * flashes and says what it was at its top right.
 *
 * It opens on hunk `openOn` (the first if null, counted from the end if negative), `linesAbove`
 * lines above it; `reader` tells which hunk is being read meanwhile, as many lines below the top,
 * for the other view to open on, and steps to the next or previous one (`n`/`p`).
 * `found` marks the text looked for, and brings the match gone to on screen. `topSpace` leaves
 * room above the first row, under the find bar floating over the list, as VS Code does. The lines
 * on screen take the colors of `syntax`, read a block at a time; `onTooLarge` says when a version
 * is too large to color. With `wrapper`, long lines wrap where it says, as `layout` placed them.
 */
export function DiffList({
    source,
    rows,
    layout,
    hunks,
    widest,
    scrollElement,
    openOn,
    openOnRow,
    marked,
    linesAbove,
    reader,
    current,
    onCurrent,
    found,
    topSpace,
    syntax,
    onTooLarge,
    wrapper,
}: {
    source: CopySource;
    rows: readonly DiffRow[];
    /** Where the rows are (`diffLayout`), which the viewer's map shares. */
    layout: DiffLayout;
    hunks: readonly DiffHunk[];
    /** The widest line, in monospace columns. */
    widest: number;
    scrollElement: HTMLDivElement;
    openOn: number | null;
    /** A row to open on instead, at the top: a file's line its preview was read at. */
    openOnRow: number | null;
    /** Rows marked, as long as they are asked for: the lines a note names. */
    marked: Span | null;
    linesAbove: number;
    reader: RefObject<HunkReader | null>;
    /** The hunk gone to (`n`/`p`, the map, the one opened on): where the next step starts. */
    current: number | null;
    onCurrent: (hunk: number) => void;
    found: FoundText | null;
    /** Room above the first row, in pixels: none without the find bar. */
    topSpace: number;
    syntax: FileSyntax;
    onTooLarge: (tooLarge: boolean) => void;
    /** Where long lines wrap; null while they scroll sideways. */
    wrapper: LineWrapper | null;
}) {
    const listRef = useRef<HTMLDivElement>(null);
    const virtualizer = useVirtualizer({
        count: rows.length,
        getScrollElement: () => scrollElement,
        estimateSize: (index) => heightOf(layout, index),
        overscan: OVERSCAN,
        rangeExtractor: (range) => shownAndSelected(range, listRef.current),
        // the rows start below the room left above them
        scrollMargin: topSpace,
        // read once, when the list first shows: a refresh of the same file keeps the scroll
        initialOffset: () =>
            openOnRow === null
                ? openingOffset(layout, openOn, linesAbove)
                : (layout.starts[openOnRow] ?? 0),
    });
    useHunkReader({
        reader,
        scrollElement,
        layout,
        rows,
        linesAbove,
        topSpace,
        current,
        onCurrent,
    });
    useScrollKept({ scrollElement, layout, rows, topSpace, virtualizer });
    const lineFound = useFoundRows({ found, scrollElement, layout, topSpace, wrapper });
    const { copied, flash, copyTarget, hovered, copySelection } = useRowCopy({
        listRef,
        scrollElement,
        source,
        rows,
        hunks,
        layout,
    });

    const items = virtualizer.getVirtualItems();
    const colorsOf = useShownColors(items, rows, syntax, onTooLarge);
    const { startIndex, endIndex } = virtualizer.range ?? { startIndex: 0, endIndex: -1 };
    const brackets = hunksBetween(layout, rows, startIndex - OVERSCAN, endIndex + OVERSCAN);

    // wrapped, the rows are as wide as the list; otherwise as the widest line
    const minWidth = wrapper ? undefined : `calc(${LINE_CHROME_WIDTH}px + ${widest}ch)`;
    return (
        <>
            {topSpace > 0 ? (
                <div aria-hidden className="bg-ui-surface" style={{ height: topSpace, minWidth }} />
            ) : null}
            <div
                ref={listRef}
                onCopy={copySelection}
                className={`relative border-b border-ui-border bg-ui-surface ${CODE_TEXT}`}
                style={{
                    height: layout.total,
                    minWidth,
                }}
            >
                {items.map((item) => {
                    const row = rows[item.index];
                    if (!row) return null;
                    return (
                        <div
                            key={item.key}
                            {...{ [ROW_ATTRIBUTE]: item.index }}
                            className="absolute top-0 left-0 w-full"
                            style={{ transform: `translateY(${item.start - topSpace}px)` }}
                        >
                            {row.kind === 'hunk' ? (
                                <HunkHeaderRow
                                    hunk={row.hunk}
                                    first={row.hunkIndex === 0}
                                    onCopy={() => copyTarget({ kind: 'hunk', hunk: row.hunkIndex })}
                                />
                            ) : (
                                <DiffLineRow
                                    line={row.line}
                                    colors={colorsOf(row.line)}
                                    found={lineFound(item.index)}
                                    wrap={wrapper?.breaksOf(item.index)}
                                />
                            )}
                        </div>
                    );
                })}
                <HunkBrackets layout={layout} brackets={brackets} hovered={hovered} />
                {marked ? <MarkedRows layout={layout} span={marked} /> : null}
                {hovered ? <HoveredTarget layout={layout} target={hovered} /> : null}
                <CopyFlash layout={layout} copied={copied} flash={flash} />
            </div>
        </>
    );
}

/**
 * The colors of the lines on screen, from their file's versions (`syntax`), read a block at a time;
 * `onTooLarge` hears whether a version is too large to color.
 */
function useShownColors(
    items: readonly VirtualItem[],
    rows: readonly DiffRow[],
    { folderId, sides }: FileSyntax,
    onTooLarge: (tooLarge: boolean) => void,
) {
    const lines = items.flatMap((item): DiffLine[] => {
        const row = rows[item.index];
        return row?.kind === 'line' ? [row.line] : [];
    });
    const { colorsOf, tooLarge } = useSyntaxColors(folderId, sides, blocksOf(lines, sides));
    useEffect(() => onTooLarge(tooLarge), [tooLarge, onTooLarge]);
    return colorsOf;
}
