// @vitest-environment happy-dom
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@/shared/testing/render-hook';
import { useShownPart } from './use-shown-part';

/** A note's box with two sub-tasks, `from` where it opens on. */
function boxOn(from: string | null) {
    const onClose = vi.fn();
    const { result, rerender } = renderHook(
        (ids: string[]) =>
            useShownPart(
                ids.map((id) => ({ id })),
                from,
                onClose,
            ),
        { props: ['a', 'b'] },
    );
    return {
        onClose,
        box: () => result.current,
        /** What it shows, and what leaving it does. */
        shows: () => [result.current.subtask?.id ?? 'note', result.current.back ? 'back' : 'close'],
        left: (...ids: string[]) => rerender(ids),
    };
}

describe('useShownPart', () => {
    it('goes back from a sub-task to the note it was opened from, then closes', () => {
        const { box, shows, onClose } = boxOn(null);
        expect(shows()).toEqual(['note', 'close']);
        act(() => box().open('b'));
        expect(shows()).toEqual(['b', 'back']);
        act(() => box().leave());
        expect(shows()).toEqual(['note', 'close']);
        expect(box().left).toBe('b');
        expect(onClose).not.toHaveBeenCalled();
        act(() => box().leave());
        expect(onClose).toHaveBeenCalledOnce();
    });

    it('closes from a sub-task opened from under it, and from the note reached from there', () => {
        const { box, shows, onClose } = boxOn('a');
        expect(shows()).toEqual(['a', 'close']);
        act(() => box().toNote());
        expect(shows()).toEqual(['note', 'close']);
        expect(onClose).not.toHaveBeenCalled();
    });

    it('shows the note once the sub-task is gone', () => {
        const { box, shows, left } = boxOn(null);
        act(() => box().open('a'));
        left('b');
        expect(shows()).toEqual(['note', 'close']);
    });
});
