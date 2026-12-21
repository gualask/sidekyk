import { definePanel } from '@/shared/panels/panel';

/** Files, the one panel of a folder's files: their changes and their tree, and the viewer. */
export const filesPanel = definePanel({
    id: 'files',
    load: () => import('./interfaces/files/FilesWorkspace'),
    pick: (module) => module.FilesWorkspace,
    summary: {
        load: () => import('./interfaces/summary/FilesSummary'),
        pick: (module) => module.FilesSummary,
    },
});

/**
 * Stands in for Files while the WSL distro that holds the folder is stopped, its button the only
 * thing that starts it: once started, Files takes its place.
 */
export const startPanel = definePanel({
    id: 'start',
    load: () => import('./interfaces/StartFolder'),
    pick: (module) => module.StartFolder,
});
