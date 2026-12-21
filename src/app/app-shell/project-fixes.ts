import { useMemo } from 'react';
import { useReadFolderAgain } from '@/modules/project-folder';
import { useRelocateFolder } from '@/modules/projects';
import type { ProjectInfo } from '@/shared/projects/project-info';
import type { ProjectFixes } from '../problems';

/**
 * What a project's problems do, wired to the app: a folder located again (then its project
 * opened), the project removed through its dialog, a folder read again once fixed outside.
 */
export function useProjectFixes({
    openProject,
    remove,
}: {
    openProject: (projectId: string) => void;
    remove: (project: ProjectInfo) => void;
}): ProjectFixes {
    const readAgain = useReadFolderAgain();
    const { mutate: relocate } = useRelocateFolder({ readAgain, open: openProject });
    return useMemo(
        () => ({
            locate: (folder) => relocate(folder.id),
            remove,
            retry: (folder) => readAgain(folder.id),
        }),
        [relocate, readAgain, remove],
    );
}
