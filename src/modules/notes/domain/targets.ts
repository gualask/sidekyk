import type { PanelTarget } from '@/shared/panels/panel';
import type { NotePart } from './notes.types';

/**
 * What Notes is asked to show: one of its notes to bring into view, or a sub-task of one, and
 * whether the field to write in takes the focus (the Inbox's: a project's notes have none).
 */
export interface NotesShown {
    part: NotePart | null;
    write: boolean;
}

/** Asks Notes to bring one of its notes into view, or a sub-task of one. */
export function notesTarget(part: NotePart): PanelTarget {
    const shown: NotesShown = { part, write: false };
    return { key: JSON.stringify(shown) };
}

/** Asks the Inbox's notes for their field. */
export function inboxFieldTarget(): PanelTarget {
    const shown: NotesShown = { part: null, write: true };
    return { key: JSON.stringify(shown) };
}

function isPart(value: unknown): value is NotePart {
    return (
        typeof value === 'object' &&
        value !== null &&
        'note' in value &&
        typeof value.note === 'string' &&
        'subtask' in value &&
        (value.subtask === null || typeof value.subtask === 'string')
    );
}

function isShown(value: unknown): value is NotesShown {
    return (
        typeof value === 'object' &&
        value !== null &&
        'part' in value &&
        (value.part === null || isPart(value.part)) &&
        'write' in value &&
        typeof value.write === 'boolean'
    );
}

/** What a target asks Notes to show, or null when it is not one of Notes'. */
export function notesShownBy(target: PanelTarget): NotesShown | null {
    try {
        const value: unknown = JSON.parse(target.key);
        return isShown(value) ? value : null;
    } catch {
        return null;
    }
}
