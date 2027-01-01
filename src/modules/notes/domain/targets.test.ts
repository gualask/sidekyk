import { describe, expect, it } from 'vitest';
import { inboxFieldTarget, notesShownBy, notesTarget } from './targets';

describe('notes targets', () => {
    it('carries a note or one of its sub-tasks, or the field to write in, and refuses the rest', () => {
        const note = { note: 'n1', subtask: null };
        const subtask = { note: 'n1', subtask: 's1' };
        expect(notesShownBy(notesTarget(note))).toEqual({ part: note, write: false });
        expect(notesShownBy(notesTarget(subtask))).toEqual({ part: subtask, write: false });
        expect(notesShownBy(inboxFieldTarget())).toEqual({ part: null, write: true });
        expect(notesShownBy({ key: '{"path":"a.ts"}' })).toBeNull();
        expect(notesShownBy({ key: '{"part":{"note":"n1"},"write":false}' })).toBeNull();
        expect(notesShownBy({ key: 'not json' })).toBeNull();
    });
});
