import type { Note } from './notes.types';

/**
 * A note for a test: to do, on top of the list `g`, written at time 0, its id as its text, but for
 * what `fields` say.
 */
export function testNote(id: string, fields: Partial<Note> = {}): Note {
    return {
        id,
        list: 'g',
        position: 0,
        text: id,
        edited: 0,
        status: 'todo',
        since: 0,
        images: [],
        ...fields,
    };
}
