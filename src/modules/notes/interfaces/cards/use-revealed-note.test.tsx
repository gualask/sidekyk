// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@/shared/testing/render-hook';
import { ownPart } from '../../domain/notes';
import type { NotePart } from '../../domain/notes.types';
import { useRevealedNote } from './use-revealed-note';

/** What a column gives the hook. */
interface Shown {
    reveal: NotePart | null;
    index: number;
}

describe('useRevealedNote', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it('brings what is asked for into view and lights it up for a moment', () => {
        vi.useFakeTimers();
        const show = vi.fn();
        const onRevealed = vi.fn();
        const { result, rerender } = renderHook(
            ({ reveal, index }: Shown) => useRevealedNote({ reveal, index, show, onRevealed }),
            { props: { reveal: null, index: -1 } },
        );
        expect(result.current).toBeNull();

        const subtask = { note: 'n2', subtask: 's1' };
        rerender({ reveal: subtask, index: 2 });
        expect(show).toHaveBeenCalledWith(2, subtask);
        expect(result.current).toBe(subtask);
        expect(onRevealed).toHaveBeenCalledTimes(1);

        act(() => vi.advanceTimersByTime(1200));
        expect(result.current).toBeNull();
    });

    it('lets go of a note that is not there', () => {
        const show = vi.fn();
        const onRevealed = vi.fn();
        const reveal = ownPart('gone');
        const { result } = renderHook(() =>
            useRevealedNote({ reveal, index: -1, show, onRevealed }),
        );
        expect(show).not.toHaveBeenCalled();
        expect(result.current).toBeNull();
        expect(onRevealed).toHaveBeenCalledTimes(1);
    });
});
