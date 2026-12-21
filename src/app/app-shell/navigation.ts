import { useCallback, useState } from 'react';
import type { ProjectList } from '@/modules/projects';
import type { PanelDefinition, PanelTarget } from '@/shared/panels/panel';
import type { ProjectFolder, ProjectInfo } from '@/shared/projects/project-info';
import { zoomTransition } from '@/shared/ui/zoom-transition';
import { type Asked, taken } from '../asked';
import type { ZoomLevel } from '../zoom-level';

/** Where the window is, and every move from there. */
export type Navigation = ReturnType<typeof useNavigation>;

/**
 * Where the window is: its level, and what the notes at all projects or the project's panel were
 * asked to show, until they take it; and every move between the levels.
 */
export function useNavigation({
    list,
    project,
    folder,
}: {
    list: ProjectList | undefined;
    project: ProjectInfo | null;
    /** The project's folder on screen; null without folder. */
    folder: ProjectFolder | null;
}) {
    // the app opens at all projects, the one shown last selected; without projects it stays there
    const [zoomLevel, setLevel] = useState<ZoomLevel>(0);
    // what the notes or the panel were asked to show (a file picked in the palette), until taken
    const [request, setRequest] = useState<Asked | null>(null);
    const targetTaken = useCallback(
        (target: PanelTarget) => setRequest((current) => taken(current, target)),
        [],
    );
    // the level kept follows the one shown, so another project opens at the level seen: a
    // project's panel needs one on screen with a folder (several, none picked: one gone)
    const level: ZoomLevel = project && folder ? zoomLevel : 0;
    if (list && level !== zoomLevel) setLevel(level);

    /**
     * Every change of level goes through here, so it animates the same way everywhere, with what
     * the level is asked to show: at the level shown, a request replaces the one waiting; to
     * another, what was asked and not taken is forgotten.
     */
    const go = (next: ZoomLevel, asked: Asked | null) => {
        if (next === level) {
            if (asked) setRequest(asked);
            return;
        }
        zoomTransition(() => {
            setLevel(next);
            setRequest(asked);
        });
    };

    return {
        level,
        request,
        targetTaken,
        zoom: (next: ZoomLevel) => go(next, null),
        zoomOut: () => go(0, null),
        /**
         * The project's panel `panel` asked to show `target`, from all projects zoomed in: of the
         * project on screen, or of `of`, the one being entered (its folder; null, whichever shows).
         */
        toPanel: (
            panel: PanelDefinition,
            target: PanelTarget,
            of: { project: string; folder: string | null } | null = null,
        ) => {
            const at = of ?? (project ? { project: project.id, folder: folder?.id ?? null } : null);
            if (at) go(1, { level: 1, ...at, panel: panel.id, target });
        },
        /**
         * The notes of `book` at all projects, asked to show `target`: a list, a note, the field;
         * from a project's panel, zoomed out.
         */
        toNotes: (book: string, target: PanelTarget) => go(0, { level: 0, book, target }),
    };
}
