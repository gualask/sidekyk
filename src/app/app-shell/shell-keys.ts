import { useState } from 'react';
import { neighbourProject, neighbourRow, type ProjectList } from '@/modules/projects';
import { zoomControlAt } from '@/shared/ui/zoom-transition';
import type { useProjectEntry } from '../project-entry';
import { useWorkspaceKeys } from '../workspace-view/workspace-keys';
import { useZoomGestures } from '../workspace-view/zoom-gestures';
import type { Dialogs } from './dialogs/dialogs';
import type { Navigation } from './navigation';
import type { useOpening } from './opening';

/**
 * The window's keys and zoom gestures, each by the level on screen. Gives what the row selected
 * at all projects takes the focus on as it changes: a field left there gives the focus back.
 */
export function useShellKeys({
    list,
    entry,
    nav,
    dialogs,
    openProject,
    openRow,
    newNote,
}: {
    list: ProjectList | undefined;
    entry: Pick<ReturnType<typeof useProjectEntry>, 'selected' | 'select'>;
    nav: Pick<Navigation, 'level' | 'zoomOut'>;
    dialogs: Pick<Dialogs, 'toggleSettings' | 'togglePalette' | 'toggleHelp'>;
    openProject: (projectId: string) => void;
    openRow: ReturnType<typeof useOpening>['openRow'];
    newNote: () => void;
}): number {
    const [focusRow, setFocusRow] = useState(0);
    const { level } = nav;
    useWorkspaceKeys({
        // at all projects the rows, the Inbox's included, round; at a project's panel, the
        // projects with a folder
        switchProject: (step) => {
            if (!list) return false;
            if (level === 0) {
                const next = neighbourRow(list, entry.selected, step, true);
                if (next === undefined) return false;
                entry.select(next);
                return true;
            }
            const next = neighbourProject(list, step);
            if (next) openProject(next);
            return next !== null;
        },
        // at all projects, `↵` enters the row selected, or focuses its notes' field
        zoomIn: () => {
            if (level === 0) openRow(entry.selected);
        },
        // a field left at all projects gives the focus back to the row selected
        fieldLeft: () => {
            if (level === 0) setFocusRow((count) => count + 1);
        },
        zoomOut: nav.zoomOut,
        toggleSettings: dialogs.toggleSettings,
        togglePalette: dialogs.togglePalette,
        toggleHelp: dialogs.toggleHelp,
        newNote,
    });
    useZoomGestures({
        // at all projects, the row under the pointer zooms in as its `›` would, else the row
        // selected: a project with a folder has its panel, whatever the folder turns out to be
        // (one of several asks which)
        zoomInAt: (target) => {
            const control = zoomControlAt(target);
            if (control) control.click();
            else if (level === 0 && entry.selected !== null) openProject(entry.selected);
        },
        zoomOut: nav.zoomOut,
    });
    return focusRow;
}
