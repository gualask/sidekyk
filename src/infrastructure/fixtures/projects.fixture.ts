import { AVATAR_COLORS } from '@/shared/projects/avatar';
import type { ProjectFolder, ProjectInfo, ProjectLocation } from '@/shared/projects/project-info';
import { newId } from './new-id';

/** A folder found at `location`, with a new id, as the backend makes one for a project. */
export function newFolder(location: ProjectLocation): ProjectFolder {
    return { ...location, id: newId() };
}

/** A new project with the folders at `locations`; its avatar of `color`, its letters the name's. */
export function newProject(
    name: string,
    locations: readonly ProjectLocation[],
    color: number,
): ProjectInfo {
    return {
        id: newId(),
        name,
        folders: locations.map(newFolder),
        avatar: { color, letters: null },
    };
}

/** The project following the folder at `root`, if one does. */
export function projectAt(projects: readonly ProjectInfo[], root: string): ProjectInfo | undefined {
    return projects.find((p) => p.folders.some((f) => f.root === root));
}

/** A project on this machine (`newProject`). */
export function localProject(root: string, name: string, color: number): ProjectInfo {
    return newProject(name, [{ kind: 'local', root }], color);
}

/** A project in a WSL distro (`newProject`). */
export function wslProject(distro: string, root: string, name: string, color: number): ProjectInfo {
    return newProject(name, [{ kind: 'wsl', distro, root }], color);
}

/**
 * A new project's color beside `projects`, as `ProjectList::next_color`: the one fewest of them
 * have, the first on a tie.
 */
export function nextColor(projects: readonly ProjectInfo[]): number {
    const having = (color: number) => projects.filter((p) => p.avatar.color === color).length;
    return AVATAR_COLORS.reduce((least, color) => (having(color) < having(least) ? color : least));
}
