import { useEffect, useMemo, useState } from 'react';
import { useSessionState } from '@/shared/ui/session-state';
import type { ChangedFile } from '../domain/project-folder.types';
import { FIRST_CHANGE, type Selection, selectedFile } from '../domain/selection';
import { fileKey, orderedFiles } from '../domain/tree/file-groups';
import { useRepositorySnapshot, useSnapshotOf } from './queries/snapshot';

const selectionKey = (folderId: string) => `selection:${folderId}`;

/**
 * The file shown of a folder, one across the panel's views and kept for the session, with what it
 * shows among the changed files: the snapshot it comes from, the changed files in the list's
 * order, the change (if it is one), the key it shows under (`changeKey`) and the path the tree
 * reveals. A folder without git (`repository` false) has no snapshot and no changed files.
 */
export function useSelectedFile(folderId: string, repository: boolean) {
    const snapshot = useRepositorySnapshot(folderId, repository);
    const [selection, setSelection] = useSessionState<Selection>(
        selectionKey(folderId),
        FIRST_CHANGE,
    );
    const files = useMemo(() => orderedFiles(snapshot.data?.files ?? []), [snapshot.data]);
    const shown = selectedFile(selection, files);
    const changeKey = useChangeKey(selection, shown.change);
    // the first change stays the one shown as others come before it
    const first = selection.kind === 'first' && shown.path !== selection.path ? shown.path : null;
    useEffect(() => {
        if (first !== null) setSelection({ kind: 'first', path: first });
    }, [first, setSelection]);
    return { snapshot, files, setSelection, changeKey, ...shown };
}

/**
 * The key a changed file shows under: that of its area as the file was picked. One that goes to
 * another area by itself, as after a `git add`, keeps it, and so its view, on the place read, and
 * the list its scroll.
 */
function useChangeKey(selection: Selection, change: ChangedFile | null): string | null {
    const [kept, setKept] = useState<{ selection: Selection; path: string; key: string } | null>(
        null,
    );
    if (!change) return null;
    if (kept?.selection === selection && kept.path === change.path) return kept.key;
    const key = fileKey(change);
    setKept({ selection, path: change.path, key });
    return key;
}

/**
 * The path of the file a folder shows, as `useSelectedFile` finds it, worked out when asked and
 * from the snapshot already read, never reading one: for the palette, which lists that file's
 * matches first. Null without a folder, or with nothing shown.
 */
export function useShownFile(folderId: string | null): () => string | null {
    const [selection] = useSessionState<Selection>(selectionKey(folderId ?? ''), FIRST_CHANGE);
    const snapshotOf = useSnapshotOf();
    return () => {
        if (!folderId) return null;
        const files = orderedFiles(snapshotOf(folderId)?.files ?? []);
        return selectedFile(selection, files).path;
    };
}
