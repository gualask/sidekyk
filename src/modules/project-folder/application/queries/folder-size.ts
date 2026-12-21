import { useQuery } from '@tanstack/react-query';
import { useCallback } from 'react';
import type { FolderSize } from '../../domain/project-folder.types';
import { useProjectFolderPort } from '../project-folder.port';
import { projectFolderKeys } from './project-folder-keys';

/** The room a folder takes on disk, as the top bar shows it. */
export interface FolderSizeRead {
    /** The last sum, undefined until one ends with an answer (`answer`). */
    size: FolderSize | undefined;
    summing: boolean;
    /** The last sum failed; null while it is summed again. */
    error: Error | null;
    /** Sums it again. */
    sum: () => void;
}

/**
 * The room the folder on screen takes on disk, as the top bar shows it: summed once in the
 * session, then only when asked (`sum`). A change on disk leaves it alone, its key outside
 * `projectFolderKeys.of`. A walk with no answer (`answer`) is summed again as the folder shows.
 */
export function useFolderSize(folderId: string): FolderSizeRead {
    const port = useProjectFolderPort();
    const query = useQuery({
        queryKey: projectFolderKeys.size(folderId),
        queryFn: () => port.getFolderSize(folderId),
        staleTime: ({ state }) => (answer(state.data) ? Number.POSITIVE_INFINITY : 0),
        gcTime: Number.POSITIVE_INFINITY,
    });
    const { refetch } = query;
    const sum = useCallback(() => void refetch(), [refetch]);
    return {
        size: answer(query.data),
        summing: query.isFetching,
        error: query.isFetching ? null : query.error,
        sum,
    };
}

/** A walk stopped as its folder left the screen, for another, holds no answer. */
function answer(size: FolderSize | undefined): FolderSize | undefined {
    return size?.cut === 'cancelled' ? undefined : size;
}
