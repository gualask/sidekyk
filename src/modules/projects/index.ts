export { useFolderOnScreen, useRelocateFolder } from './application/project-folders';
export { type ProjectsPort, ProjectsProvider } from './application/projects.port';
export {
    useActivateProject,
    useCurrentProjects,
    useProjects,
    useProjectsChangeSubscription,
    useRemoveProject,
} from './application/projects.queries';
export { isParent } from './domain/new-project';
export {
    type FolderChoice,
    type Opened,
    PROJECTS_CHANGED_EVENT,
    type ProjectList,
} from './domain/project.types';
export { neighbourProject, neighbourRow } from './domain/project-list';
export { ProjectsColumn } from './interfaces/ProjectsColumn';

/** A project's name and folders, to change; loaded with its first opening. */
export const loadEditProjectDialog = () => import('./interfaces/EditProjectDialog');
