// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import {
    GUTTER_ATTRIBUTE,
    ROW_ATTRIBUTE,
    selectedRows,
    shownAndSelected,
    TEXT_ATTRIBUTE,
} from './selected-rows';

/** Rows 4 to 6 of a diff, as the viewer draws them: the middle one is empty, the last colored. */
function rows() {
    const row = (index: number, text: string) =>
        `<div ${ROW_ATTRIBUTE}="${index}"><div><span ${GUTTER_ATTRIBUTE}><span>${index}</span></span>` +
        `<span ${TEXT_ATTRIBUTE}>${text}</span></div></div>`;
    document.body.innerHTML = `<p>out</p><main>${row(4, 'one two')}${row(5, '')}${row(6, '<i>let</i> a')}</main>`;
    const list = document.querySelector('main') as HTMLElement;
    const text = (index: number) =>
        list.querySelector(`[${ROW_ATTRIBUTE}="${index}"] [${TEXT_ATTRIBUTE}]`) as HTMLElement;
    return { list, text };
}

function select(anchor: Node, at: number, focus: Node, to: number) {
    document.getSelection()?.setBaseAndExtent(anchor, at, focus, to);
}

afterEach(() => document.getSelection()?.removeAllRanges());

describe('selectedRows', () => {
    it('places the ends in the rows and their text, whichever way it was dragged', () => {
        const { list, text } = rows();
        const one = text(4).firstChild as Text;
        const last = text(6).lastChild as Text;
        const selected = { start: { row: 4, at: 4 }, end: { row: 6, at: 5 } };
        select(one, 4, last, 2);
        expect(selectedRows(list)).toEqual(selected);
        select(last, 2, one, 4);
        expect(selectedRows(list)).toEqual(selected);
    });

    it("takes an empty line's box, and the gutter, for the start of the row's text", () => {
        const { list, text } = rows();
        const one = text(4).firstChild as Text;
        select(one, 0, text(5), 0);
        expect(selectedRows(list)?.end).toEqual({ row: 5, at: 0 });
        const number = list.querySelector(
            `[${ROW_ATTRIBUTE}="6"] [${GUTTER_ATTRIBUTE}] span`,
        ) as Element;
        select(one, 0, number.firstChild as Text, 1);
        expect(selectedRows(list)?.end).toEqual({ row: 6, at: 0 });
    });

    it('is none out of the rows, or running out of the element', () => {
        const { list, text } = rows();
        const out = document.querySelector('p')?.firstChild as Text;
        select(text(4).firstChild as Text, 0, out, 1);
        expect(selectedRows(document.body)).toBeNull();
        expect(selectedRows(list)).toBeNull();
    });
});

describe('shownAndSelected', () => {
    const range = { startIndex: 20, endIndex: 22, overscan: 1, count: 100 };

    it('keeps the rows a selection starts and ends in beside those on screen', () => {
        const { list, text } = rows();
        const one = text(4).firstChild as Text;
        expect(shownAndSelected(range, list)).toEqual([19, 20, 21, 22, 23]);
        select(one, 0, text(6).lastChild as Text, 1);
        expect(shownAndSelected(range, list)).toEqual([4, 6, 19, 20, 21, 22, 23]);
        // the button just pressed, then the pointer out of the list
        select(one, 2, one, 2);
        expect(shownAndSelected(range, list)).toEqual([4, 19, 20, 21, 22, 23]);
        select(one, 2, document.querySelector('p')?.firstChild as Text, 1);
        expect(shownAndSelected(range, list)).toEqual([4, 19, 20, 21, 22, 23]);
        // the file read again, shorter
        select(one, 0, text(6).lastChild as Text, 1);
        expect(shownAndSelected({ ...range, startIndex: 0, endIndex: 1, count: 6 }, list)).toEqual([
            0, 1, 2, 4,
        ]);
    });
});
