// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { CARD_ATTRIBUTE, CARDS_ATTRIBUTE } from '../../cards/card-attributes';
import { SUBTASK_ATTRIBUTE } from '../../subtasks/subtask-attributes';
import { COLUMN_ATTRIBUTE, placeAmong, type Span, underPointer } from './landing';

/** Two cards of a column from 0, 6 px apart, the room ending 12 px past the last. */
const CARDS: Span[] = [
    { id: 'a', top: 6, bottom: 66 },
    { id: 'b', top: 72, bottom: 112 },
];
const ROOM = { top: 0, bottom: 124 };

describe('placeAmong', () => {
    const placeAt = (y: number) => placeAmong(CARDS, ROOM, 'x', y);

    it('goes over or under a card by its half, in the middle of the gap', () => {
        expect(placeAt(35)).toEqual({ after: null, middle: 3 });
        expect(placeAt(36)).toEqual({ after: 'a', middle: 69 });
        expect(placeAt(91)).toEqual({ after: 'a', middle: 69 });
        expect(placeAt(92)).toEqual({ after: 'b', middle: 118 });
    });

    it('goes on top of an empty column', () => {
        expect(placeAmong([], { top: 0, bottom: 18 }, 'x', 300)).toEqual({
            after: null,
            middle: 9,
        });
    });

    it('goes nowhere beside itself', () => {
        expect(placeAmong(CARDS, ROOM, 'a', 10)).toBeNull();
        expect(placeAmong(CARDS, ROOM, 'a', 80)).toBeNull();
        expect(placeAmong(CARDS, ROOM, 'a', 110)).toEqual({ after: 'b', middle: 118 });
    });
});

/**
 * In To do the card `split`, with the sub-tasks one and two, over `plain`; in In progress `begun`;
 * Review empty, Done folded. `data-box` is where each is in the window: left, top, width, height.
 */
const BOARD = laidOut(`
    <section ${COLUMN_ATTRIBUTE}="todo" data-box="0 0 100 400">
        <div data-box="0 0 100 400"><div ${CARDS_ATTRIBUTE} data-box="0 0 100 222">
            <article ${CARD_ATTRIBUTE}="split" data-box="0 0 100 100">
                <ul data-box="0 40 100 40">
                    <li ${SUBTASK_ATTRIBUTE}="one" data-box="0 40 100 20"></li>
                    <li ${SUBTASK_ATTRIBUTE}="two" data-box="0 60 100 20"></li>
                </ul>
            </article>
            <article ${CARD_ATTRIBUTE}="plain" data-box="0 110 100 100"></article>
        </div></div>
    </section>
    <section ${COLUMN_ATTRIBUTE}="in_progress" data-box="100 0 100 400">
        <div data-box="100 0 100 400"><div ${CARDS_ATTRIBUTE} data-box="100 0 100 112">
            <article ${CARD_ATTRIBUTE}="begun" data-box="100 0 100 100"></article>
        </div></div>
    </section>
    <section ${COLUMN_ATTRIBUTE}="review" data-box="200 0 100 400">
        <div data-box="200 0 100 400"><div ${CARDS_ATTRIBUTE} data-box="200 0 100 18"></div></div>
    </section>
    <section ${COLUMN_ATTRIBUTE}="done" data-box="300 0 40 400"></section>
`);

/** A board 340 px wide and 400 tall with what is in it where its `data-box` says. */
function laidOut(columns: string): HTMLElement {
    const board = document.createElement('div');
    board.dataset.box = '0 0 340 400';
    board.innerHTML = columns;
    for (const element of [board, ...board.querySelectorAll<HTMLElement>('[data-box]')]) {
        const box = element.dataset.box?.split(' ').map(Number);
        element.getBoundingClientRect = () => new DOMRect(...(box ?? []));
    }
    return board;
}

describe('underPointer', () => {
    /** Where what is taken from To do lands at a place of the window, and after what. */
    const lands = (note: string, subtask: string | null, x: number, y: number) => {
        const { landing } = underPointer(BOARD, { note, subtask, from: 'todo' }, { x, y });
        if (!landing) return null;
        if (landing.kind === 'column') return [landing.column, 'all of it'];
        return [landing.kind === 'place' ? landing.column : 'its card', landing.after];
    };

    it('puts a card beside the one it is over, never into it', () => {
        const over = (y: number) => lands('plain', null, 150, y);
        expect([1, 25, 49].map(over)).toEqual(Array(3).fill(['in_progress', null]));
        expect([50, 75, 99].map(over)).toEqual(Array(3).fill(['in_progress', 'begun']));
        expect(lands('plain', null, 50, 30)).toEqual(['todo', null]);
    });

    it('puts a card on top of an empty column, and in all of Done', () => {
        expect(lands('plain', null, 250, 300)).toEqual(['review', null]);
        expect(lands('plain', null, 320, 300)).toEqual(['done', 'all of it']);
    });

    it('puts a card of Done nowhere in it', () => {
        const done = { note: 'plain', subtask: null, from: 'done' } as const;
        expect(underPointer(BOARD, done, { x: 320, y: 300 }).landing).toBeNull();
    });

    it('puts a sub-task among those of its card, over any part of it', () => {
        expect(lands('split', 'two', 50, 2)).toEqual(['its card', null]);
        expect(lands('split', 'one', 50, 98)).toEqual(['its card', 'two']);
    });

    it.each([
        ['another card', 50, 150],
        ['the gap between two', 50, 105],
        ['a card of another column', 150, 50],
        ['an empty column', 250, 50],
        ['Done', 320, 50],
    ])('puts a sub-task nowhere over %s', (_, x, y) => {
        expect(lands('split', 'one', x, y)).toBeNull();
    });

    it('scrolls the board sideways for a card alone, wherever the pointer is', () => {
        const sides = (subtask: string | null, y: number) =>
            underPointer(BOARD, { note: 'split', subtask, from: 'todo' }, { x: 50, y }).sides;
        expect([-1, 60].map((y) => sides(null, y))).toEqual([BOARD, BOARD]);
        expect([-1, 60].map((y) => sides('one', y))).toEqual([null, null]);
    });
});
