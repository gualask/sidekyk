// @vitest-environment happy-dom
import { act, type PointerEvent } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@/shared/testing/render-hook';
import { CUT_ATTRIBUTE, useWholeCard } from './use-whole-card';

type CloseWhole = Parameters<typeof useWholeCard>[0];

/** A card in the page with `hidden` pixels of its text cut away, and the hook that opens it. */
function cardWith(hidden: number, closeWhole: CloseWhole = { current: null }) {
    const place = document.createElement('div');
    place.innerHTML = `<div><p ${CUT_ATTRIBUTE}></p></div><button aria-haspopup="menu">⋯</button>`;
    document.body.append(place);
    const [text, menu] = place.children as unknown as [HTMLDivElement, HTMLButtonElement];
    const cut = text.children[0];
    vi.spyOn(cut, 'clientHeight', 'get').mockReturnValue(40);
    vi.spyOn(cut, 'scrollHeight', 'get').mockReturnValue(40 + hidden);

    const { result } = renderHook(() => useWholeCard(closeWhole));
    result.current.placeProps.ref.current = place;
    result.current.textProps.ref.current = text;
    const pointerAt = (x: number) => ({ clientX: x, clientY: 0 }) as PointerEvent;
    /** The text is under the pointer, which then moves `by` pixels over it and stays for `ms`. */
    const under = (by: number, ms: number) => {
        act(() => result.current.textProps.onPointerEnter(pointerAt(0)));
        act(() => result.current.textProps.onPointerMove(pointerAt(by)));
        act(() => vi.advanceTimersByTime(ms));
    };
    return {
        menu,
        shown: () => result.current.shown,
        card: () => result.current,
        under,
        /** The pointer comes to the text and stays there for `ms`. */
        rest: (ms: number) => under(20, ms),
    };
}

describe('useWholeCard', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => {
        vi.useRealTimers();
        document.body.replaceChildren();
    });

    it('opens a cut card once the pointer has rested on its text, until it leaves the card', () => {
        const { rest, shown, card } = cardWith(60);
        rest(499);
        expect(shown()).toBe(false);
        act(() => vi.advanceTimersByTime(1));
        expect(shown()).toBe(true);
        act(() => card().placeProps.onPointerLeave());
        expect(shown()).toBe(false);
    });

    it('leaves a card at rest when nothing of it is cut, or when it is pressed first', () => {
        const uncut = cardWith(0);
        uncut.rest(1000);
        expect(uncut.shown()).toBe(false);

        const pressed = cardWith(60);
        pressed.rest(200);
        act(() => pressed.card().placeProps.onPointerDown());
        act(() => vi.advanceTimersByTime(1000));
        expect(pressed.shown()).toBe(false);
    });

    it('leaves a card at rest that came under a still pointer, until it moves', () => {
        const { under, rest, shown } = cardWith(60);
        under(2, 1000);
        expect(shown()).toBe(false);
        rest(500);
        expect(shown()).toBe(true);
    });

    it('stays open while its menu is, then closes when the pointer is no longer on it', () => {
        const { rest, shown, card, menu } = cardWith(60);
        rest(500);
        menu.setAttribute('data-popup-open', '');
        act(() => card().placeProps.onPointerLeave());
        expect(shown()).toBe(true);

        menu.removeAttribute('data-popup-open');
        act(() => {
            card().menuClosed();
            vi.advanceTimersByTime(50);
        });
        expect(shown()).toBe(false);
    });

    it('takes the Esc that closes it, and only that one', () => {
        const { rest, shown } = cardWith(60);
        const heard = vi.fn();
        document.addEventListener('keydown', heard);
        const press = () =>
            act(() => {
                document.body.dispatchEvent(
                    new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
                );
            });
        rest(500);
        press();
        expect(shown()).toBe(false);
        expect(heard).not.toHaveBeenCalled();
        press();
        expect(heard).toHaveBeenCalledTimes(1);
        document.removeEventListener('keydown', heard);
    });

    it('closes as another card opens', () => {
        const closeWhole: CloseWhole = { current: null };
        const first = cardWith(60, closeWhole);
        const second = cardWith(60, closeWhole);
        first.rest(500);
        second.rest(500);
        expect(first.shown()).toBe(false);
        expect(second.shown()).toBe(true);
    });
});
