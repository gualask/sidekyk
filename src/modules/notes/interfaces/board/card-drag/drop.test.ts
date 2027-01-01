import { expect, it, vi } from 'vitest';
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

it('gives a card the status of its column, then the place it lands at, if at one', () => {
    expect(dropped('trip', null, { kind: 'place', column: 'todo', after: 'dinner' })).toEqual([
        ['setStatus', TRIP, 'todo'],
        ['place', TRIP, 'dinner'],
    ]);
    expect(dropped('trip', null, { kind: 'column', column: 'done' })).toEqual([
        ['setStatus', TRIP, 'done'],
    ]);
});

it('gives a sub-task its place in its card', () => {
    expect(dropped('dinner', 'ice', { kind: 'row', after: null })).toEqual([
        ['placeSubtask', DINNER, ICE, null],
    ]);
});

it('changes nothing for what is gone by then', () => {
    expect(dropped('gone', null, { kind: 'place', column: 'todo', after: null })).toEqual([]);
    expect(dropped('dinner', 'gone', { kind: 'row', after: null })).toEqual([]);
});
