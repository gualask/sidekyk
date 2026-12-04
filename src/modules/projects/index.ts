export { useFolderOnScreen, useRelocateFolder } from './application/project-folders';
export { DEFAULT_TILES_LAYOUT, useProjectLayout } from './application/project-layout';
export { type ProjectsPort, ProjectsProvider } from './application/projects.port';
export {
    useActivateProject,
    useCurrentProjects,
    useProjects,
    useProjectsChangeSubscription,
    useRemoveProject,
} from './application/projects.queries';
export {
    type FolderChoice,
    type Opened,
    PROJECTS_CHANGED_EVENT,
    type ProjectList,
    type ProjectsChangedEvent,
    type TilesLayout,
} from './domain/project.types';
export { activeProject, neighbourProject } from './domain/project-list';
export { ProjectsOverview } from './interfaces/ProjectsOverview';

/** A project's name and folders, to change; loaded with its first opening. */
export const loadEditProjectDialog = () => import('./interfaces/EditProjectDialog');
