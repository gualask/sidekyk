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
    const sideways = vi.fn();
    Object.defineProperty(board, 'scrollLeft', { get: () => 0, set: sideways });
    const ref = { current: board };
    const onTake = vi.fn();
    const { result } = renderHook(() => useCardDrag(ref, { onTake, onDrop: vi.fn() }));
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
        const { note, subtask } = await vi.waitFor(() => {
            if (!result.current) throw new Error('nothing is dragged');
            return result.current.taken;
        });
        stop();
        return { note, subtask };
    };
    return { takes, taken, sideways, dragged: () => result.current };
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

    it('takes a sub-task by its row', async () => {
        const { taken, dragged } = boardWith(
            `<p>text</p><ul><li ${SUBTASK_ATTRIBUTE}="s1"><b>bread</b></li></ul>`,
        );
        expect(await taken('b')).toEqual({ note: 'n1', subtask: 's1' });
        expect(await taken('p')).toEqual({ note: 'n1', subtask: null });
        expect(dragged()).toBeNull();
    });

    it('scrolls the board sideways for a card, never for a sub-task, which stays in its own', async () => {
        const { taken, sideways } = boardWith(
            `<p>text</p><ul><li ${SUBTASK_ATTRIBUTE}="s1">bread</li></ul>`,
        );
        await taken('li');
        expect(sideways).not.toHaveBeenCalled();
        await taken('p');
        expect(sideways).toHaveBeenCalled();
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
