import type { PanelTarget } from '@/shared/panels/panel';

/**
 * What the app asked to be shown, until it is taken (`docs/architecture.md`, Frontend): a change
 * to what shows, delivered once, never kept as what shows. Addressed by level: at all projects
 * the notes of a book (a list, a note, the field), at a project's panel that panel, of the project
 * and of one folder of it (null: whichever shows).
 */
export type Asked = NotesAsked | PanelAsked;

/** What the notes of a book are asked at all projects (level 0). */
interface NotesAsked {
    level: 0;
    book: string;
    target: PanelTarget;
}

/** What a panel of a project is asked (level 1). */
interface PanelAsked {
    level: 1;
    project: string;
    folder: string | null;
    panel: string;
    target: PanelTarget;
}

/** Where a panel is: its project and the folder on screen. */
interface PanelPlace {
    project: string | null;
    folder: string | null;
    panel: string;
}

/**
 * The target a panel gets: what is asked of it, while its project and folder show; nothing for
 * any other panel. A request for a project not on screen yet waits for it.
 */
export function targetFor(asked: Asked | null, place: PanelPlace): PanelTarget | null {
    if (asked?.level !== 1 || asked.panel !== place.panel || asked.project !== place.project) {
        return null;
    }
    if (asked.folder !== null && asked.folder !== place.folder) return null;
    return asked.target;
}

/** The target the notes of `book` get at all projects; nothing while another book shows. */
export function notesTargetFor(asked: Asked | null, book: string): PanelTarget | null {
    return asked?.level === 0 && asked.book === book ? asked.target : null;
}

/** What is asked once `target` was taken: nothing, unless a newer request replaced it. */
export function taken(asked: Asked | null, target: PanelTarget): Asked | null {
    return asked?.target === target ? null : asked;
}
