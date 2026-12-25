// @vitest-environment happy-dom
import { act } from 'react';
import { describe, expect, it } from 'vitest';
import { renderHook } from '@/shared/testing/render-hook';
import { textLines, textRows } from '../../../domain/diff/diff-rows';
import { useFindReading } from './use-find-reading';

const rowsOf = (text: string) => textRows(textLines(text)).rows;

/** The find bar over a file's text, both changed by `show`. */
function reading(text: string, query: string, line: number | null = null) {
    const bar = (query: string, line: number | null) => ({
        query,
        line,
        onQuery: () => {},
        onClose: () => {},
    });
    const { result, rerender } = renderHook(
        ({ find, rows }: { find: ReturnType<typeof bar>; rows: ReturnType<typeof rowsOf> }) =>
            useFindReading(find, rows),
        { props: { find: bar(query, line), rows: rowsOf(text) } },
    );
    return {
        read: () => result.current,
        step: (by: 1 | -1) => act(() => result.current.stepMatch(by)),
        show: (text: string, query: string, line: number | null = null) =>
            rerender({ find: bar(query, line), rows: rowsOf(text) }),
    };
}

describe('useFindReading', () => {
    it('goes to a match as the user types, steps or asks for a line', () => {
        const find = reading('a\nb a\na', 'a');
        const first = find.read().goneTo;
        expect(first?.row).toBe(0);
        find.step(1);
        expect(find.read().goneTo).toMatchObject({ row: 1, start: 2 });
        find.show('a\nb a\na', 'b');
        expect(find.read().goneTo).toMatchObject({ row: 1, start: 0 });
        find.show('a\nb a\na', 'a', 3);
        expect(find.read().goneTo?.row).toBe(2);
    });

    it('goes nowhere as the file is read again, and keeps the match being read', () => {
        const find = reading('a\nb\na', 'a');
        find.step(1);
        const goneTo = find.read().goneTo;
        find.show('a\nnew\nb\na', 'a');
        expect(find.read()).toMatchObject({ index: 1, matches: [{ row: 0 }, { row: 3 }] });
        expect(find.read().goneTo).toBe(goneTo);
        // the text gone from the file, then back
        find.show('b', 'a');
        find.show('a\nb\na', 'a');
        expect(find.read().goneTo).toBe(goneTo);
    });

    it('goes to the first match once there is one, as when the file is read after the bar opens', () => {
        const find = reading('', 'a', 2);
        expect(find.read().goneTo).toBeNull();
        find.show('a\nb\na', 'a', 2);
        expect(find.read().goneTo?.row).toBe(2);
    });

    it('goes again to the only match there is, which may have scrolled away', () => {
        const find = reading('a\nb', 'a');
        const goneTo = find.read().goneTo;
        find.step(1);
        expect(find.read().goneTo).toEqual(goneTo);
        expect(find.read().goneTo).not.toBe(goneTo);
    });
});
