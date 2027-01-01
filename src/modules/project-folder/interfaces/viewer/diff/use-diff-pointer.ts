import { type RefObject, useEffect, useEffectEvent, useRef, useState } from 'react';
import type { DiffRow } from '../../../domain/diff/diff-rows';
import { sameSelection, type TextSelection } from '../../../domain/diff/text-selection';
import { GUTTER_ATTRIBUTE, indexOf, rowOf, selectedRows } from '../text-selection/selected-rows';
import { sameTarget, type Target, targetAt } from './diff-target';

/** The target under an element of the list. */
function targetOf(rows: readonly DiffRow[], node: EventTarget | null): Target | null {
    if (!(node instanceof Element)) return null;
    const row = rowOf(node);
    if (!row) return null;
    return targetAt(rows, indexOf(row), node.closest(`[${GUTTER_ATTRIBUTE}]`) !== null);
}

/** The main button pressed over the rows: what a click there copies, and the text selected then. */
interface Press {
    target: Target | null;
    selected: TextSelection | null;
}

/**
 * The pointer over a diff's rows, listened to once on the list rather than on every row: what a
 * click would copy (`hovered`), a click (pressed and released on the same line or hunk), and text
 * selected with the mouse wholly in the list (`selectedRows`), taken when the button comes up,
 * even with the pointer outside the list. A click inside a selection already there is a click: the
 * browser clears it only after. A header is a button, which copies on its own (and from the
 * keyboard).
 */
export function useDiffPointer(
    listRef: RefObject<HTMLDivElement | null>,
    rows: readonly DiffRow[],
    on: {
        click: (target: Target) => void;
        select: (selection: TextSelection) => void;
    },
): Target | null {
    const [hovered, setHovered] = useState<Target | null>(null);
    const press = useRef<Press | null>(null);

    const move = useEffectEvent((event: PointerEvent) => {
        const target = targetOf(rows, event.target);
        setHovered((current) => (sameTarget(current, target) ? current : target));
    });
    const down = useEffectEvent((event: PointerEvent) => {
        const onButton = event.target instanceof Element && event.target.closest('button');
        press.current =
            event.button === 0 && !onButton
                ? { target: targetOf(rows, event.target), selected: selectedRows(listRef.current) }
                : null;
    });
    const up = useEffectEvent((event: PointerEvent) => {
        if (!press.current || event.button !== 0) return;
        const { target, selected: selectedBefore } = press.current;
        press.current = null;
        const selected = selectedRows(listRef.current);
        if (selected && !sameSelection(selected, selectedBefore)) on.select(selected);
        else if (target && sameTarget(target, targetOf(rows, event.target))) on.click(target);
    });

    useEffect(() => {
        const list = listRef.current;
        if (!list) return;
        const onMove = (event: PointerEvent) => move(event);
        const onLeave = () => setHovered(null);
        const onDown = (event: PointerEvent) => down(event);
        const onUp = (event: PointerEvent) => up(event);
        list.addEventListener('pointermove', onMove);
        list.addEventListener('pointerleave', onLeave);
        list.addEventListener('pointerdown', onDown);
        // on the window: a selection dragged out of the list ends outside it
        window.addEventListener('pointerup', onUp);
        return () => {
            list.removeEventListener('pointermove', onMove);
            list.removeEventListener('pointerleave', onLeave);
            list.removeEventListener('pointerdown', onDown);
            window.removeEventListener('pointerup', onUp);
        };
    }, [listRef]);

    return hovered;
}
