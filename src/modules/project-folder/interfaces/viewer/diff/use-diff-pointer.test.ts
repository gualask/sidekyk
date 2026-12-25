// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@/shared/testing/render-hook';
import { parseUnifiedDiff } from '../../../domain/diff/diff-parser';
import { diffRows } from '../../../domain/diff/diff-rows';
import { useDiffPointer } from './use-diff-pointer';

const ROWS = diffRows(
    parseUnifiedDiff(['@@ -1,2 +1,3 @@', ' one', '+two', ' three'].join('\n')).hunks,
);

/** The pointer over the rows of a diff, as the viewer draws them: a header, then its lines. */
function pointer() {
    const line = (index: number, text: string) =>
        `<div data-row="${index}"><span data-part="gutter">${index}</span><span data-part="text">${text}</span></div>`;
    document.body.innerHTML =
        `<p>out</p><main><div data-row="0"><button><span data-part="text">@@</span></button></div>` +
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
        part: (row: number, part: 'gutter' | 'text') =>
            find(`[data-row="${row}"] [data-part="${part}"]`),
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
        const { hovered, part, list, outside, send } = pointer();
        expect(hovered()).toBeNull();
        send('pointermove', part(2, 'text'));
        const line = hovered();
        expect(line).toEqual({ kind: 'line', row: 2 });
        // the same line again: nothing new to draw
        send('pointermove', part(2, 'text'));
        expect(hovered()).toBe(line);
        send('pointermove', part(2, 'gutter'));
        expect(hovered()).toEqual({ kind: 'hunk', hunk: 0 });
        send('pointerleave', list);
        expect(hovered()).toBeNull();
        send('pointermove', outside);
        expect(hovered()).toBeNull();
    });

    it('clicks what is pressed and released on the same line or hunk', () => {
        const { on, part, send } = pointer();
        send('pointerdown', part(1, 'text'));
        send('pointerup', part(1, 'text'));
        expect(on.click).toHaveBeenLastCalledWith({ kind: 'line', row: 1 });
        send('pointerdown', part(1, 'gutter'));
        send('pointerup', part(3, 'gutter'));
        expect(on.click).toHaveBeenLastCalledWith({ kind: 'hunk', hunk: 0 });
        expect(on.click).toHaveBeenCalledTimes(2);
        // released on another line, or with no press before
        send('pointerdown', part(1, 'text'));
        send('pointerup', part(2, 'text'));
        send('pointerup', part(2, 'text'));
        // another button, and a header, which is a button of its own
        send('pointerdown', part(1, 'text'), 2);
        send('pointerup', part(1, 'text'), 2);
        send('pointerdown', part(0, 'text'));
        send('pointerup', part(0, 'text'));
        expect(on.click).toHaveBeenCalledTimes(2);
        expect(on.select).not.toHaveBeenCalled();
    });

    it('takes the text selected as the button comes up, even outside the list', () => {
        const { on, part, outside, send, select } = pointer();
        send('pointerdown', part(1, 'text'));
        select(part(1, 'text'), 1, part(3, 'text'), 2);
        send('pointerup', outside);
        const selected = { start: { row: 1, at: 1 }, end: { row: 3, at: 2 } };
        expect(on.select).toHaveBeenCalledExactlyOnceWith(selected);
        // a click inside it: the browser clears the selection only after
        send('pointerdown', part(2, 'text'));
        send('pointerup', part(2, 'text'));
        expect(on.select).toHaveBeenCalledOnce();
        expect(on.click).toHaveBeenCalledExactlyOnceWith({ kind: 'line', row: 2 });
    });
});
