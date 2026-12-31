import { COLUMNS, type Column } from '../../../domain/status';
import { CARD_ATTRIBUTE, CARDS_ATTRIBUTE } from '../../cards/card-attributes';

/** The attribute a column of the board is told by in the page, holding its name. */
export const COLUMN_ATTRIBUTE = 'data-column';

/** How thick the line that shows where a card lands is. */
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

/** Where a card dropped lands: a column, and there right after one of its cards or on top (null). */
export interface Landing {
    column: Column;
    after: string | null;
    /** What shows it: a line between two cards or, in Done, which has its own order, the column. */
    mark: Box | null;
}

/** What is under a card being dragged. */
export interface Under {
    /** Where it lands if dropped; null where that changes nothing. */
    landing: Landing | null;
    /** What scrolls the cards there. */
    scroller: HTMLElement | null;
}

/** The card dragged: its note's id, and the column it was taken from. */
export interface Taken {
    id: string;
    from: Column;
}

/**
 * What is under the pointer at `at`, for a card dragged over `board`. Above the board is nothing;
 * below it is still the column there, as the pointer goes past the window's edge to scroll.
 */
export function underPointer(board: HTMLElement, { id, from }: Taken, { x, y }: Point): Under {
    const around = board.getBoundingClientRect();
    const over = x >= around.left && x < around.right && y >= around.top;
    const column = over ? COLUMNS.find((name) => x < rightOf(board, name)) : undefined;
    const section = column && sectionOf(board, column);
    if (!column || !section) return { landing: null, scroller: null };
    if (column === 'done') {
        const mark = visible(section.getBoundingClientRect(), around);
        return { landing: from === column ? null : { column, after: null, mark }, scroller: null };
    }

    const cards = section.querySelector<HTMLElement>(`[${CARDS_ATTRIBUTE}]`);
    const scroller = cards?.parentElement ?? null;
    if (!cards || !scroller) return { landing: null, scroller: null };
    const room = cards.getBoundingClientRect();
    const view = scroller.getBoundingClientRect();
    const place = placeAmong(cardsIn(cards), room, id, clamp(y, view.top, view.bottom));
    if (!place) return { landing: null, scroller };
    const line = clamp(place.middle, view.top + LINE / 2, view.bottom - LINE / 2) - LINE / 2;
    const mark = visible(new DOMRect(room.left, line, room.width, LINE), around);
    return { landing: { column, after: place.after, mark }, scroller };
}

/** The part on screen of the place a card has on `board`; null when none is. */
export function placeOf(board: HTMLElement, id: string): Box | null {
    const card = board.querySelector(`[${CARD_ATTRIBUTE}="${id}"]`);
    const scroller = card?.closest(`[${CARDS_ATTRIBUTE}]`)?.parentElement;
    if (!card || !scroller) return null;
    const boxes = [scroller, board].map((element) => element.getBoundingClientRect());
    return visible(card.getBoundingClientRect(), ...boxes);
}

/** A card of a column on screen, from where to where down the window. */
export interface CardSpan {
    id: string;
    top: number;
    bottom: number;
}

/**
 * Where a card dropped at `y` goes among `cards`, those of a column on screen from the top, in the
 * `room` they are in: after which (null on top), and the middle of the gap it goes in. Null beside
 * itself, `dragged`: it stays where it is.
 */
export function placeAmong(
    cards: readonly CardSpan[],
    room: { top: number; bottom: number },
    dragged: string,
    y: number,
): { after: string | null; middle: number } | null {
    const passed = cards.filter(({ top, bottom }) => y >= (top + bottom) / 2).length;
    const above: CardSpan | undefined = cards[passed - 1];
    const below: CardSpan | undefined = cards[passed];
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

function cardsIn(room: HTMLElement): CardSpan[] {
    return [...room.querySelectorAll(`[${CARD_ATTRIBUTE}]`)].map((card) => {
        const { top, bottom } = card.getBoundingClientRect();
        return { id: card.getAttribute(CARD_ATTRIBUTE) ?? '', top, bottom };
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
