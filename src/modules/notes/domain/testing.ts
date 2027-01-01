import type { Note, NoteStatus } from './notes.types';

/**
 * A note for a test: to do, on top of its book, written at time 0, its id as its text, but for what
 * `fields` say.
 */
export function testNote(id: string, fields: Partial<Note> = {}): Note {
    return {
        id,
        position: 0,
        text: id,
        edited: 0,
        statuses: [{ status: 'todo', since: 0 }],
        images: [],
        subtasks: [],
        ...fields,
    };
}

/** The record of a note made with a status, begun at `since`: `testNote`'s `statuses`. */
export function begun(status: NoteStatus, since = 0): Note['statuses'] {
    return [{ status, since }];
}
