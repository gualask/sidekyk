// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { InlineField } from './InlineField';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** The field on the page, a key pressed in it after typing `typed`, and how it ended each time. */
function ended(typed: string, key: string | null) {
    const page = document.body.appendChild(document.createElement('div'));
    const elsewhere = document.body.appendChild(document.createElement('button'));
    const ends: [string | null, boolean][] = [];
    const root = createRoot(page);
    act(() =>
        root.render(
            <InlineField
                initial="A"
                onEnd={(value, left) => {
                    ends.push([value, left]);
                    // as a caller does when a key ended it: the field loses the focus
                    elsewhere.focus();
                }}
            />,
        ),
    );
    const input = page.querySelector('input');
    if (!input) throw new Error('no field');
    act(() => {
        input.value = typed;
        if (key === null) elsewhere.focus();
        else input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    });
    return ends;
}

describe('InlineField', () => {
    afterEach(() => {
        document.body.replaceChildren();
    });

    it('ends once, dropped by Esc though the focus leaves it then', () => {
        expect(ended('typed', 'Escape')).toEqual([[null, false]]);
    });

    it('keeps what was typed at Enter, or as the focus goes elsewhere', () => {
        expect(ended('typed', 'Enter')).toEqual([['typed', false]]);
        expect(ended('typed', null)).toEqual([['typed', true]]);
    });
});
