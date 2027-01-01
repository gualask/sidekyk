import type { NotePart } from '../../../domain/notes.types';
import { COLUMNS, type Column, inUserOrder } from '../../../domain/status';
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
}

/**
 * Where something dropped lands: a card in a column, at a place of it, right after another or on
 * top (null), or in all of it, when it has its own order; a sub-task at a place of its own card. No
 * drop makes one the other.
 */
export type Landing = {
    /** What shows it, as much as is on screen: a line between two, or the whole column. */
    mark: Box | null;
} & (
    | { kind: 'place'; column: Column; after: string | null }
    | { kind: 'column'; column: Column }
    | { kind: 'row'; after: string | null }
);

/** What a column has under something dragged over it. */
interface Over {
    /** Where it lands if dropped; null where that changes nothing. */
    landing: Landing | null;
    /** What scrolls the cards there. */
    scroller: HTMLElement | null;
}

const NOTHING: Over = { landing: null, scroller: null };

/** What is under something being dragged. */
export interface Under extends Over {
    /** What scrolls sideways, to the other columns; null where it goes to none. */
    sides: HTMLElement | null;
}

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
 * What is under the pointer, for something dragged over `board`. Above the board is nothing; below
 * it is still the column there, as the pointer goes past the window's edge to scroll.
 */
export function underPointer(board: HTMLElement, taken: Taken, { x, y }: Point): Under {
    const around = board.getBoundingClientRect();
    const over = x >= around.left && x < around.right && y >= around.top;
    const column = over ? COLUMNS.find((name) => x < rightOf(board, name)) : undefined;
    const section = column && sectionOf(board, column);
    const view = section ? viewOf(section, around, y) : null;
    const { note, subtask, from } = taken;
    if (subtask !== null) {
        // it stays in its card: the board scrolled sideways would only carry that off
        return { sides: null, ...(view ? amongRows(view, note, subtask) : NOTHING) };
    }
    if (section && !inUserOrder(column)) {
        return { sides: board, ...overWhole(section, around, column, from) };
    }
    return { sides: board, ...(column && view ? amongCards(view, column, note) : NOTHING) };
}

/** Null for a column folded. */
function viewOf(section: Element, around: DOMRect, y: number): ColumnView | null {
    const cards = section.querySelector<HTMLElement>(`[${CARDS_ATTRIBUTE}]`);
    const scroller = cards?.parentElement;
    if (!cards || !scroller) return null;
    const inside = scroller.getBoundingClientRect();
    return { cards, scroller, cuts: [inside, around], y: clamp(y, inside.top, inside.bottom) };
}

/** Over its own card a sub-task goes among the others there; anywhere else it goes nowhere. */
function amongRows(view: ColumnView, note: string, subtask: string): Over {
    const { cards, scroller, y } = view;
    const card = cardElement(cards, note)?.getBoundingClientRect();
    const rows = rowElement(cards, subtask)?.parentElement;
    if (!card || !rows || y < card.top || y >= card.bottom) return NOTHING;
    const gap = gapIn(rows, SUBTASK_ATTRIBUTE, subtask, view);
    return { landing: gap && { kind: 'row', ...gap }, scroller };
}

/** Over the cards of a column a card goes among them. */
function amongCards(view: ColumnView, column: Column, note: string): Over {
    const gap = gapIn(view.cards, CARD_ATTRIBUTE, note, view);
    return { landing: gap && { kind: 'place', column, ...gap }, scroller: view.scroller };
}

/** All of a column with its own order takes a card that comes from another. */
function overWhole(section: Element, around: DOMRect, column: Column, from: Column): Over {
    if (from === column) return NOTHING;
    const mark = visible(section.getBoundingClientRect(), around);
    return { landing: { kind: 'column', column, mark }, scroller: null };
}

/**
 * The gap `dragged` goes in among what is told by `attribute` in some room of a column: after
 * which, and the line across it that shows it. Null beside itself.
 */
function gapIn(
    room: HTMLElement,
    attribute: string,
    dragged: string,
    { cuts: [inside, around], y }: ColumnView,
): { after: string | null; mark: Box | null } | null {
    const { left, top, width, bottom } = room.getBoundingClientRect();
    const place = placeAmong(spansOf(room, attribute), { top, bottom }, dragged, y);
    if (!place) return null;
    // at the end of the column, for a gap past it
    const line = clamp(place.middle - LINE / 2, inside.top, inside.bottom - LINE);
    return { after: place.after, mark: visible(new DOMRect(left, line, width, LINE), around) };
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
