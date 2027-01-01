// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HOLD_MS, holding } from './hold';

describe('holding', () => {
    beforeEach(() => void vi.useFakeTimers());
    afterEach(() => void vi.useRealTimers());

    it('tells a card held over from one passed over, once', () => {
        const onHeld = vi.fn();
        const hold = holding(onHeld);
        expect(hold.over('a')).toBe(false);
        vi.advanceTimersByTime(HOLD_MS - 1);
        expect(hold.over('a')).toBe(false);
        vi.advanceTimersByTime(1);
        expect(onHeld).toHaveBeenCalledOnce();
        expect(hold.over('a')).toBe(true);
        vi.advanceTimersByTime(HOLD_MS);
        expect(onHeld).toHaveBeenCalledOnce();
    });

    it('starts again once left, for another or for none', () => {
        const onHeld = vi.fn();
        const hold = holding(onHeld);
        hold.over('a');
        vi.advanceTimersByTime(HOLD_MS - 1);
        expect(hold.over('b')).toBe(false);
        vi.advanceTimersByTime(HOLD_MS - 1);
        expect(hold.over(null)).toBe(false);
        vi.advanceTimersByTime(HOLD_MS);
        expect(onHeld).not.toHaveBeenCalled();
        hold.over('b');
        vi.advanceTimersByTime(HOLD_MS);
        expect(hold.over('b')).toBe(true);
        // held, then left: it waits for as long again
        expect(hold.over(null)).toBe(false);
        expect(hold.over('b')).toBe(false);
    });

    it('tells nothing once it is over', () => {
        const onHeld = vi.fn();
        const hold = holding(onHeld);
        hold.over('a');
        hold.stop();
        vi.advanceTimersByTime(HOLD_MS);
        expect(onHeld).not.toHaveBeenCalled();
    });
});
