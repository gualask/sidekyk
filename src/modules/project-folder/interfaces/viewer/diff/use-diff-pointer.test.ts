// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@/shared/testing/render-hook';
import { parseUnifiedDiff } from '../../../domain/diff/diff-parser';
import { diffRows } from '../../../domain/diff/diff-rows';
import { GUTTER_ATTRIBUTE, ROW_ATTRIBUTE, TEXT_ATTRIBUTE } from '../text-selection/selected-rows';
import { useDiffPointer } from './use-diff-pointer';

const ROWS = diffRows(
    parseUnifiedDiff(['@@ -1,2 +1,3 @@', ' one', '+two', ' three'].join('\n')).hunks,
);

/** The pointer over the rows of a diff, as the viewer draws them: a header, then its lines. */
function pointer() {
    const line = (index: number, text: string) =>
        `<div ${ROW_ATTRIBUTE}="${index}"><span ${GUTTER_ATTRIBUTE}>${index}</span>` +
        `<span ${TEXT_ATTRIBUTE}>${text}</span></div>`;
    document.body.innerHTML =
        `<p>out</p><main>` +
        `<div ${ROW_ATTRIBUTE}="0"><button><span ${TEXT_ATTRIBUTE}>@@</span></button></div>` +
        `${line(1, 'one')}${line(2, 'two')}${line(3, 'three')}</main>`;
    const find = (selector: string) => document.querySelector(selector) as HTMLElement;
    const on = { click: vi.fn(), select: vi.fn() };
    const listRef = { current: find('main') as HTMLDivElement };
    const { result } = renderHook(() => useDiffPointer(listRef, ROWS, on));
    const send = (type: string, to: HTMLElement, button = 0) =>
        act(() => {
            to.dispatchEvent(new PointerEvent(type, { bubbles: true, button }));
        });
    return {
        on,
        hovered: () => result.current,
        gutter: (row: number) => find(`[${ROW_ATTRIBUTE}="${row}"] [${GUTTER_ATTRIBUTE}]`),
        text: (row: number) => find(`[${ROW_ATTRIBUTE}="${row}"] [${TEXT_ATTRIBUTE}]`),
        outside: find('p'),
        list: listRef.current,
        send,
        select: (from: HTMLElement, at: number, to: HTMLElement, end: number) =>
            document
                .getSelection()
                ?.setBaseAndExtent(from.firstChild as Text, at, to.firstChild as Text, end),
    };
}

afterEach(() => document.getSelection()?.removeAllRanges());

describe('useDiffPointer', () => {
    it('tells what a click would copy, until the pointer leaves the list', () => {
        const { hovered, gutter, text, list, outside, send } = pointer();
        expect(hovered()).toBeNull();
        send('pointermove', text(2));
        const line = hovered();
        expect(line).toEqual({ kind: 'line', row: 2 });
        // the same line again: nothing new to draw
        send('pointermove', text(2));
        expect(hovered()).toBe(line);
        send('pointermove', gutter(2));
        expect(hovered()).toEqual({ kind: 'hunk', hunk: 0 });
        send('pointerleave', list);
        expect(hovered()).toBeNull();
        send('pointermove', outside);
        expect(hovered()).toBeNull();
    });

    it('clicks what is pressed and released on the same line or hunk', () => {
        const { on, gutter, text, send } = pointer();
        send('pointerdown', text(1));
        send('pointerup', text(1));
        expect(on.click).toHaveBeenLastCalledWith({ kind: 'line', row: 1 });
        send('pointerdown', gutter(1));
        send('pointerup', gutter(3));
        expect(on.click).toHaveBeenLastCalledWith({ kind: 'hunk', hunk: 0 });
        expect(on.click).toHaveBeenCalledTimes(2);
        // released on another line, or with no press before
        send('pointerdown', text(1));
        send('pointerup', text(2));
        send('pointerup', text(2));
        // another button, and a header, which is a button of its own
        send('pointerdown', text(1), 2);
        send('pointerup', text(1), 2);
        send('pointerdown', text(0));
        send('pointerup', text(0));
        expect(on.click).toHaveBeenCalledTimes(2);
        expect(on.select).not.toHaveBeenCalled();
    });

    it('takes the text selected as the button comes up, even outside the list', () => {
        const { on, text, outside, send, select } = pointer();
        send('pointerdown', text(1));
        select(text(1), 1, text(3), 2);
        send('pointerup', outside);
        const selected = { start: { row: 1, at: 1 }, end: { row: 3, at: 2 } };
        expect(on.select).toHaveBeenCalledExactlyOnceWith(selected);
        // a click inside it: the browser clears the selection only after
        send('pointerdown', text(2));
        send('pointerup', text(2));
        expect(on.select).toHaveBeenCalledOnce();
        expect(on.click).toHaveBeenCalledExactlyOnceWith({ kind: 'line', row: 2 });
    });
});
