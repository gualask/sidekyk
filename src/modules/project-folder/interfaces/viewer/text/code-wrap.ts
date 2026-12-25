import { useLayoutEffect, useMemo, useState } from 'react';
import type { DiffRow } from '../../../domain/diff/diff-rows';
import type { GlyphWidth } from '../../../domain/text/soft-wrap/glyphs';
import { type LineWrapper, lineWrapper, measureLines } from '../../../domain/text/soft-wrap/wrap';
import { CODE_TEXT, LINE_CHROME_WIDTH } from '../diff/diff-layout';

/** The fewest columns a wrapped row holds, however narrow the viewer. */
const MIN_COLUMNS = 16;

/** The viewer's font, as wrapping measures it: a column's width, and any character's in columns. */
interface CodeGlyphs {
    column: number;
    widthOf: GlyphWidth;
}

const glyphsByFont = new Map<string, CodeGlyphs>();

/**
 * The glyphs of the font the lines show in, read from an element styled as they are. A character
 * other than ASCII is measured on a canvas the first time it is met, as the DOM lays it out (CJK
 * falls back to a font of its own, about 1.5 columns), and kept for the session. Null without a
 * canvas to measure on.
 */
function codeGlyphs(): CodeGlyphs | null {
    const probe = document.createElement('span');
    probe.className = CODE_TEXT;
    document.body.appendChild(probe);
    const style = getComputedStyle(probe);
    const font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    probe.remove();
    const known = glyphsByFont.get(font);
    if (known) return known;
    const context = document.createElement('canvas').getContext('2d');
    if (!context) return null;
    context.font = font;
    const column = context.measureText('0'.repeat(64)).width / 64;
    if (!(column > 0)) return null;
    const widths = new Map<number, number>();
    const glyphs = {
        column,
        widthOf: (point: number) => {
            let width = widths.get(point);
            if (width === undefined) {
                width = context.measureText(String.fromCodePoint(point)).width / column;
                widths.set(point, width);
            }
            return width;
        },
    };
    glyphsByFont.set(font, glyphs);
    return glyphs;
}

/** How many columns of text a row of the viewer holds, beside the gutter and padding. */
function columnsIn(element: HTMLElement, column: number): number {
    return Math.max(MIN_COLUMNS, Math.floor((element.clientWidth - LINE_CHROME_WIDTH) / column));
}

/** What long lines wrap by: the viewer's font, and the columns a row holds. */
interface LineFit {
    glyphs: CodeGlyphs;
    columns: number;
}

/**
 * While `enabled`, how `rows` wrap in `scrollElement`. Each line is measured once per text; a new
 * width wraps again only the lines wider than it. Null while lines do not wrap, undefined until a
 * viewer that opens with them wrapped is measured: its rows wait for their heights, or the place
 * it opens on would be looked for in a list too short for it.
 */
export function useLineWrapper(
    scrollElement: HTMLElement | null,
    rows: readonly DiffRow[],
    enabled: boolean,
): LineWrapper | null | undefined {
    const fit = useLineFit(scrollElement, enabled);
    const glyphs = fit?.glyphs ?? null;
    const measured = useMemo(() => {
        if (!glyphs) return null;
        const texts = rows.map((row) => (row.kind === 'line' ? row.line.text : ''));
        return { texts, measures: measureLines(texts, glyphs.widthOf) };
    }, [rows, glyphs]);
    const columns = fit?.columns ?? null;
    const wrapper = useMemo(
        () =>
            measured && glyphs && columns !== null
                ? lineWrapper(measured.texts, measured.measures, columns, glyphs.widthOf)
                : null,
        [measured, glyphs, columns],
    );
    return fit === undefined ? undefined : wrapper;
}

/**
 * The fit of `scrollElement` while `enabled`: measured before the first frame shows (a layout
 * effect), kept as the element resizes, a new one only when a column comes or goes, so dragging a
 * sidebar lays the rows out again only that often. Null while lines do not wrap, or cannot be
 * measured; undefined until an element that opens with them wrapped is.
 */
function useLineFit(
    scrollElement: HTMLElement | null,
    enabled: boolean,
): LineFit | null | undefined {
    const [fit, setFit] = useState<LineFit | null | undefined>(enabled ? undefined : null);
    useLayoutEffect(() => {
        if (!scrollElement) return;
        const glyphs = enabled ? codeGlyphs() : null;
        if (!glyphs) {
            setFit(null);
            return;
        }
        const measure = () => {
            const columns = columnsIn(scrollElement, glyphs.column);
            setFit((current) =>
                current?.glyphs === glyphs && current.columns === columns
                    ? current
                    : { glyphs, columns },
            );
        };
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(scrollElement);
        return () => observer.disconnect();
    }, [scrollElement, enabled]);
    return fit;
}
