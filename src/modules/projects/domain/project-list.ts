import type { ProjectList } from './project.types';

/**
 * The row `step` places from `row` at all projects, whose rows are the Inbox's (null) first, then
 * each project's id: going round at either end (`round`, as `[`/`]`), else undefined past one (as
 * the arrows). A row not in the list starts from the Inbox's.
 */
export function neighbourRow(
    list: ProjectList,
    row: string | null,
    step: 1 | -1,
    round: boolean,
): string | null | undefined {
    const rows = [null, ...list.projects.map((project) => project.id)];
    const at = Math.max(0, rows.indexOf(row));
    const next = at + step;
    if (round) return rows[(next + rows.length) % rows.length];
    return next < 0 || next >= rows.length ? undefined : rows[next];
}

/**
 * The id of the project with a folder `step` places from the one on screen, going round at either
 * end: those without folder have no panels to switch to. Null when there is no other.
 */
export function neighbourProject(list: ProjectList, step: 1 | -1): string | null {
    const withFolder = list.projects.filter((project) => project.folders.length > 0);
    const count = withFolder.length;
    const at = withFolder.findIndex((project) => project.id === list.active);
    if (count < 2 || at < 0) return null;
    return withFolder[(at + step + count) % count].id;
}
