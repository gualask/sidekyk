import { describe, expect, it } from 'vitest';
import {
    INBOX_BOOK,
    type Note,
    type NoteStatus,
    type Subtask,
    type SubtaskStatus,
} from './notes.types';
import {
    canNest,
    takenBack,
    withNested,
    withNoteBack,
    withSubtask,
    withSubtaskBack,
    withSubtaskPlaced,
    withSubtaskStatus,
    withTakenOut,
} from './subtasks';
import { begun, testNote } from './testing';

function part(id: string, fields: Partial<Subtask> = {}): Subtask {
    return { id, text: id, status: 'todo', images: [], ...fields };
}

const image = {
    id: 'i',
    kind: 'png' as const,
    width: 1,
    height: 1,
    bytes: 1,
    marked: null,
};

/** `card`, with the sub-tasks one, two and three, over `other`, with theirs. */
const card = testNote('card', { subtasks: ['one', 'two', 'three'].map((id) => part(id)) });
const other = testNote('other', { position: 1, subtasks: [part('theirs')] });
const book = [card, other];

/** The sub-tasks of each note, by its id. */
function parts(notes: readonly Note[]): Record<string, string[]> {
    return Object.fromEntries(notes.map((note) => [note.id, note.subtasks.map(({ id }) => id)]));
}

const find = (notes: readonly Note[], id: string) => notes.find((note) => note.id === id);

describe('sub-tasks', () => {
    it('gives one a status, which changes its note alone, once', () => {
        const done = withSubtaskStatus(book, 'card', 'two', 'done', 7);
        expect(done[0].subtasks.map(({ status }) => status)).toEqual(['todo', 'done', 'todo']);
        expect(done[0].edited).toBe(7);
        expect(done[1]).toBe(other);
        expect(withSubtaskStatus(done, 'card', 'two', 'done', 9)[0]).toBe(done[0]);
    });

    it('puts one after another or on top, which changes its note alone', () => {
        const place = (id: string, after: string | null) =>
            withSubtaskPlaced(book, 'card', id, after, 7);
        const moved = place('one', 'two');
        expect(parts(moved).card).toEqual(['two', 'one', 'three']);
        expect(moved[0].edited).toBe(7);
        expect(moved[1]).toBe(other);
        expect(parts(place('three', null)).card).toEqual(['three', 'one', 'two']);
        // where it is already
        expect(place('two', 'one')[0]).toBe(card);
        expect(place('one', null)[0]).toBe(card);
    });

    it('lets into another only a note without sub-tasks', () => {
        expect([card, testNote('single')].map(canNest)).toEqual([false, true]);
    });

    it('makes a note the last sub-task of another, begun or done as it was', () => {
        const kept: Record<NoteStatus, SubtaskStatus> = {
            todo: 'todo',
            in_progress: 'in_progress',
            question: 'todo',
            to_confirm: 'todo',
            done: 'done',
        };
        for (const [status, inside] of Object.entries(kept)) {
            const statuses = begun(status as NoteStatus);
            const single = testNote('single', { text: 'say', images: [image], statuses });
            const nested = withNested([...book, single], single, 'card', 7);
            expect(find(nested, 'single')).toBeUndefined();
            expect(nested[0].subtasks[3]).toEqual(
                part('single', { text: 'say', status: inside, images: [image] }),
            );
            expect(nested[0].edited).toBe(7);
        }
    });

    it('makes a sub-task a note from then on, right below its own, with its status', () => {
        const one = part('one', { text: 'say', images: [image], status: 'done' });
        const notes = [testNote('card', { subtasks: [one] }), other];
        const out = withTakenOut(notes, 'card', one, 'shop', 7);
        expect(parts(out)).toEqual({ card: [], other: ['theirs'], one: [] });
        expect(find(out, 'one')).toEqual(
            testNote('one', {
                position: 0.5,
                text: 'say',
                edited: 7,
                statuses: begun('done', 7),
                images: [image],
            }),
        );
        // where notes have no status
        const inbox = withTakenOut(notes, 'card', one, INBOX_BOOK, 7);
        expect(find(inbox, 'one')?.statuses).toEqual(begun('todo', 7));
    });

    it('puts a sub-task back in its place with what was written since', () => {
        const was = part('two', { status: 'in_progress' });
        const notes = [{ ...card, subtasks: [card.subtasks[0], was, card.subtasks[2]] }, other];
        const out = withTakenOut(notes, 'card', was, 'shop', 7);
        const written = out.map((note) =>
            note.id === 'two' ? { ...note, text: 'more', images: [image] } : note,
        );
        const back = withSubtaskBack(written, 'card', was, 1, 9);
        expect(parts(back)).toEqual({ card: ['one', 'two', 'three'], other: ['theirs'] });
        expect(back[0].subtasks[1]).toEqual({ ...was, text: 'more', images: [image] });

        // from the note it was put into by then, or as it was once gone
        const [made] = out.filter(({ id }) => id === 'two');
        const elsewhere = withNested(out, made, 'other', 8);
        expect(parts(elsewhere).other).toEqual(['theirs', 'two']);
        expect(parts(withSubtaskBack(elsewhere, 'card', was, 1, 9))).toEqual(parts(notes));
        const gone = [testNote('card')];
        expect(withSubtaskBack(gone, 'card', was, 2, 9)[0].subtasks).toEqual([was]);
    });

    it('makes a sub-task the note it was, with what was written since', () => {
        const single = testNote('single', { position: 5, statuses: begun('question', 1) });
        const nested = withNested([...book, single], single, 'card', 7);
        const written = nested.map((note) => ({
            ...note,
            subtasks: note.subtasks.map((each) =>
                each.id === 'single' ? { ...each, text: 'more' } : each,
            ),
        }));
        const back = withNoteBack(written, single, 9);
        expect(find(back, 'single')).toEqual({ ...single, text: 'more' });
        expect(parts(back)).toEqual({ ...parts(book), single: [] });
        // as it was, once gone
        expect(find(withNoteBack(book, single, 9), 'single')).toEqual(single);
    });

    it('keeps on a note still there what was written since, and its record if asked', () => {
        const statuses = begun('done', 8);
        const now = testNote('card', { position: 9, text: 'more', statuses });
        const notes = withSubtask([now, other], 'card', part('new'), 8);
        const { note, rest } = takenBack(notes, card, true, 9);
        expect(rest).toEqual([other]);
        expect(note).toEqual({ ...notes[0], position: 0 });
        expect(takenBack(notes, card, false, 9).note.statuses).toEqual(card.statuses);
    });
});
