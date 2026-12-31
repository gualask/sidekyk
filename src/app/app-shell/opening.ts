import { INBOX_BOOK, inboxFieldTarget } from '@/modules/notes';
import { useCurrentProjects } from '@/modules/projects';
import type { useProjectEntry } from '../project-entry';
import type { Navigation } from './navigation';

/**
 * Where a project or a row at all projects leads. A project with a folder: its panel (one of several
 * asks which); one without: its row selected at all projects. A row entered: a project's panel, else
 * where a note is written in it: the Inbox's field, a project's new card (`openNewNote`). A project
 * is looked up in the list as it is now: opened right after the list changed (a folder located), the
 * render's may not have it.
 */
export function useOpening({
    entry,
    nav,
    openNewNote,
}: {
    entry: Pick<ReturnType<typeof useProjectEntry>, 'select' | 'enter'>;
    nav: Pick<Navigation, 'zoom' | 'toNotes'>;
    openNewNote: () => void;
}) {
    const currentList = useCurrentProjects();
    const projectNow = (id: string) => currentList()?.projects.find((each) => each.id === id);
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
        if (row === null) nav.toNotes(INBOX_BOOK, inboxFieldTarget());
        else openNewNote();
    };
    return { openProject, openRow };
}
