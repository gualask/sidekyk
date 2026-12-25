// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { selectedWithin } from './selected-within';

/** A sidebar and a viewer side by side, each with a line of text. */
function page() {
    document.body.innerHTML =
        '<nav id="sidebar"><p>src/app.ts</p></nav><main id="viewer"><p>one</p><p>two</p></main>';
    const text = (id: string, line: number) =>
        document.querySelectorAll(`#${id} p`)[line].firstChild as Text;
    return { viewer: document.getElementById('viewer'), text };
}

function select(anchor: Text, focus: Text) {
    document.getSelection()?.setBaseAndExtent(anchor, 0, focus, focus.length);
}

describe('selectedWithin', () => {
    afterEach(() => document.getSelection()?.removeAllRanges());

    it('gives a selection with both ends in the element', () => {
        const { viewer, text } = page();
        select(text('viewer', 0), text('viewer', 1));
        expect(selectedWithin(viewer)).toBe(document.getSelection());
    });

    it('gives none for a selection running out of the element, whichever end is outside', () => {
        const { viewer, text } = page();
        select(text('viewer', 1), text('sidebar', 0));
        expect(selectedWithin(viewer)).toBeNull();
        select(text('sidebar', 0), text('viewer', 0));
        expect(selectedWithin(viewer)).toBeNull();
    });

    it('gives none with nothing selected, or no element', () => {
        const { viewer, text } = page();
        expect(selectedWithin(viewer)).toBeNull();
        select(text('viewer', 0), text('viewer', 0));
        expect(selectedWithin(null)).toBeNull();
    });
});
