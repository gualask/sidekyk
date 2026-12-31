import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect } from 'react';
import { useProjectFolderPort } from '../project-folder.port';
import {
    folderOfKey,
    ignoredChangeTouches,
    isOld,
    projectFolderKeys,
    worktreeChangeTouches,
} from './project-folder-keys';

/** Reads again what is shown of a folder: after a fix, such as git installed in its distro. */
export function useReadFolderAgain(): (folderId: string) => void {
    const queryClient = useQueryClient();
    return useCallback(
        (folderId: string) => {
            const queryKey = projectFolderKeys.of(folderId);
            void queryClient.invalidateQueries({ queryKey });
            // a failed read off screen too: the problem it raised goes once it reads well
            void queryClient.invalidateQueries({
                queryKey,
                predicate: (query) => query.state.status === 'error',
                refetchType: 'all',
            });
        },
        [queryClient],
    );
}

/** Keeps what is shown of the folders as they are on disk, while the window shows and as it does. */
export function useFolderChangeSubscription() {
    useReadsOnChange();
    useReadsOnShow();
}

/**
 * Refetches what is shown of a folder whenever the backend reports a change on disk in it. A
 * summary that comes with the snapshot is not fetched: its snapshot refetches and brings it.
 */
function useReadsOnChange() {
    const port = useProjectFolderPort();
    const queryClient = useQueryClient();
    useEffect(
        () =>
            port.onFolderChanged(({ folderId, gitDir, paths, kindChanged, ignored }) => {
                const queryKey = projectFolderKeys.of(folderId);
                // the folder is now the other kind: what was read of it goes, its kind read again
                if (kindChanged) {
                    void queryClient.resetQueries({ queryKey });
                    return;
                }
                void queryClient.invalidateQueries({
                    queryKey,
                    predicate: ({ queryKey }) =>
                        ignored
                            ? ignoredChangeTouches(queryKey, paths)
                            : gitDir || worktreeChangeTouches(queryKey, paths),
                });
            }),
        [port, queryClient],
    );
}

/**
 * While the window is minimized, hidden or covered, the backend reports nothing and no git runs.
 * When it shows again, what is on screen is read again if the watcher saw its folder change
 * meanwhile, or if it is old (`isOld`): the other folders are not watched, and the watcher cannot
 * see everything (a folder on a network drive). Shown again soon with nothing changed, as when
 * switching back and forth with the agent's terminal, nothing runs.
 */
function useReadsOnShow() {
    const port = useProjectFolderPort();
    const queryClient = useQueryClient();
    useEffect(() => {
        const report = async () => {
            const visible = !document.hidden;
            const missed = await port.setWindowVisible(visible);
            if (!visible) return;
            void queryClient.refetchQueries(
                {
                    queryKey: projectFolderKeys.all,
                    type: 'active',
                    predicate: (query) => folderOfKey(query.queryKey) === missed || isOld(query),
                },
                // a read already under way started after the window showed
                { cancelRefetch: false },
            );
        };
        // One report at a time, each with the visibility of its moment: when the window flickers,
        // the backend still ends on the last one, never hidden while the window shows.
        let reports = Promise.resolve();
        const onChange = () => {
            reports = reports.then(report);
        };
        // the backend starts with the window visible
        if (document.hidden) onChange();
        document.addEventListener('visibilitychange', onChange);
        return () => document.removeEventListener('visibilitychange', onChange);
    }, [port, queryClient]);
}
