// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@/shared/testing/render-hook';
import { CARD_ATTRIBUTE } from '../../cards/card-attributes';
import { useCardDrag } from './use-card-drag';

/** A board with a card holding `inside`, and what a press on it then moved takes. */
function boardWith(inside: string) {
    const board = document.createElement('div');
    board.innerHTML = `<article ${CARD_ATTRIBUTE}="n1">${inside}</article><p>free</p>`;
    document.body.append(board);
    const onTake = vi.fn();
    const { result } = renderHook(() =>
        useCardDrag({ current: board }, { onTake, onDrop: vi.fn() }),
    );
    /** Presses `selector` and moves; whether the card was taken. */
    const takes = (selector: string, press: PointerEventInit = {}) => {
        onTake.mockClear();
        const at = (type: string, x: number, init: PointerEventInit = {}) =>
            new PointerEvent(type, {
                clientX: x,
                buttons: 1,
                pointerType: 'mouse',
                bubbles: true,
                ...init,
            });
        act(() => {
            board.querySelector(selector)?.dispatchEvent(at('pointerdown', 0, press));
            window.dispatchEvent(at('pointermove', 50));
        });
        const taken = onTake.mock.calls.length === 1;
        // the button came up unheard
        act(() => void window.dispatchEvent(at('pointermove', 50, { buttons: 0 })));
        return taken;
    };
    return { takes, dragged: () => result.current };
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

    it('leaves a card with its menu open', () => {
        expect(
            boardWith('<button aria-haspopup="menu" data-popup-open>⋯</button>').takes('article'),
        ).toBe(false);
    });
});
