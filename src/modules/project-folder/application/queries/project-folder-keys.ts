import type { QueryKey, QueryState } from '@tanstack/react-query';
import { changeTouches } from '../../domain/changed-paths';
import type { FileSide } from '../../domain/diff/sides';
import type {
    CommitFileDiffRequest,
    CommitRequest,
    FileDiffRequest,
} from '../../domain/project-folder.types';

/**
 * Every query of a repository starts with its folder's id, so a change on disk refetches only
 * its own.
 */
export const projectFolderKeys = {
    all: ['repository'] as const,
    of: (folderId: string) => [...projectFolderKeys.all, folderId] as const,
    kind: (folderId: string) => [...projectFolderKeys.of(folderId), 'kind'] as const,
    snapshot: (folderId: string) => [...projectFolderKeys.of(folderId), 'snapshot'] as const,
    summary: (folderId: string) => [...projectFolderKeys.of(folderId), 'summary'] as const,
    diff: (folderId: string, request: FileDiffRequest) =>
        [
            ...projectFolderKeys.of(folderId),
            'diff',
            request.area,
            request.path,
            request.origPath,
            request.wholeFile,
        ] as const,
    commits: (folderId: string) => [...projectFolderKeys.of(folderId), 'commits'] as const,
    branches: (folderId: string) => [...projectFolderKeys.of(folderId), 'branches'] as const,
    /** A diff or a file not asked for yet: a query of its own, never run. */
    unasked: (folderId: string, what: 'diff' | 'file') =>
        [...projectFolderKeys.of(folderId), 'unasked', what] as const,
    /**
     * Outside `of`: a change on disk, the window showing again or a project read again leave it
     * alone, since its key names what would change it, HEAD and the first day.
     */
    activity: (folderId: string, head: string, since: number) =>
        ['activity', folderId, head, since] as const,
    /** Outside `of` too: read only when asked, never again by itself (`useFormattingCheck`). */
    formatting: (folderId: string) => ['formatting', folderId] as const,
    /** Outside `of` too: summed once in the session, again only when asked (`useFolderSize`). */
    size: (folderId: string) => ['size', folderId] as const,
    /** Every read of a folder of the tree, whatever deleted files it laid in. */
    directoryReads: (folderId: string, path: string) =>
        [...projectFolderKeys.of(folderId), 'directory', path] as const,
    /** A folder of the tree, the deleted files below it laid in: one coming or going reads it. */
    directory: (folderId: string, path: string, deleted: readonly string[]) =>
        [...projectFolderKeys.directoryReads(folderId, path), deleted] as const,
    recent: (folderId: string) => [...projectFolderKeys.of(folderId), 'recent'] as const,
    file: (folderId: string, path: string) =>
        [...projectFolderKeys.of(folderId), 'file', path] as const,
    preview: (folderId: string, path: string) =>
        [...projectFolderKeys.of(folderId), 'preview', path] as const,
    stamp: (folderId: string, path: string) =>
        [...projectFolderKeys.of(folderId), 'stamp', path] as const,
    /** Outside `of`: a git object never changes, so its size is read once. */
    blob: (folderId: string, blob: string) => ['blob', folderId, blob] as const,
    /** The working tree's, the index's or HEAD's: `[3]` is the version. */
    colors: (folderId: string, { path, version }: FileSide, first: number) =>
        [...projectFolderKeys.of(folderId), 'colors', version.kind, path, first] as const,
};

/** The folder a key of `projectFolderKeys.of` names; null for any other key. */
export function folderOfKey(queryKey: QueryKey): string | null {
    const [root, folderId] = queryKey;
    return root === projectFolderKeys.all[0] && typeof folderId === 'string' ? folderId : null;
}

/** Whether a key's value names a path that the working tree's `changed` paths touch. */
function touchesPath(changed: readonly string[] | null, path: unknown): boolean {
    return typeof path === 'string' && changeTouches(changed, path);
}

/**
 * Whether files written in the working tree (`changed`, or any when `null`) may change what a
 * repository query read, from its key as `projectFolderKeys` lays it out. They make no commit and
 * change neither the index nor HEAD, so neither the recent commits nor a staged diff; an open
 * file, its colors or its diff only when it is theirs.
 */
export function worktreeChangeTouches(
    queryKey: QueryKey,
    changed: readonly string[] | null,
): boolean {
    const [, , kind, ...rest] = queryKey;
    switch (kind) {
        // a change of kind is told as such
        case 'kind':
        case 'commits':
        case 'branches':
            return false;
        case 'diff': {
            const [area, path, origPath] = rest;
            return (
                area !== 'staged' && (touchesPath(changed, path) || touchesPath(changed, origPath))
            );
        }
        // a preview's links and images are not read again when only they change: the file is
        case 'file':
        case 'preview':
        case 'stamp':
            return touchesPath(changed, rest[0]);
        case 'colors':
            return rest[0] === 'worktree' && touchesPath(changed, rest[1]);
        default:
            return true;
    }
}

/**
 * Whether a change to ignored paths only (`changed`, or any ignored path shown when `null`) may
 * change what a repository query read: what lists them (a folder of the tree holding them) and
 * what shows one. Git's status, the recent files and searches leave ignored paths out.
 */
export function ignoredChangeTouches(
    queryKey: QueryKey,
    changed: readonly string[] | null,
): boolean {
    const [, , kind, ...rest] = queryKey;
    switch (kind) {
        case 'directory':
        case 'file':
        case 'preview':
        case 'stamp':
            return touchesPath(changed, rest[0]);
        case 'colors':
            return rest[0] === 'worktree' && touchesPath(changed, rest[1]);
        default:
            return false;
    }
}

/**
 * What a commit changed never changes: kept apart from the repository's keys, so neither a change
 * on disk nor the window showing again reads it twice.
 */
export const commitKeys = {
    of: (folderId: string, commit: CommitRequest) =>
        ['commit', folderId, commit.sha, commit.parent] as const,
    files: (folderId: string, commit: CommitRequest) =>
        [...commitKeys.of(folderId, commit), 'files'] as const,
    diff: (folderId: string, request: CommitFileDiffRequest) =>
        [
            ...commitKeys.of(folderId, request.commit),
            'diff',
            request.path,
            request.origPath,
            request.wholeFile,
        ] as const,
    colors: (folderId: string, sha: string, path: string, first: number) =>
        ['commit', folderId, sha, 'colors', path, first] as const,
    /** A commit's files or a file's diff not asked for yet: a query of its own, never run. */
    unasked: (folderId: string, what: 'files' | 'diff') =>
        ['commit', folderId, 'unasked', what] as const,
};

/**
 * How old a read may be when the window or level 0 shows again, before it is read once more
 * (decided with its cases in docs/features/overview.md). The project on screen is read at once
 * when its watcher saw a change while the window was hidden.
 */
const READ_AGAIN_AFTER_MS = 30_000;

/**
 * A read that failed is never fresh: what fixed it outside (a WSL distro started from
 * another of its projects, a folder put back) shows the next time.
 */
export function isOld({ state }: { state: QueryState<unknown> }): boolean {
    if (state.status === 'error') return true;
    const readAt = Math.max(state.dataUpdatedAt, state.errorUpdatedAt);
    return Date.now() - readAt > READ_AGAIN_AFTER_MS;
}

/**
 * When a read kept until something says it changed is read again as a component shows it: with
 * `freshOnShow`, only once it is old (`isOld`); otherwise every time.
 */
export function refetchOnShow(
    freshOnShow: boolean,
): true | ((query: { state: QueryState<unknown> }) => 'always' | false) {
    return freshOnShow ? (query) => (isOld(query) ? 'always' : false) : true;
}
