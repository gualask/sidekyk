import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
    type ProjectList,
    useActivateProject,
    useCurrentProjects,
    useFolderOnScreen,
} from '@/modules/projects';
import { folderOnScreen, type ProjectInfo } from '@/shared/projects/project-info';

/**
 * How long a row selected at all projects rests before its project is put on screen: holding `↓`
 * over the rows puts one folder on screen, not one a row.
 */
export const SETTLE_MS = 150;

/**
 * A project entered, on screen while the list catches up: until the list has it on screen, or
 * another than the one it had (`from`), or its activation fails.
 */
interface Entering {
    projectId: string;
    from: string | null;
}

/** A project of several folders being entered, until a folder is picked; then `then` goes on. */
interface Picking {
    projectId: string;
    then: () => void;
    /** The folders offered, by their ids; null for all. */
    among: readonly string[] | null;
}

/**
 * Which row is selected at all projects, which project and folder are on screen, and every way
 * into a project (`docs/features/project-folders.md`). The folder is the window's to choose, as
 * its zoom level: the one picked of each project for the session, else the project's only one,
 * told to the backend, which watches it. `select` selects a row at once (a project, or null for
 * the Inbox's) and puts it on screen once it rests `SETTLE_MS`. `enter` puts a project on screen
 * at once, its folder told, then does `then` (a zoom, a target), on the folder given, else its
 * only one; one of several asks which first (`picker`), only among the folders given if any (those
 * holding a file a note names), and `Esc` there leaves everything as it was. `enter` looks the
 * project up in the list as it is now, so a folder given at startup opens before the list's first
 * render.
 */
export function useProjectEntry(list: ProjectList | undefined) {
    const currentList = useCurrentProjects();
    const [entering, setEntering] = useState<Entering | null>(null);
    if (
        entering !== null &&
        (list?.active === entering.projectId || list?.active !== entering.from)
    ) {
        setEntering(null);
    }
    const onScreen = entering ? entering.projectId : (list?.active ?? null);
    const project = list?.projects.find((each) => each.id === onScreen) ?? null;
    const [picked, setPicked] = useState<Readonly<Record<string, string>>>({});
    const folder = project ? folderOnScreen(project, picked) : null;
    useFolderOnScreen(folder?.id ?? null);
    const activate = useActivateProject();
    // a row selected, not on screen yet: until it rests, or another way in puts one on screen
    const [pending, setPending] = useState<string | null | undefined>(undefined);
    if (pending !== undefined && list?.active === pending) setPending(undefined);
    const settling = useRef<ReturnType<typeof setTimeout>>(undefined);
    useEffect(() => () => clearTimeout(settling.current), []);
    const select = (row: string | null) => {
        clearTimeout(settling.current);
        setPending(row);
        settling.current = setTimeout(() => activate(row), SETTLE_MS);
    };
    const [picking, setPicking] = useState<Picking | null>(null);

    const pick = (projectId: string, folderId: string) =>
        setPicked((current) => ({ ...current, [projectId]: folderId }));
    const enter = (
        projectId: string,
        then: () => void,
        folderId: string | null = null,
        among: readonly string[] | null = null,
    ) => {
        // the list as it is now: entered right after it changed, the render's has not the project
        const now = currentList();
        const next = now?.projects.find((p) => p.id === projectId);
        if (!now || !next) return;
        if (folderId === null && (among !== null || next.folders.length > 1)) {
            setPicking({ projectId, then, among });
            return;
        }
        if (folderId !== null) pick(projectId, folderId);
        clearTimeout(settling.current);
        // on screen, its row selected, until the list catches up; a row still resting dropped
        flushSync(() => {
            setEntering({ projectId, from: now.active });
            setPending(projectId);
        });
        activate(projectId, () => setEntering(null));
        then();
    };
    const asked = picking ? askedProject(list, picking) : undefined;

    return {
        /** The project on screen: the list's, or the one entered while the list catches up. */
        project,
        folder,
        /** Shows another folder of the project on screen, at the same zoom. */
        showFolder: (folderId: string) => {
            if (project) pick(project.id, folderId);
        },
        enter,
        /** The row selected at all projects: a project's id, or null for the Inbox's. */
        selected: pending !== undefined ? pending : (list?.active ?? null),
        select,
        /** The folder of a project of several asked for, while it is. */
        picker:
            picking && asked
                ? {
                      project: asked,
                      pick: (folderId: string) => {
                          setPicking(null);
                          enter(asked.id, picking.then, folderId);
                      },
                      close: () => setPicking(null),
                  }
                : null,
    };
}

/**
 * The project asked about as the list has it now, which its folders may have changed, with the
 * folders offered; none once it is gone.
 */
function askedProject(list: ProjectList | undefined, picking: Picking): ProjectInfo | undefined {
    const found = list?.projects.find((p) => p.id === picking.projectId);
    const among = picking.among;
    return found && among
        ? { ...found, folders: found.folders.filter((f) => among.includes(f.id)) }
        : found;
}
