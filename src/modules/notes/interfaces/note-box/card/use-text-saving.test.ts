// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@/shared/testing/render-hook';
import { useTextSaving } from './use-text-saving';

/** A part's box open on "first", whose saves answer as `answers` says, in turn. */
function boxOn({ bare = true, answers = [] }: { bare?: boolean; answers?: boolean[] } = {}) {
    const onSave = vi.fn(async (_text: string) => answers.shift() ?? true);
    const onEmptied = vi.fn();
    const { result, unmount } = renderHook(() =>
        useTextSaving({ text: 'first', isBare: () => bare, onSave, onEmptied }),
    );
    return {
        onEmptied,
        saved: () => onSave.mock.calls.map(([text]) => text),
        type: (text: string) => result.current(text),
        /** Typing pauses: its save, and its answer. */
        pause: () => vi.advanceTimersByTimeAsync(1000),
        /** The part goes from its box, whatever takes it away. */
        close: unmount,
    };
}

describe('useTextSaving', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('saves as the box goes what no pause has saved, or whose save failed', async () => {
        const { saved, type, pause, close } = boxOn({ answers: [false, true] });
        type('second');
        await pause();
        expect(saved()).toEqual(['second']);
        close();
        expect(saved()).toEqual(['second', 'second']);

        const typing = boxOn();
        typing.type('second');
        typing.close();
        await typing.pause();
        expect(typing.saved()).toEqual(['second']);
    });

    it('does not save again a text already saved', async () => {
        const { saved, type, pause, close } = boxOn();
        type('second');
        await pause();
        close();
        expect(saved()).toEqual(['second']);
    });

    it('takes away what is emptied as its box goes, never before, unless it holds more', async () => {
        const { saved, onEmptied, type, pause, close } = boxOn();
        type(' \n');
        await pause();
        expect(onEmptied).not.toHaveBeenCalled();
        close();
        expect(onEmptied).toHaveBeenCalledOnce();
        expect(saved()).toEqual([]);

        const pictured = boxOn({ bare: false });
        pictured.type('');
        pictured.close();
        expect(pictured.saved()).toEqual(['']);
        expect(pictured.onEmptied).not.toHaveBeenCalled();
    });
});
