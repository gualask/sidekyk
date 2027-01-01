// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@/shared/testing/render-hook';
import { CARD_ATTRIBUTE } from '../../cards/card-attributes';
import { SUBTASK_ATTRIBUTE } from '../../subtasks/subtask-attributes';
import { useCardDrag } from './use-card-drag';

/** A board with a card holding `inside`, and what a press on it then moved takes. */
function boardWith(inside: string) {
    const board = document.createElement('div');
    board.innerHTML = `<article ${CARD_ATTRIBUTE}="n1">${inside}</article><p>free</p>`;
    document.body.append(board);
    // it fits: its edges have nothing to scroll
    Object.defineProperty(board, 'scrollLeft', { get: () => 0, set: () => undefined });
    const ref = { current: board };
    const onTake = vi.fn();
    const { result } = renderHook(() =>
        useCardDrag(ref, { nests: () => false, onTake, onDrop: vi.fn() }),
    );
    const at = (type: string, x: number, init: PointerEventInit = {}) =>
        new PointerEvent(type, {
            clientX: x,
            buttons: 1,
            pointerType: 'mouse',
            bubbles: true,
            ...init,
        });
    const move = (selector: string, press: PointerEventInit = {}) =>
        act(() => {
            board.querySelector(selector)?.dispatchEvent(at('pointerdown', 0, press));
            window.dispatchEvent(at('pointermove', 50));
        });
    // the button came up unheard
    const stop = () => act(() => void window.dispatchEvent(at('pointermove', 50, { buttons: 0 })));
    /** Presses `selector` and moves; whether a card was taken. */
    const takes = (selector: string, press?: PointerEventInit) => {
        onTake.mockClear();
        move(selector, press);
        const taken = onTake.mock.calls.length === 1;
        stop();
        return taken;
    };
    /** The same, and what was taken, as the next frame shows it. */
    const taken = async (selector: string) => {
        move(selector);
        const { note, subtask, nests } = await vi.waitFor(() => {
            if (!result.current) throw new Error('nothing is dragged');
            return result.current.taken;
        });
        stop();
        return { note, subtask, nests };
    };
    return { takes, taken, dragged: () => result.current };
}

describe('useCardDrag', () => {
    afterEach(() => document.body.replaceChildren());

    it("takes a card from any point of it, with the mouse's main button", () => {
        const { takes, dragged } = boardWith('<button><b>text</b></button>');
        expect(takes('article')).toBe(true);
        expect(takes('b')).toBe(true);
        expect(takes('p')).toBe(false);
        expect(takes('article', { button: 2, buttons: 2 })).toBe(false);
        expect(takes('article', { pointerType: 'touch' })).toBe(false);
        expect(dragged()).toBeNull();
    });

    it('takes a sub-task by its row, which another card can take in', async () => {
        const { taken, dragged } = boardWith(
            `<p>text</p><ul><li ${SUBTASK_ATTRIBUTE}="s1"><b>bread</b></li></ul>`,
        );
        expect(await taken('b')).toEqual({ note: 'n1', subtask: 's1', nests: true });
        expect(await taken('p')).toEqual({ note: 'n1', subtask: null, nests: false });
        expect(dragged()).toBeNull();
    });

    it('leaves a field its own press, which selects text', () => {
        expect(boardWith('<textarea>bread</textarea>').takes('textarea')).toBe(false);
    });

    it('leaves a card with its menu open', () => {
        expect(
            boardWith('<button aria-haspopup="menu" data-popup-open>⋯</button>').takes('article'),
        ).toBe(false);
    });
});
