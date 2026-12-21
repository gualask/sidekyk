import { useCallback, useState } from 'react';
import { type FolderChoice, useProjectsChangeSubscription } from '@/modules/projects';
import { useTranslation } from '@/shared/i18n';
import { errorToast, useShowToast } from '@/shared/ui/toasts';
import type { useProjectEntry } from '../project-entry';
import type { Navigation } from './navigation';

/**
 * A folder given on the command line, until all projects takes it. That folder's project,
 * already on screen, shows its panel; a folder above repositories opens the New project dialog
 * on it, at all projects; a folder that could not be opened is told in a toast, with why.
 */
export function useOverviewAsks({
    enter,
    nav,
}: {
    enter: ReturnType<typeof useProjectEntry>['enter'];
    nav: Navigation;
}) {
    const [asked, setAsked] = useState<FolderChoice | null>(null);
    const takeAsked = useCallback(() => setAsked(null), []);
    const i18n = useTranslation();
    const showToast = useShowToast();
    useProjectsChangeSubscription((opened) => {
        if (opened.kind === 'failed') {
            showToast(
                errorToast(
                    i18n.t('projects.openFailed', { name: opened.name }),
                    opened.error,
                    i18n,
                ),
            );
            return;
        }
        if (opened.kind === 'project') {
            enter(opened.id, () => nav.zoom(1), opened.folderId);
            return;
        }
        setAsked(opened.choice);
        nav.zoom(0);
    });

    return { asked, takeAsked };
}
