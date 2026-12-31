import { type RefObject, useLayoutEffect, useRef } from 'react';
import { menuButton } from '../card-attributes';

/**
 * Keeps the focus on a card that changes column, where it is another element: the one with the focus
 * is gone. `focused` is the note whose card has it, in its menu too, shared by the cards of a list;
 * the new one takes it on its ⋯, unless something else has it by then. The card's element takes what
 * it returns.
 */
export function useKeptFocus(id: string, focused: RefObject<string | null>) {
    const card = useRef<HTMLElement>(null);
    useLayoutEffect(() => {
        if (focused.current !== id || document.activeElement !== document.body) return;
        menuButton(card.current)?.focus({ preventScroll: true });
    }, [id, focused]);
    return {
        ref: card,
        onFocus: () => {
            focused.current = id;
        },
        onBlur: () => {
            focused.current = null;
        },
    };
}
