import { describe, expect, it } from 'vitest';
import { edgeStep } from './edge-scroll';

describe('edgeStep', () => {
    /** A side from 100 to 500, in a frame of 16 ms. */
    const stepAt = (at: number) => edgeStep(at, 100, 500, 16);

    it('stays still away from the edges', () => {
        expect([140, 300, 460].map(stepAt)).toEqual([0, 0, 0]);
    });

    it('goes back near the start and on near the end, faster toward the edge, no faster past it', () => {
        expect([120, 100, 40].map(stepAt)).toEqual([-4, -16, -16]);
        expect([480, 500, 560].map(stepAt)).toEqual([4, 16, 16]);
    });

    it('moves by a pixel at least', () => {
        expect(stepAt(139)).toBe(-1);
        expect(stepAt(461)).toBe(1);
    });
});
