import { describe, expect, it } from 'vitest';
import { INBOX_BOOK, type Note, type StatusEntry } from './notes.types';
import {
    begunIn,
    columnsOf,
    doneNotes,
    openNotes,
    statusIn,
    statusNow,
    withoutStatus,
    withStatus,
} from './status';
import { begun, testNote } from './testing';

const NOTES = [
    testNote('c', { position: 2 }),
    testNote('a', { position: 0 }),
    testNote('b', { position: 1, statuses: begun('question', 30) }),
    testNote('d1', { position: 5, statuses: begun('done', 10) }),
    testNote('d2', { position: 6, statuses: begun('done', 20) }),
];

const ids = (notes: readonly Note[]) => notes.map((note) => note.id);

describe('status', () => {
    it('orders open notes by position and done ones by when', () => {
        expect(ids(openNotes(NOTES))).toEqual(['a', 'b', 'c']);
        expect(ids(doneNotes(NOTES))).toEqual(['d2', 'd1']);
    });

    it("puts each note in its column, in the board's order", () => {
        const columns = columnsOf([
            ...NOTES,
            testNote('e', { position: 0.5, statuses: begun('to_confirm') }),
            // the status it has decides, not those before
            testNote('f', {
                position: 9,
                statuses: [...begun('done', 1), { status: 'in_progress', since: 2 }],
            }),
        ]);
        expect(Object.entries(columns).map(([column, held]) => [column, ids(held)])).toEqual([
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

it('begins a note with its status where notes have one, to do in the Inbox', () => {
    expect(begunIn('shop', 'question')).toBe('question');
    expect(begunIn(INBOX_BOOK, 'question')).toBe('todo');
});

// as `Statuses` in the backend: the page shows a change before it answers
describe("a note's record", () => {
    const made: StatusEntry[] = begun('todo', 1);

    it('keeps every status with its start; the one it has, given again, when it began', () => {
        const started = withStatus(made, 'in_progress', 5);
        expect(withStatus(started, 'in_progress', 9)).toEqual(started);
        const again = withStatus(started, 'todo', 12);
        expect(again).toEqual([
            { status: 'todo', since: 1 },
            { status: 'in_progress', since: 5 },
            { status: 'todo', since: 12 },
        ]);
        expect(statusNow({ statuses: again })).toEqual({ status: 'todo', since: 12 });
    });

    it('loses only its last status, never the first', () => {
        const done = withStatus(made, 'done', 5);
        // given before the last one: another came since
        expect(withoutStatus(done, 1)).toEqual(done);
        expect(withoutStatus(done, 5)).toEqual(made);
        expect(withoutStatus(made, 1)).toEqual(made);
    });
});
