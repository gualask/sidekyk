import { Fragment, memo, type ReactNode } from 'react';
import { useTranslation } from '@/shared/i18n';
import { type ChangedRange, changedRange } from '../../../../domain/diff/changed-range';
import type { DiffHunk, DiffLine, LineEnd } from '../../../../domain/diff/diff-parser';
import type { LineBreaks } from '../../../../domain/text/soft-wrap/wrap';
import { type LineSpans, textParts } from '../../../../domain/text/syntax';
import { TONE_CLASS } from '../../text/syntax-tones';
import { GUTTER_ATTRIBUTE, TEXT_ATTRIBUTE } from '../../text-selection/selected-rows';
import {
    BRACKET_WIDTH,
    HUNK_ROW_HEIGHT,
    LINE_ROW_HEIGHT,
    NUMBER_WIDTH,
    SIGN_WIDTH,
    TEXT_PADDING_LEFT,
    TEXT_PADDING_RIGHT,
} from '../diff-layout';

const ROW_TONE: Record<DiffLine['kind'], string> = {
    context: '',
    add: 'bg-ui-diff-add-bg',
    del: 'bg-ui-diff-del-bg',
    note: 'text-ui-text-muted italic',
};

/** A changed line's stronger background: its gutter's, and its changed stretch's. */
const STRONG_TONE: Record<DiffLine['kind'], string> = {
    context: '',
    add: 'bg-ui-diff-add-gutter',
    del: 'bg-ui-diff-del-gutter',
    note: '',
};

const GUTTER_TONE: Record<DiffLine['kind'], string> = {
    context: 'text-ui-text-muted',
    add: `${STRONG_TONE.add} text-ui-diff-add-mark`,
    del: `${STRONG_TONE.del} text-ui-diff-del-mark`,
    note: 'text-ui-text-muted',
};

const SIGN: Record<DiffLine['kind'], string> = { context: '', add: '+', del: '−', note: '' };

/** A formatting-only line's end, as editors' status bars name it. */
const LINE_END: Record<LineEnd, string | null> = { crlf: 'CRLF', lf: 'LF', none: null };

/** Runs of spaces, and each tab on its own: a tab's width depends on its column. */
const WHITESPACE = / +|\t/g;

/**
 * Text with its spaces and tabs drawn over them (`.shown-space`, `.shown-tab`): the characters
 * stay, so a copy gets them and the columns do not move.
 */
function shownWhitespace(text: string): ReactNode {
    const parts: ReactNode[] = [];
    let at = 0;
    for (const match of text.matchAll(WHITESPACE)) {
        const start = match.index;
        if (start > at) parts.push(text.slice(at, start));
        const run = match[0];
        parts.push(
            run === '\t' ? (
                <span key={start} className="shown-tab">
                    {run}
                </span>
            ) : (
                <span key={start} className="shown-space" data-glyphs={'•'.repeat(run.length)}>
                    {run}
                </span>
            ),
        );
        at = start + run.length;
    }
    if (parts.length === 0) return text;
    if (at < text.length) parts.push(text.slice(at));
    return parts;
}

/** A hunk's `@@` header: a click copies the hunk, as a click on its lines' numbers does. */
export function HunkHeaderRow({
    hunk,
    first,
    onCopy,
}: {
    hunk: DiffHunk;
    first: boolean;
    onCopy: () => void;
}) {
    const { t } = useTranslation();
    return (
        <button
            type="button"
            onClick={onCopy}
            title={t('view.copyHunk')}
            className={`flex w-full cursor-pointer items-center gap-3 bg-ui-diff-hunk-bg px-4 text-left text-ui-diff-hunk-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ui-accent-muted focus-visible:ring-inset ${
                first ? '' : 'border-t border-ui-border'
            }`}
            style={{ height: HUNK_ROW_HEIGHT }}
        >
            {/* cut at the edge while lines wrap; otherwise the list is as wide as the widest */}
            <span
                {...{ [TEXT_ATTRIBUTE]: '' }}
                className="min-w-0 overflow-hidden text-ellipsis whitespace-pre"
            >
                {hunk.header}
            </span>
        </button>
    );
}

/** Where the text looked for is in a line (UTF-16 offsets), and which of them is being read. */
export interface LineFound {
    ranges: readonly (readonly [start: number, end: number])[];
    /** The one being read, if it is in this line. */
    current: number | null;
}

/**
 * A line's text in its colors, with the text looked for marked over them, on its rows; with
 * `whitespace`, its spaces and tabs drawn.
 */
function LineText({
    text,
    colors,
    found,
    wrap,
    whitespace,
    changed,
    highlight,
}: {
    text: string;
    colors: LineSpans;
    found: LineFound | undefined;
    wrap: LineBreaks | undefined;
    whitespace: boolean;
    changed: ChangedRange | undefined;
    highlight: string;
}) {
    if (changed && !colors.length && !found && !wrap?.breaks.length) {
        return changedStretch(text, changed, highlight);
    }
    const indent = ' '.repeat(wrap?.indent ?? 0);
    let at = 0;
    return textParts(text, colors, found?.ranges ?? [], wrap?.breaks, changed).map((part) => {
        const key = at;
        at += part.text.length;
        const tone = part.tone ? TONE_CLASS[part.tone] : undefined;
        // a match looked for shows over the changed stretch
        const inChanged = changed && key >= changed[0] && key < changed[1] && part.found === null;
        const partTone = inChanged ? (tone ? `${tone} ${highlight}` : highlight) : tone;
        const content = whitespace ? shownWhitespace(part.text) : part.text;
        return (
            <Fragment key={key}>
                {part.breakBefore ? <span className="soft-break" data-indent={indent} /> : null}
                {tonedPart(content, partTone, part.found, found?.current)}
            </Fragment>
        );
    });
}

/** A line without colors, matches or rows, its changed stretch marked: no parts to cut. */
function changedStretch(text: string, [start, end]: ChangedRange, highlight: string): ReactNode {
    return (
        <>
            {text.slice(0, start)}
            {tonedPart(text.slice(start, end), highlight, null, null)}
            {text.slice(end)}
        </>
    );
}

/**
 * A part of a line's text in its tone (none: the line's), marked when it is text looked for:
 * `found`, its index among the line's ranges; `current`, the one being read.
 */
function tonedPart(
    content: ReactNode,
    tone: string | undefined,
    found: number | null,
    current: number | null | undefined,
): ReactNode {
    if (found === null) return tone ? <span className={tone}>{content}</span> : content;
    return (
        <mark
            className={`rounded-[2px] ${tone ?? 'text-current'} ${
                found === current ? 'bg-ui-find-current' : 'bg-ui-find-match'
            }`}
        >
            {content}
        </mark>
    );
}

/**
 * A line, its number and sign in the gutter (which a click turns into a copy of the whole hunk):
 * its number in the file now, or for a removed line where it was, as a copy names it. Its text
 * (where a selection's ends are placed) in its syntax colors, if read; `found` marks the text looked
 * for in it.
 * While long lines wrap, `wrap` says where its rows start; the gutter runs along all of them.
 * Rendered again only when what it shows changes: a scroll leaves the rows already on screen as
 * they are, and a new width the lines that fit it (they share one `LineBreaks`).
 */
export const DiffLineRow = memo(function DiffLineRow({
    line,
    colors,
    found,
    wrap,
}: {
    line: DiffLine;
    colors: LineSpans | undefined;
    found: LineFound | undefined;
    wrap: LineBreaks | undefined;
}) {
    const gutter = `shrink-0 select-none ${GUTTER_TONE[line.kind]}`;
    const rows = (wrap?.breaks.length ?? 0) + 1;
    const lineEnd = line.formatting ? LINE_END[line.formatting] : null;
    return (
        <div
            className={`relative flex cursor-pointer leading-5 ${ROW_TONE[line.kind]}`}
            style={{ height: rows * LINE_ROW_HEIGHT }}
        >
            <span {...{ [GUTTER_ATTRIBUTE]: '' }} className="flex shrink-0">
                {/* where a hunk's bracket goes */}
                <span className={gutter} style={{ width: BRACKET_WIDTH }} />
                {/* one column: the line in the file now, or where a removed line was */}
                <span
                    className={`px-2 text-right tabular-nums ${gutter}`}
                    style={{ width: NUMBER_WIDTH }}
                >
                    {(line.kind === 'del' ? line.oldNumber : line.newNumber) ?? ''}
                </span>
                <span className={`text-center ${gutter}`} style={{ width: SIGN_WIDTH }}>
                    {SIGN[line.kind]}
                </span>
            </span>
            {/* wrapped, the spaces hanging past the edge are cut, not scrolled to */}
            <span
                {...{ [TEXT_ATTRIBUTE]: '' }}
                className={`flex-1 whitespace-pre ${wrap ? 'min-w-0 overflow-hidden' : ''} ${
                    line.kind === 'note' ? '' : 'text-ui-syntax-text'
                }`}
                style={{ paddingLeft: TEXT_PADDING_LEFT, paddingRight: TEXT_PADDING_RIGHT }}
            >
                {lineContent(line, colors, found, wrap)}
                {lineEnd ? (
                    <span
                        className="shown-line-end ml-1.5 inline-block rounded-[3px] bg-ui-surface-hover px-1 align-[1px] font-sans text-[9.5px] leading-[14px] font-medium text-ui-text-muted"
                        data-end={lineEnd}
                    />
                ) : null}
            </span>
        </div>
    );
});

/** A line's text as it shows: plain, unless it has colors, matches, rows, marks or a change. */
function lineContent(
    line: DiffLine,
    colors: LineSpans | undefined,
    found: LineFound | undefined,
    wrap: LineBreaks | undefined,
): ReactNode {
    const changed =
        line.pairedText === undefined ? undefined : changedRange(line.text, line.pairedText);
    if (!colors && !found && !wrap?.breaks.length && !line.formatting && !changed) return line.text;
    return (
        <LineText
            changed={changed}
            highlight={STRONG_TONE[line.kind]}
            text={line.text}
            colors={colors ?? []}
            found={found}
            wrap={wrap}
            whitespace={line.formatting !== undefined}
        />
    );
}
