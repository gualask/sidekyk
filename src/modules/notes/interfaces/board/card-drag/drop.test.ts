import { describe, expect, it, vi } from 'vitest';
import type { NoteActions } from '../../../application/note-actions/note-actions';
import type { Subtask } from '../../../domain/notes.types';
import { begun, testNote } from '../../../domain/testing';
import { drop } from './drop';
import type { Landing } from './landing';

const subtask = (id: string, status: Subtask['status'] = 'todo'): Subtask => ({
    id,
    text: id,
    status,
    images: [],
});

const [BREAD, ICE] = [subtask('bread'), subtask('ice', 'in_progress')];
const DINNER = testNote('dinner', { subtasks: [BREAD, ICE] });
const TRIP = testNote('trip', { statuses: begun('question') });

type Where = Landing extends infer L ? (L extends Landing ? Omit<L, 'mark'> : never) : never;

/** What dropping a note's card, or a sub-task of it, there asks for. */
function dropped(note: string, subtask: string | null, where: Where) {
    const asked: unknown[][] = [];
    const actions = new Proxy({} as NoteActions, {
        get: (_, name) => vi.fn((...given: unknown[]) => void asked.push([name, ...given])),
    });
    drop([DINNER, TRIP], actions, { note, subtask }, { ...where, mark: null });
    return asked;
}

describe('a card dropped', () => {
    it('in a column takes its status, then its place; in Done, which has its own order, no place', () => {
        expect(dropped('trip', null, { kind: 'column', column: 'todo', after: 'dinner' })).toEqual([
            ['setStatus', TRIP, 'todo'],
            ['place', TRIP, 'dinner'],
        ]);
        expect(dropped('trip', null, { kind: 'column', column: 'done', after: null })).toEqual([
            ['setStatus', TRIP, 'done'],
        ]);
    });

    it('goes into another', () => {
        expect(dropped('trip', null, { kind: 'card', note: 'dinner' })).toEqual([
            ['nest', TRIP, DINNER],
        ]);
    });
});

describe('a sub-task dropped', () => {
    it('takes its place in its card, or the last of another', () => {
        expect(dropped('dinner', 'ice', { kind: 'row', after: null })).toEqual([
            ['placeSubtask', DINNER, ICE, DINNER, null],
        ]);
        expect(dropped('dinner', 'ice', { kind: 'card', note: 'trip' })).toEqual([
            ['placeSubtask', DINNER, ICE, TRIP, null],
        ]);
    });

    it('in a column is a card with its status: to confirm in Review, below its card in Done', () => {
        const inColumn = (column: 'in_progress' | 'review' | 'done', after: string | null) =>
            dropped('dinner', 'ice', { kind: 'column', column, after });
        expect(inColumn('in_progress', null)).toEqual([
            ['takeOut', DINNER, ICE, 'in_progress', null],
        ]);
        expect(inColumn('review', 'trip')).toEqual([
            ['takeOut', DINNER, ICE, 'to_confirm', 'trip'],
        ]);
        expect(inColumn('done', null)).toEqual([['takeOut', DINNER, ICE, 'done', 'dinner']]);
    });
});

it('changes nothing for what is gone by then', () => {
    expect(dropped('gone', null, { kind: 'card', note: 'trip' })).toEqual([]);
    expect(dropped('dinner', 'gone', { kind: 'row', after: null })).toEqual([]);
    expect(dropped('trip', null, { kind: 'card', note: 'gone' })).toEqual([]);
});
