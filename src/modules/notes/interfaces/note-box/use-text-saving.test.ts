// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@/shared/testing/render-hook';
import type { NoteActions } from '../../application/note-actions/note-actions';
import type { Note, NoteImage } from '../../domain/notes.types';
import { testNote } from '../../domain/testing';
import { useTextSaving } from './use-text-saving';

const NOTE = testNote('n1', { text: 'first' });

/** A note's box open on it, whose saves answer as `answers` says, in turn. */
function boxOn(note: Note, ...answers: boolean[]) {
    const setText = vi.fn(async () => answers.shift() ?? true);
    const remove = vi.fn();
    const actions = { setText, remove } as unknown as NoteActions;
    const { result, unmount } = renderHook(() => useTextSaving(actions, note));
    return {
        setText,
        remove,
        type: (text: string) => result.current(text),
        /** Typing pauses: its save, and its answer. */
        pause: () => vi.advanceTimersByTimeAsync(1000),
        /** The box goes, whatever closes it. */
        close: unmount,
    };
}

describe('useTextSaving', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('saves as the box goes what no pause has saved, or whose save failed', async () => {
        const { setText, type, pause, close } = boxOn(NOTE, false, true);
        type('second');
        await pause();
        expect(setText).toHaveBeenCalledTimes(1);
        close();
        expect(setText).toHaveBeenCalledTimes(2);
        expect(setText).toHaveBeenLastCalledWith('n1', 'second');

        const typing = boxOn(NOTE);
        typing.type('second');
        typing.close();
        await typing.pause();
        expect(typing.setText.mock.calls).toEqual([['n1', 'second']]);
    });

    it('does not save again a text already saved', async () => {
        const { setText, type, pause, close } = boxOn(NOTE);
        type('second');
        await pause();
        close();
        expect(setText).toHaveBeenCalledTimes(1);
    });

    it('takes away a note emptied as its box goes, never before, unless images are left', async () => {
        const { setText, remove, type, pause, close } = boxOn(NOTE);
        type(' \n');
        await pause();
        expect(remove).not.toHaveBeenCalled();
        close();
        expect(remove).toHaveBeenCalledExactlyOnceWith(NOTE);
        expect(setText).not.toHaveBeenCalled();

        const image = { id: 'i1' } as NoteImage;
        const pictured = boxOn(testNote('n2', { text: 'first', images: [image] }));
        pictured.type('');
        pictured.close();
        expect(pictured.setText.mock.calls).toEqual([['n2', '']]);
        expect(pictured.remove).not.toHaveBeenCalled();
    });
});
