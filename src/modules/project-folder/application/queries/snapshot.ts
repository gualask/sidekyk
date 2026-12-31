import { type UseQueryResult, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ProjectFolder } from '@/shared/projects/project-info';
import type { RepositorySnapshot, RepositorySummary } from '../../domain/project-folder.types';
import { type ProjectFolderPort, useProjectFolderPort } from '../project-folder.port';
import { useFolderKinds } from './folder-kind';
import { projectFolderKeys, whenOld } from './project-folder-keys';

/** A repository's snapshot; none read for a folder without git (`repository` false). */
export function useRepositorySnapshot(folderId: string, repository: boolean) {
    const port = useProjectFolderPort();
    const queryClient = useQueryClient();
    return useQuery({
        queryKey: projectFolderKeys.snapshot(folderId),
        queryFn: async () => {
            const snapshot = await port.getSnapshot(folderId);
            // the same git output, so the breadcrumb needs no call of its own
            queryClient.setQueryData(projectFolderKeys.summary(folderId), snapshot.summary);
            return snapshot;
        },
        enabled: repository,
    });
}

/** A folder's snapshot as last read, if any, without reading one or watching for the next. */
export function useSnapshotOf(): (folderId: string) => RepositorySnapshot | undefined {
    const queryClient = useQueryClient();
    return (folderId) => queryClient.getQueryData(projectFolderKeys.snapshot(folderId));
}

/** A repository at a glance, for its project's row: read again as it shows, unless just read. */
export function useRepositorySummary(folderId: string) {
    return useQuery(summaryQuery(useProjectFolderPort(), folderId));
}

/** The same for the repository Files shows: its snapshot brings it, never fetched on its own. */
export function useSummaryOfSnapshot(folderId: string) {
    return useQuery({ ...summaryQuery(useProjectFolderPort(), folderId), enabled: false });
}

/**
 * The read of a repository's summary: one cache entry, whoever asks, kept until something says it
 * changed: the watcher, for the folder on screen; the window coming back, when an agent may have
 * worked on any project meanwhile; or the rows of all projects showing (`whenOld`). The other
 * projects are not watched: nothing runs for them while nobody looks.
 */
function summaryQuery(port: ProjectFolderPort, folderId: string) {
    return {
        queryKey: projectFolderKeys.summary(folderId),
        queryFn: () => port.getSummary(folderId),
        staleTime: Number.POSITIVE_INFINITY,
        refetchOnMount: whenOld,
    } as const;
}

/**
 * The summaries of a project's repositories among its folders, for its row: each read again as
 * it shows unless its last read is recent, never starting a stopped WSL distro. A folder without
 * git has none, and one whose kind is not read yet none yet.
 */
export function useRepositorySummaries(
    folders: readonly ProjectFolder[],
): { folder: ProjectFolder; summary: UseQueryResult<RepositorySummary> }[] {
    const port = useProjectFolderPort();
    const kinds = useFolderKinds(folders);
    const repositories = folders.filter((_, index) => kinds[index].kind === 'repository');
    const summaries = useQueries({
        queries: repositories.map((folder) => summaryQuery(port, folder.id)),
    });
    return repositories.map((folder, index) => ({ folder, summary: summaries[index] }));
}
