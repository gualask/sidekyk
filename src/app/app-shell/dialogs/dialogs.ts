import { useCallback, useState } from 'react';
import type { PaletteMode } from '@/modules/search';
import type { ProjectFolder, ProjectInfo } from '@/shared/projects/project-info';

/** The dialogs open one at a time, each in place of the others. */
type MainDialog = 'settings' | 'palette' | 'newNote';

/** What the command palette opens on. */
interface PaletteStart {
    mode: PaletteMode;
    /** Empty, or a find bar's text taken to the project's files. */
    text: string;
}

/** Which dialogs are open over the workspace, and the ways to open and close them. */
export type Dialogs = ReturnType<typeof useDialogs>;

/**
 * The dialogs over the workspace: the settings, the command palette and a new note's box, one at a
 * time (the box keeps what was written); the shortcuts, a project's to remove or to edit, the
 * branch to switch a folder to.
 */
export function useDialogs() {
    const [main, setMain] = useState<MainDialog | null>(null);
    const [palette, setPalette] = useState<PaletteStart>({ mode: 'names', text: '' });
    const [helpOpen, setHelpOpen] = useState(false);
    // a project to remove, once asked what to do with its notes
    const [removing, setRemoving] = useState<ProjectInfo | null>(null);
    // a project whose name and folders change: from its row, or from its folders in the top bar
    const [editing, setEditing] = useState<ProjectInfo | null>(null);
    // a folder whose branch is switched, from its branch in the top bar
    const [branching, setBranching] = useState<ProjectFolder | null>(null);
    const openSettings = useCallback(() => setMain('settings'), []);
    const openPalette = (mode: PaletteMode, text: string) => {
        setPalette({ mode, text });
        setMain('palette');
    };

    return {
        /** The one open of those one at a time. */
        main,
        /** Closes `dialog`; one that another took the place of is closed already. */
        close: (dialog: MainDialog) => setMain((open) => (open === dialog ? null : open)),
        openSettings,
        toggleSettings: () => setMain((open) => (open === 'settings' ? null : 'settings')),
        palette,
        setPaletteMode: (mode: PaletteMode) => setPalette((current) => ({ ...current, mode })),
        /** The palette's other key switches what it looks for, its own key closes it. */
        togglePalette: (mode: PaletteMode) => {
            if (main === 'palette' && palette.mode === mode) setMain(null);
            else openPalette(mode, '');
        },
        /** A file's find bar looks further, in all the project's files. */
        findInFiles: (text: string) => openPalette('contents', text),
        openNewNote: () => setMain('newNote'),
        helpOpen,
        setHelpOpen,
        toggleHelp: () => setHelpOpen((open) => !open),
        removing,
        setRemoving,
        editing,
        setEditing,
        branching,
        setBranching,
    };
}
