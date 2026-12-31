import { describe, expect, it } from 'vitest';
import { wholeBox } from './whole-box';

describe('wholeBox', () => {
    const rest = { top: 300, left: 360, width: 260, height: 100 };

    it('opens a card where it is, as wide, its room kept', () => {
        expect(wholeBox(rest, 200, 800)).toEqual({
            top: 300,
            left: 360,
            width: 260,
            maxHeight: 492,
            room: 100,
        });
    });

    it('moves one near the bottom up until it is whole in the window', () => {
        const { top, maxHeight } = wholeBox({ ...rest, top: 700 }, 200, 800);
        expect([top, maxHeight]).toEqual([492, 300]);
    });

    it('gives one taller than the window all of it but the edges', () => {
        const { top, maxHeight } = wholeBox(rest, 2000, 800);
        expect([top, maxHeight]).toEqual([8, 784]);
    });
});
