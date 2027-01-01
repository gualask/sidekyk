import { describe, expect, it } from 'vitest';
import { placeAmong, type Span, takerAmong } from './landing';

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

describe('takerAmong', () => {
    const takerAt = (y: number, dragged = 'x') => takerAmong(CARDS, dragged, y)?.id ?? null;

    it('is the card under the pointer in the middle half of its height, never beside it', () => {
        expect([20, 21, 50, 51].map((y) => takerAt(y))).toEqual([null, 'a', 'a', null]);
        expect([69, 81, 82, 101, 102, 118].map((y) => takerAt(y))).toEqual([
            null,
            null,
            'b',
            'b',
            null,
            null,
        ]);
    });

    it('is never the card dragged', () => {
        expect(takerAt(36, 'a')).toBeNull();
    });
});
