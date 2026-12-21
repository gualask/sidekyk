import { notesSummary } from '@/modules/notes';
import { type FolderKind, filesPanel, startPanel } from '@/modules/project-folder';
import type { PanelDefinition, PanelSummaryProps } from '@/shared/panels/panel';
import type { Preloadable } from '@/shared/ui/preloadable';

/**
 * A project's panel at level 1, from what its folder is (`useFolderKind`): Files, or Start while
 * the WSL distro that holds it is stopped; none without folder, its notes at all projects.
 */
export function projectPanel(kind: FolderKind | 'stopped' | null): PanelDefinition | null {
    if (kind === null) return null;
    return kind === 'stopped' ? startPanel : filesPanel;
}

/** What says something on a project's row at all projects, keyed by its name. */
interface RowSummary {
    id: string;
    summary: Preloadable<PanelSummaryProps>;
}

/** Every summary a row shows: Files', then the notes'. */
const SUMMARIES: readonly RowSummary[] = [
    ...(filesPanel.summary ? [{ id: filesPanel.id, summary: filesPanel.summary }] : []),
    { id: 'notes', summary: notesSummary },
];

/** The notes' summary alone, for a project without folder. */
const NOTES_ONLY = SUMMARIES.filter(({ id }) => id === 'notes');

/**
 * What a project's row tells, from what its folders are (`useProjectKind`): Files' and the notes'
 * with a folder, the notes' alone without.
 */
export function rowSummaries(kind: FolderKind | null): readonly RowSummary[] {
    return kind === null ? NOTES_ONLY : SUMMARIES;
}

/** Starts loading Files' chunk: as the app starts, not after a render. */
export function preloadFiles() {
    void filesPanel.view.preload();
}

/** Starts loading every row summary's chunk, while nothing else happens. */
export function preloadRowSummaries() {
    for (const { summary } of SUMMARIES) void summary.preload();
}
