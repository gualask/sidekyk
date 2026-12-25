import { describe, expect, it } from 'vitest';
import { parseUnifiedDiff } from './diff-parser';
import { diffRows, textLines, textRows } from './diff-rows';
import { sameSelection, selectedSpan, selectedText, type TextSelection } from './text-selection';

const selection = (from: [number, number], to: [number, number]): TextSelection => ({
    start: { row: from[0], at: from[1] },
    end: { row: to[0], at: to[1] },
});

const { rows } = textRows(textLines('one\n\n\ntwo\r\nthree\n'));

describe('selectedText', () => {
    it('is the text of the rows, the empty lines among them too', () => {
        expect(selectedText(rows, selection([0, 1], [3, 2]))).toBe('ne\n\n\ntw');
        expect(selectedText(rows, selection([0, 1], [0, 2]))).toBe('n');
        expect(selectedText(rows, selection([3, 0], [4, 5]))).toBe('two\r\nthree');
    });

    it('ends with the line break of whole lines', () => {
        expect(selectedText(rows, selection([0, 0], [1, 0]))).toBe('one\n');
        expect(selectedText(rows, selection([1, 0], [3, 0]))).toBe('\n\n');
    });

    it('has the headers between hunks, as the screen does', () => {
        const { hunks } = parseUnifiedDiff('@@ -1 +1 @@\n-a\n+b\n@@ -9 +9 @@ fn\n+c');
        expect(selectedText(diffRows(hunks), selection([2, 0], [4, 1]))).toBe(
            'b\n@@ -9 +9 @@ fn\nc',
        );
    });
});

describe('selectedSpan', () => {
    it('leaves out a row whose start ends the selection', () => {
        expect(selectedSpan(selection([0, 1], [3, 2]))).toEqual({ first: 0, last: 3 });
        expect(selectedSpan(selection([0, 0], [3, 0]))).toEqual({ first: 0, last: 2 });
        expect(selectedSpan(selection([1, 0], [1, 0]))).toEqual({ first: 1, last: 1 });
    });
});

describe('sameSelection', () => {
    it('compares both ends', () => {
        const one = selection([0, 1], [3, 2]);
        expect(sameSelection(one, selection([0, 1], [3, 2]))).toBe(true);
        expect(sameSelection(one, selection([0, 1], [3, 1]))).toBe(false);
        expect(sameSelection(one, null)).toBe(false);
    });
});
