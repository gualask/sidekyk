import type { MessageKey } from '@/shared/i18n';
import type { ChangeArea, ChangedFile } from '../project-folder.types';

export interface FileGroup {
    area: ChangeArea;
    label: MessageKey;
    files: ChangedFile[];
}

/** What the agent left in the working tree first; staged work is what was already reviewed. */
const AREAS: readonly { area: ChangeArea; label: MessageKey }[] = [
    { area: 'unstaged', label: 'changes.group.unstaged' },
    { area: 'untracked', label: 'changes.group.untracked' },
    { area: 'staged', label: 'changes.group.staged' },
];

/** Same order as `localeCompare`, without setting up the comparison on every call. */
const byPath = new Intl.Collator().compare;

export function groupFiles(files: readonly ChangedFile[]): FileGroup[] {
    return AREAS.map(({ area, label }) => ({
        area,
        label,
        files: files.filter((file) => file.area === area).sort((a, b) => byPath(a.path, b.path)),
    })).filter((group) => group.files.length > 0);
}

/** A file in the order the list shows it, for keyboard navigation. */
export function orderedFiles(files: readonly ChangedFile[]): ChangedFile[] {
    return groupFiles(files).flatMap((group) => group.files);
}

/** The sidebar as one flat list, so only the rows on screen are rendered. */
export type FileListRow =
    | { kind: 'group'; area: ChangeArea; label: MessageKey; count: number; first: boolean }
    | { kind: 'file'; file: ChangedFile };

export function fileListRows(files: readonly ChangedFile[]): FileListRow[] {
    return groupFiles(files).flatMap((group, index): FileListRow[] => [
        {
            kind: 'group',
            area: group.area,
            label: group.label,
            count: group.files.length,
            first: index === 0,
        },
        ...group.files.map((file): FileListRow => ({ kind: 'file', file })),
    ]);
}

/**
 * The change a path opens, from the tree or the palette: its first in the list's order, the
 * working tree's before the staged one. A file staged and changed again opens the working tree's
 * diff, deleted from disk included; one deleted from the index and written again, as written.
 */
export function changeOf(ordered: readonly ChangedFile[], path: string): ChangedFile | null {
    return ordered.find((file) => file.path === path) ?? null;
}

/** The change each changed path opens (`changeOf`), by path. */
export function changesByPath(ordered: readonly ChangedFile[]): ReadonlyMap<string, ChangedFile> {
    const changes = new Map<string, ChangedFile>();
    for (const file of ordered) if (!changes.has(file.path)) changes.set(file.path, file);
    return changes;
}

export function fileKey(file: Pick<ChangedFile, 'area' | 'path'>): string {
    return `${file.area}:${file.path}`;
}
