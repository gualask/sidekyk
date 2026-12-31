import {
    type DefinedUseQueryResult,
    type QueryState,
    useMutation,
    useQueries,
    useQuery,
    useQueryClient,
} from '@tanstack/react-query';
import { hasErrorCode } from '@/shared/errors/app-error';
import type { ProjectFolder } from '@/shared/projects/project-info';
import type { FolderKind } from '../../domain/project-folder.types';
import { type ProjectFolderPort, useProjectFolderPort } from '../project-folder.port';
import { projectFolderKeys, whenOld } from './project-folder-keys';

/**
 * What a folder of a project is, for the panels it has: `null` without folder, `waiting` until
 * first read, well or not; read again, it keeps its answer until the next. No git runs, so it
 * answers at once. Never starts a stopped WSL distro, for a row or for the project opened:
 * `stopped` says so, and `useStartFolder` starts it. A kind that cannot be read otherwise counts
 * as a repository: its panels and the problems tell why.
 */
export function useFolderKind(folder: ProjectFolder | null): FolderKindState {
    const port = useProjectFolderPort();
    const folderId = folder?.id ?? null;
    const query = useQuery({
        ...folderKindQuery(port, folderId ?? ''),
        enabled: folderId !== null,
    });
    if (!folderId) return { kind: null, waiting: false, stopped: false };
    return folderKindState(query);
}

/** What a folder is as its panels take it (`useFolderKind`). */
interface FolderKindState {
    kind: FolderKind | null;
    waiting: boolean;
    stopped: boolean;
}

/**
 * The read of a folder's kind: one cache entry, whoever asks. Before its first read it holds what
 * an unreadable kind counts as, because a query with no data forgets its failure while it reads
 * again: whoever shows a panel by the kind would take it away meanwhile, and the panel, asking for
 * the kind as it comes back, would start that over without end.
 */
function folderKindQuery(port: ProjectFolderPort, folderId: string) {
    return {
        queryKey: projectFolderKeys.kind(folderId),
        queryFn: () => port.getFolderKind(folderId, false),
        initialData: 'repository',
        initialDataUpdatedAt: 0,
        staleTime: ({ state }: { state: QueryState<unknown> }) =>
            state.dataUpdateCount === 0 ? 0 : Number.POSITIVE_INFINITY,
    } as const;
}

function folderKindState(query: DefinedUseQueryResult<FolderKind>): FolderKindState {
    if (!query.isFetched) return { kind: null, waiting: true, stopped: false };
    if (query.isError) {
        const stopped = hasErrorCode(query.error, 'distro_stopped');
        return { kind: 'repository', waiting: false, stopped };
    }
    return { kind: query.data, waiting: false, stopped: false };
}

/** What each of `folders` is, in their order, for a row: an old read is made again (`whenOld`). */
export function useFolderKinds(folders: readonly ProjectFolder[]): FolderKindState[] {
    const port = useProjectFolderPort();
    return useQueries({
        queries: folders.map((folder) => ({
            ...folderKindQuery(port, folder.id),
            refetchOnMount: whenOld,
        })),
    }).map(folderKindState);
}

/**
 * What a project's folders are, together, for its row's panels: a repository when one of them
 * is, else without git; `null` without folders, `waiting` until each is read. Never starts a
 * stopped WSL distro.
 */
export function useProjectKind(folders: readonly ProjectFolder[]): {
    kind: FolderKind | null;
    waiting: boolean;
} {
    const states = useFolderKinds(folders);
    if (folders.length === 0) return { kind: null, waiting: false };
    const waiting = states.some((state) => state.waiting);
    const repository = states.some((state) => state.kind === 'repository');
    return { kind: repository ? 'repository' : 'plain', waiting };
}

/**
 * Starts the stopped WSL distro that holds a folder of a project, as its Start button asks: the
 * one read that may, its answer the folder's kind.
 */
export function useStartFolder(folderId: string) {
    const port = useProjectFolderPort();
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: () => port.getFolderKind(folderId, true),
        onSuccess: (kind) => queryClient.setQueryData(projectFolderKeys.kind(folderId), kind),
    });
}
