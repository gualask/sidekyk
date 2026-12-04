import { useInfiniteQuery, useQueries, useQuery } from '@tanstack/react-query';
import { mergedActivity } from '../../domain/history/activity';
import { commitRequest } from '../../domain/history/commits';
import type { Commit, CommitFileDiffRequest } from '../../domain/project-folder.types';
import { type ProjectFolderPort, useProjectFolderPort } from '../project-folder.port';
import { commitKeys, projectFolderKeys } from './project-folder-keys';

/**
 * The graph's commits, a page at a time, read only while `open`: the section is closed until
 * asked for, and costs nothing until then. The next page is read when the list reaches the end
 * of those read; a change of HEAD or refs reads the pages read again.
 */
export function useRecentCommits(folderId: string, open: boolean) {
    const port = useProjectFolderPort();
    return useInfiniteQuery({
        queryKey: projectFolderKeys.commits(folderId),
        queryFn: ({ pageParam }) => port.getRecentCommits(folderId, pageParam),
        initialPageParam: 0,
        getNextPageParam: (last, pages) =>
            last.more ? pages.reduce((read, page) => read + page.commits.length, 0) : undefined,
        enabled: open,
    });
}

/** A repository's chart of commits: its folder, and its HEAD, which names what it read. */
export interface ActivitySource {
    folderId: string;
    head: string | null;
}

/**
 * The lines each commit of a repository's branch on screen changed since `since`: read once for a
 * HEAD and a first day, again only when either moves. None before the first commit.
 */
function activityQuery(port: ProjectFolderPort, { folderId, head }: ActivitySource, since: number) {
    return {
        queryKey: projectFolderKeys.activity(folderId, head ?? '', since),
        queryFn: () => port.getCommitActivity(folderId, since),
        enabled: head !== null,
        staleTime: Number.POSITIVE_INFINITY,
    } as const;
}

/**
 * The commits of several repositories since `since`, together: a project's of several folders. A
 * repository before its first commit has none; `pending` until each is read.
 */
export function useCommitActivities(sources: readonly ActivitySource[], since: number) {
    const port = useProjectFolderPort();
    const queries = useQueries({
        queries: sources.map((source) => activityQuery(port, source, since)),
    });
    const read = sources.flatMap((source, index) => (source.head === null ? [] : [queries[index]]));
    return {
        data: read.every((query) => query.data)
            ? mergedActivity(read.flatMap((query) => (query.data ? [query.data] : [])))
            : undefined,
        isError: read.some((query) => query.isError),
    };
}

/** The files a commit changed, read once: a commit never changes. */
export function useCommitFiles(folderId: string, commit: Commit | null) {
    const port = useProjectFolderPort();
    const request = commit ? commitRequest(commit) : null;
    return useQuery({
        queryKey: request
            ? commitKeys.files(folderId, request)
            : commitKeys.unasked(folderId, 'files'),
        queryFn: () => (request ? port.getCommitFiles(folderId, request) : null),
        enabled: request !== null,
        staleTime: Number.POSITIVE_INFINITY,
    });
}

export function useCommitFileDiff(folderId: string, request: CommitFileDiffRequest | null) {
    const port = useProjectFolderPort();
    return useQuery({
        queryKey: request
            ? commitKeys.diff(folderId, request)
            : commitKeys.unasked(folderId, 'diff'),
        queryFn: () => (request ? port.getCommitFileDiff(folderId, request) : null),
        enabled: request !== null,
        staleTime: Number.POSITIVE_INFINITY,
    });
}
