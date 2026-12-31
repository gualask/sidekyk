// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@/shared/testing/render-hook';
import { useRevealedNote } from './use-revealed-note';

/** What a column gives the hook. */
interface Shown {
    reveal: string | null;
    index: number;
}

describe('useRevealedNote', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it('brings the note asked for into view and lights it up for a moment', () => {
        vi.useFakeTimers();
        const show = vi.fn();
        const onRevealed = vi.fn();
        const { result, rerender } = renderHook(
            ({ reveal, index }: Shown) => useRevealedNote({ reveal, index, show, onRevealed }),
            { props: { reveal: null, index: -1 } },
        );
        expect(result.current).toBeNull();

        rerender({ reveal: 'n2', index: 2 });
        expect(show).toHaveBeenCalledWith(2);
        expect(result.current).toBe('n2');
        expect(onRevealed).toHaveBeenCalledTimes(1);

        act(() => vi.advanceTimersByTime(1200));
        expect(result.current).toBeNull();
    });

    it('lets go of a note that is not there', () => {
        const show = vi.fn();
        const onRevealed = vi.fn();
        const { result } = renderHook(() =>
            useRevealedNote({ reveal: 'gone', index: -1, show, onRevealed }),
        );
        expect(show).not.toHaveBeenCalled();
        expect(result.current).toBeNull();
        expect(onRevealed).toHaveBeenCalledTimes(1);
    });
});
