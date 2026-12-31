import { describe, expect, it } from 'vitest';
import { type CardSpan, placeAmong } from './landing';

/** Two cards of a column from 0, 6 px apart, the room ending 12 px past the last. */
const CARDS: CardSpan[] = [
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
