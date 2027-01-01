// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { INBOX_BOOK, type Note, type Subtask } from '../../domain/notes.types';
import { statusNow } from '../../domain/status';
import { begun, testNote } from '../../domain/testing';
import { actionsOver } from './testing';

const subtask = (id: string, fields: Partial<Subtask> = {}): Subtask => ({
    id,
    text: id,
    status: 'todo',
    images: [],
    ...fields,
});

const [BREAD, ICE] = [subtask('bread'), subtask('ice', { status: 'in_progress' })];
const DINNER = testNote('dinner', { subtasks: [BREAD, ICE], statuses: begun('in_progress') });
const TRIP = testNote('trip', { position: 1 });

/**
 * The actions of a book with a note of two sub-tasks and one without, and a backend that takes all.
 */
function dinnerActions(book = 'shop') {
    // what is on screen before the answer is what is checked: the answers change nothing
    const taken = () => vi.fn(async (): Promise<Note[]> => []);
    const port = {
        addSubtask: taken(),
        placeSubtask: taken(),
        takeSubtaskOut: taken(),
        deleteSubtask: taken(),
        restoreSubtask: taken(),
        nestNote: taken(),
        restoreNote: taken(),
    };
    const { actions, toasts, shown } = actionsOver(book, [DINNER, TRIP], port);
    /** Each note, its status and its sub-tasks. */
    const board = () =>
        shown()
            .toSorted((a, b) => a.position - b.position)
            .map((note) => [note.id, statusNow(note).status, note.subtasks.map(({ id }) => id)]);
    return { actions, port, toasts, board };
}

const BEFORE = [
    ['dinner', 'in_progress', ['bread', 'ice']],
    ['trip', 'todo', []],
];

describe('the sub-tasks of a note', () => {
    it('go back with Undo where they were, taken out or deleted', async () => {
        const { actions, port, toasts, board } = dinnerActions();
        const out = actions().takeOut(DINNER, ICE, 'in_progress', 'dinner');
        // before the backend answers
        expect(board()).toEqual([
            ['dinner', 'in_progress', ['bread']],
            ['ice', 'in_progress', []],
            ['trip', 'todo', []],
        ]);
        await out;
        expect(port.takeSubtaskOut).toHaveBeenCalledWith(
            'shop',
            'dinner',
            'ice',
            'in_progress',
            'dinner',
        );
        toasts[0].action?.run();
        expect(board()).toEqual(BEFORE);
        await actions().removeSubtask(DINNER, BREAD);
        expect(board()[0]).toEqual(['dinner', 'in_progress', ['ice']]);
        toasts[1].action?.run();
        expect(board()).toEqual(BEFORE);
        await vi.waitFor(() =>
            expect(port.restoreSubtask.mock.calls).toEqual([
                ['shop', 'dinner', ICE, 1],
                ['shop', 'dinner', BREAD, 0],
            ]),
        );
    });

    it('in the Inbox become notes to do, however far they were', async () => {
        const { actions, port, board } = dinnerActions(INBOX_BOOK);
        await actions().takeOut(DINNER, ICE, 'in_progress', null);
        expect(board()[0]).toEqual(['ice', 'todo', []]);
        expect(port.takeSubtaskOut).toHaveBeenCalledWith(INBOX_BOOK, 'dinner', 'ice', 'todo', null);
    });

    it('say where they went only in another note', async () => {
        const { actions, toasts, board } = dinnerActions();
        await actions().placeSubtask(DINNER, ICE, DINNER, null);
        expect(board()[0]).toEqual(['dinner', 'in_progress', ['ice', 'bread']]);
        expect(toasts).toEqual([]);
        await actions().placeSubtask(DINNER, ICE, TRIP, null);
        expect(board()[1]).toEqual(['trip', 'todo', ['ice']]);
        expect(toasts.map(({ title }) => title)).toEqual(['Now a sub-task of “trip”']);
        toasts[0].action?.run();
        expect(board()[1]).toEqual(['trip', 'todo', []]);
    });

    it('are told one that could not be added, for its field to keep it', async () => {
        const { actions, port, toasts } = dinnerActions();
        port.addSubtask.mockRejectedValue(new Error('disk full'));
        expect(await actions().addSubtask(DINNER, 'lemons')).toBe(false);
        expect(toasts.map(({ title }) => title)).toEqual(['Could not add the sub-task']);
    });
});

describe('a note put into another', () => {
    it('is its last sub-task, and Undo makes it a note again, its record with it', async () => {
        const { actions, port, toasts, board } = dinnerActions();
        await actions().nest(TRIP, DINNER);
        expect(board()).toEqual([['dinner', 'in_progress', ['bread', 'ice', 'trip']]]);
        expect(port.nestNote).toHaveBeenCalledWith('shop', 'trip', 'dinner');
        expect(toasts.map(({ title }) => title)).toEqual(['Now a sub-task of “dinner”']);
        toasts[0].action?.run();
        expect(board()).toEqual(BEFORE);
        await vi.waitFor(() => expect(port.restoreNote).toHaveBeenCalledWith('shop', TRIP));
    });
});
