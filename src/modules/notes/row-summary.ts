import type { PanelSummaryProps } from '@/shared/panels/panel';
import { preloadable } from '@/shared/ui/preloadable';

/**
 * What a project's notes tell on its row at all projects (`NotesSummary`): a chunk of its own,
 * loaded with level 0.
 */
export const notesSummary = preloadable<
    typeof import('./interfaces/NotesSummary'),
    PanelSummaryProps
>(
    () => import('./interfaces/NotesSummary'),
    (module) => module.NotesSummary,
);
