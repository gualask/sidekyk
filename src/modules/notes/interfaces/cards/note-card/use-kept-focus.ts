import { type RefObject, useLayoutEffect, useRef } from 'react';
import type { Note } from '../../../domain/notes.types';
import { subtaskTitle } from '../../subtasks/subtask-attributes';
import { menuButton } from '../card-attributes';

/**
 * Keeps the focus on a note as its card changes column, where it is another element, or becomes a
 * sub-task of another: the element with the focus is gone. `focused` is the note whose card has it,
 * in its menus too, shared by the cards of a board; the new one takes it on its ⋯, or on the row
 * the note is now, unless something else has it by then. The card's element takes what it returns.
 */
export function useKeptFocus({ id, subtasks }: Note, focused: RefObject<string | null>) {
    const card = useRef<HTMLElement>(null);
    // as it renders: what was in it may be gone from it as well
    useLayoutEffect(() => {
        const { current: note } = focused;
        if (note === null || document.activeElement !== document.body) return;
        if (note === id) menuButton(card.current)?.focus({ preventScroll: true });
        else if (subtasks.some((each) => each.id === note)) {
            subtaskTitle(card.current, note)?.focus();
        }
    });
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
