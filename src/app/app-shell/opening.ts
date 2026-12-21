import { INBOX_BOOK, newNoteTarget } from '@/modules/notes';
import { useCurrentProjects } from '@/modules/projects';
import type { useProjectEntry } from '../project-entry';
import type { Navigation } from './navigation';

/**
 * Where a project, a row at all projects or `⌘N` leads. A project with a folder: its panel (one
 * of several asks which); one without: its row selected at all projects. A row entered: a
 * project's panel, else its notes' field (the Inbox's, a project's without folder). `⌘N`: at all
 * projects the notes' field of the row selected, at a project's panel the box over it
 * (`openNoteBox`). A project is looked up in the list as it is now: opened right after the list
 * changed (a folder located), the render's may not have it.
 */
export function useOpening({
    entry,
    nav,
    openNoteBox,
}: {
    entry: Pick<ReturnType<typeof useProjectEntry>, 'selected' | 'select' | 'enter'>;
    nav: Pick<Navigation, 'level' | 'zoom' | 'toNotes'>;
    openNoteBox: () => void;
}) {
    const currentList = useCurrentProjects();
    const projectNow = (id: string) => currentList()?.projects.find((each) => each.id === id);
    // the notes' field of a row at all projects: a project's, or the Inbox's (null)
    const toField = (row: string | null) => nav.toNotes(row ?? INBOX_BOOK, newNoteTarget());
    const openProject = (projectId: string) => {
        if (projectNow(projectId)?.folders.length === 0) {
            entry.select(projectId);
            nav.zoom(0);
            return;
        }
        entry.enter(projectId, () => nav.zoom(1));
    };
    const openRow = (row: string | null) => {
        if (row !== null && (projectNow(row)?.folders.length ?? 0) > 0) {
            openProject(row);
            return;
        }
        entry.select(row);
        toField(row);
    };
    const newNote = () => {
        if (nav.level === 1) openNoteBox();
        else toField(entry.selected);
    };
    return { openProject, openRow, newNote };
}
