import { describe, expect, it } from 'vitest';
import { columnsOf, doneNotes, openCounts, openNotes, statusIn } from './status';
import { testNote } from './testing';

const NOTES = [
    testNote('c', { position: 2 }),
    testNote('a', { position: 0 }),
    testNote('x', { position: 1, list: 'r' }),
    testNote('b', { position: 1, status: 'question', since: 30 }),
    testNote('d1', { position: 5, status: 'done', since: 10 }),
    testNote('d2', { position: 6, status: 'done', since: 20 }),
];

describe('status', () => {
    it('orders open notes by position and done ones by when', () => {
        expect(openNotes(NOTES, 'g').map((n) => n.id)).toEqual(['a', 'b', 'c']);
        expect(doneNotes(NOTES, 'g').map((n) => n.id)).toEqual(['d2', 'd1']);
        expect(openCounts(NOTES)).toEqual(
            new Map([
                ['g', 3],
                ['r', 1],
            ]),
        );
    });

    it("puts each note of a list in its column, in the list's order", () => {
        const notes = [
            ...NOTES,
            testNote('e', { position: 0.5, status: 'to_confirm' }),
            testNote('f', { position: 9, status: 'in_progress' }),
        ];
        const ids = Object.entries(columnsOf(notes, 'g')).map(([column, held]) => [
            column,
            held.map((n) => n.id),
        ]);
        expect(ids).toEqual([
            ['todo', ['a', 'c']],
            ['in_progress', ['f']],
            ['review', ['e', 'b']],
            ['done', ['d2', 'd1']],
        ]);
    });

    it('gives a note brought to a column its status, and leaves the one it has there', () => {
        expect(statusIn('in_progress', 'todo')).toBe('in_progress');
        expect(statusIn('done', 'question')).toBe('done');
        expect(statusIn('review', 'in_progress')).toBe('to_confirm');
        expect(statusIn('review', 'question')).toBe('question');
        expect(statusIn('todo', 'done')).toBe('todo');
    });
});
