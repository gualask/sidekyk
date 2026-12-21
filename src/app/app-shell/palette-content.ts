import { type ComponentProps, useCallback } from 'react';
import { INBOX_BOOK, notesTarget } from '@/modules/notes';
import { filesPanel, fileTarget, useShownFile } from '@/modules/project-folder';
import type { ProjectList } from '@/modules/projects';
import type { loadCommandPalette, PaletteActions, PaletteBook } from '@/modules/search';
import { useTranslation } from '@/shared/i18n';
import type { ProjectFolder, ProjectInfo } from '@/shared/projects/project-info';
import { remoteMachine } from '@/shared/projects/project-place';
import type { Navigation } from './navigation';

type PaletteProps = ComponentProps<
    Awaited<ReturnType<typeof loadCommandPalette>>['CommandPalette']
>;

/** What the palette offers and opens: its props but its own state (open, mode, first text). */
export type PaletteContent = Omit<
    PaletteProps,
    'open' | 'onOpenChange' | 'mode' | 'onModeChange' | 'initialText'
>;

/**
 * What the command palette offers from where the window is, and where each thing it finds opens:
 * the project on screen's files and notes, or at all projects every book's.
 */
export function usePaletteContent({
    open,
    list,
    project,
    folder,
    hasFiles,
    stopped,
    nav,
    select,
    openProject,
}: {
    /** The palette is open: only then is the file shown worked out. */
    open: boolean | null;
    list: ProjectList | undefined;
    project: ProjectInfo | null;
    folder: ProjectFolder | null;
    /** The folder on screen shows in Files: read, its WSL distro not stopped. */
    hasFiles: boolean;
    /** The folder's WSL distro is stopped. */
    stopped: boolean;
    nav: Pick<Navigation, 'level' | 'toPanel' | 'toNotes'>;
    /** Selects a row at all projects: a project's, or null for the Inbox's. */
    select: (row: string | null) => void;
    openProject: (projectId: string) => void;
}): PaletteContent {
    const i18n = useTranslation();
    const { level, toPanel, toNotes } = nav;
    // the file shown, whose lines found come first: worked out only while the palette is open
    const shownFile = useShownFile(level > 0 ? (folder?.id ?? null) : null);
    // the books of the lists and notes the palette finds at all projects
    const books = useCallback(
        (book: string): PaletteBook =>
            book === INBOX_BOOK
                ? { name: i18n.t('inbox.title'), inbox: true }
                : {
                      name: list?.projects.find((p) => p.id === book)?.name ?? '',
                      inbox: false,
                  },
        [list, i18n],
    );
    const actions: PaletteActions = {
        openProject,
        // in Files, the project's panel
        openFile: (path, find) => {
            if (hasFiles) toPanel(filesPanel, fileTarget(path, find ?? null));
        },
        // at all projects, the row of their book selected: the Inbox's, or the project's
        openNotes: (book, notesList, note) => {
            select(book === INBOX_BOOK ? null : book);
            toNotes(book, notesTarget(notesList, note));
        },
    };

    return {
        projectName: project?.name ?? null,
        projectId: level > 0 ? (project?.id ?? null) : null,
        filesFolder: hasFiles ? (folder?.id ?? null) : null,
        // the distro to start before the project's files are searched, while it is stopped
        stoppedDistro: stopped && folder ? remoteMachine(folder) : null,
        currentFile: open ? shownFile() : null,
        books,
        actions,
    };
}
