import type { NotePart } from '../../../domain/notes.types';
import { COLUMNS, type Column } from '../../../domain/status';
import { CARD_ATTRIBUTE, CARDS_ATTRIBUTE, cardElement } from '../../cards/card-attributes';
import { rowElement, SUBTASK_ATTRIBUTE } from '../../subtasks/subtask-attributes';

/** The attribute a column of the board is told by in the page, holding its name. */
export const COLUMN_ATTRIBUTE = 'data-column';

/** How thick the line that shows where something lands is. */
const LINE = 2;

/** A point of the window, in CSS pixels. */
export interface Point {
    x: number;
    y: number;
}

/** A box of the window, in CSS pixels. */
export interface Box {
    left: number;
    top: number;
    width: number;
    height: number;
}

/** What is dragged: a note's card or, by its row, one of its sub-tasks. */
export interface Taken extends NotePart {
    /** The column its card is in. */
    from: Column;
    /** Whether another card can take it in. */
    nests: boolean;
}

/**
 * Where something dropped lands: in a column, as a card, right after another there or on top
 * (null); in another card, as its last sub-task; in its own card, for a sub-task, right after
 * another there or on top.
 */
export type Landing = {
    /** What shows it, as much as is on screen: a line between two, or all of what takes it. */
    mark: Box | null;
} & (
    | { kind: 'column'; column: Column; after: string | null }
    | { kind: 'card'; note: string }
    | { kind: 'row'; after: string | null }
);

/** What is under something being dragged. */
export interface Under {
    /** Where it goes in the order there; null where that changes nothing. */
    place: Landing | null;
    /** The card that takes it in, held there long enough (`holding`). */
    taker: Extract<Landing, { kind: 'card' }> | null;
    /** What scrolls the cards there. */
    scroller: HTMLElement | null;
}

const NOTHING: Under = { place: null, taker: null, scroller: null };

/** The cards of a column on screen. */
interface ColumnView {
    cards: HTMLElement;
    /** What scrolls them. */
    scroller: HTMLElement;
    /** The boxes that cut what is in it: its own, then the board's. */
    cuts: readonly [DOMRect, DOMRect];
    /** How far down the window the pointer is, no further than the column's ends. */
    y: number;
}

/**
 * What is under the pointer at `at`, for something dragged over `board`. Above the board is
 * nothing; below it is still the column there, as the pointer goes past the window's edge to
 * scroll.
 */
export function underPointer(board: HTMLElement, taken: Taken, { x, y }: Point): Under {
    const around = board.getBoundingClientRect();
    const over = x >= around.left && x < around.right && y >= around.top;
    const column = over ? COLUMNS.find((name) => x < rightOf(board, name)) : undefined;
    const section = column && sectionOf(board, column);
    if (!column || !section) return NOTHING;
    const view = viewOf(section, around, y);
    const own = view && amongRows(view, taken);
    if (own) return own;
    if (column === 'done') return overDone(section.getBoundingClientRect(), around, taken);
    return view ? amongCards(view, column, taken) : NOTHING;
}

/** Null for a column folded. */
function viewOf(section: Element, around: DOMRect, y: number): ColumnView | null {
    const cards = section.querySelector<HTMLElement>(`[${CARDS_ATTRIBUTE}]`);
    const scroller = cards?.parentElement;
    if (!cards || !scroller) return null;
    const inside = scroller.getBoundingClientRect();
    return { cards, scroller, cuts: [inside, around], y: clamp(y, inside.top, inside.bottom) };
}

/** Over its own card a sub-task goes among the others there; null anywhere else. */
function amongRows(
    { cards, scroller, cuts, y }: ColumnView,
    { note, subtask }: Taken,
): Under | null {
    if (subtask === null) return null;
    const card = cardElement(cards, note)?.getBoundingClientRect();
    const rows = rowElement(cards, subtask)?.parentElement;
    if (!card || !rows || y < card.top || y >= card.bottom) return null;
    const room = rows.getBoundingClientRect();
    const place = placeAmong(spansOf(rows, SUBTASK_ATTRIBUTE), room, subtask, y);
    const mark = place && lineAcross(room, place.middle, cuts);
    return {
        place: place && { kind: 'row', after: place.after, mark },
        taker: null,
        scroller,
    };
}

/** Over the cards of a column: among them, or into the one there. */
function amongCards(
    { cards, scroller, cuts, y }: ColumnView,
    column: Column,
    { note, subtask, nests }: Taken,
): Under {
    const room = cards.getBoundingClientRect();
    const spans = spansOf(cards, CARD_ATTRIBUTE);
    const place = placeAmong(spans, room, subtask ?? note, y);
    const mark = place && lineAcross(room, place.middle, cuts);
    const taker = nests ? takerAmong(spans, note, y) : null;
    return {
        place: place && { kind: 'column', column, after: place.after, mark },
        taker: taker && {
            kind: 'card',
            note: taker.id,
            mark: visible(
                new DOMRect(room.left, taker.top, room.width, taker.bottom - taker.top),
                ...cuts,
            ),
        },
        scroller,
    };
}

/** Done has its own order: all of it takes what comes from elsewhere. */
function overDone(column: DOMRect, around: DOMRect, { subtask, from }: Taken): Under {
    if (subtask === null && from === 'done') return NOTHING;
    const mark = visible(column, around);
    return { ...NOTHING, place: { kind: 'column', column: 'done', after: null, mark } };
}

/** The part on screen of the place something has on `board`; null when none is. */
export function placeOf(board: HTMLElement, { note, subtask }: NotePart): Box | null {
    const card = cardElement(board, note);
    const element = subtask === null ? card : rowElement(card, subtask);
    const scroller = card?.closest(`[${CARDS_ATTRIBUTE}]`)?.parentElement;
    if (!element || !scroller) return null;
    const boxes = [scroller, board].map((each) => each.getBoundingClientRect());
    return visible(element.getBoundingClientRect(), ...boxes);
}

/** A card of a column, or a row of a card, on screen: from where to where down the window. */
export interface Span {
    id: string;
    top: number;
    bottom: number;
}

/**
 * Where something dropped at `y` goes among `spans`, from the top, in the `room` they are in: after
 * which (null on top), and the middle of the gap it goes in. Null beside itself, `dragged`: it
 * stays where it is.
 */
export function placeAmong(
    spans: readonly Span[],
    room: { top: number; bottom: number },
    dragged: string,
    y: number,
): { after: string | null; middle: number } | null {
    const passed = spans.filter(({ top, bottom }) => y >= (top + bottom) / 2).length;
    const above: Span | undefined = spans[passed - 1];
    const below: Span | undefined = spans[passed];
    if (above?.id === dragged || below?.id === dragged) return null;
    const middle = ((above?.bottom ?? room.top) + (below?.top ?? room.bottom)) / 2;
    return { after: above?.id ?? null, middle };
}

/**
 * The one of `cards` that takes in what is held at `y`: in the middle half of its height, as nearer
 * its ends is a place beside it. Never its own card, `note`.
 */
export function takerAmong(cards: readonly Span[], note: string, y: number): Span | null {
    const over = cards.find(({ top, bottom }) => {
        const end = (bottom - top) / 4;
        return y >= top + end && y < bottom - end;
    });
    return over && over.id !== note ? over : null;
}

function sectionOf(board: HTMLElement, column: Column): Element | null {
    return board.querySelector(`[${COLUMN_ATTRIBUTE}="${column}"]`);
}

/** Where a column ends: what is before it, and past the one before, is over it. */
function rightOf(board: HTMLElement, column: Column): number {
    return sectionOf(board, column)?.getBoundingClientRect().right ?? 0;
}

/** What is told by `attribute` in some room, from the top. */
function spansOf(room: HTMLElement, attribute: string): Span[] {
    return [...room.querySelectorAll(`[${attribute}]`)].map((element) => {
        const { top, bottom } = element.getBoundingClientRect();
        return { id: element.getAttribute(attribute) ?? '', top, bottom };
    });
}

/** A line across a room with its middle at `middle`, or at the end of the column it is past. */
function lineAcross(
    room: DOMRect,
    middle: number,
    [inside, around]: ColumnView['cuts'],
): Box | null {
    const top = clamp(middle - LINE / 2, inside.top, inside.bottom - LINE);
    return visible(new DOMRect(room.left, top, room.width, LINE), around);
}

/** The part of a box inside all of `within`; null when none is. */
function visible(box: DOMRect, ...within: readonly DOMRect[]): Box | null {
    const boxes = [box, ...within];
    const left = Math.max(...boxes.map((each) => each.left));
    const top = Math.max(...boxes.map((each) => each.top));
    const width = Math.min(...boxes.map((each) => each.right)) - left;
    const height = Math.min(...boxes.map((each) => each.bottom)) - top;
    return width > 0 && height > 0 ? { left, top, width, height } : null;
}

function clamp(value: number, min: number, max: number): number {
    return Math.min(Math.max(value, min), max);
}
