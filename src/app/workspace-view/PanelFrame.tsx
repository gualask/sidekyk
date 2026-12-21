import { Suspense, useState } from 'react';
import { useTranslation } from '@/shared/i18n';
import type { PanelDefinition, PanelProps, PanelTarget } from '@/shared/panels/panel';
import type { ProjectFolder, ProjectInfo } from '@/shared/projects/project-info';
import { CrashNotice } from '@/shared/ui/CrashNotice';
import { ErrorBoundary } from '@/shared/ui/ErrorBoundary';
import { Preloaded } from '@/shared/ui/Preloaded';

/**
 * The project's panel at level 1, the whole width under the top bar. Over it a header row, shown
 * only while the panel puts something there (what is open in it, its actions): the breadcrumb
 * names where it is.
 */
export function PanelFrame({
    panel,
    project,
    folder,
    target,
    targetTaken,
    findInFiles,
    showFolder,
}: {
    panel: PanelDefinition;
    project: ProjectInfo;
    /** The project's folder on screen; null without folder. */
    folder: ProjectFolder | null;
    /** What the panel is asked to show, if anything, until it takes it. */
    target: PanelTarget | null;
    targetTaken: PanelProps['targetTaken'];
    findInFiles: PanelProps['findInFiles'];
    showFolder: PanelProps['showFolder'];
}) {
    const i18n = useTranslation();
    const [header, setHeader] = useState<HTMLElement | null>(null);
    // another project or folder is another panel, which starts as left, and tries again one broken
    const shows = `${project.id}:${folder?.id ?? ''}`;
    return (
        <div className="flex h-full min-w-0 flex-col bg-ui-surface">
            <div
                ref={setHeader}
                className="flex h-[34px] shrink-0 items-center gap-2 border-b border-ui-border px-3 text-[13px] whitespace-nowrap empty:hidden"
            />
            <div className="relative min-h-0 flex-1">
                {/* a panel that breaks breaks alone */}
                <ErrorBoundary
                    resetKey={shows}
                    fallback={({ error, retry }) => (
                        <CrashNotice
                            i18n={i18n}
                            title={i18n.t('crash.panel')}
                            hint={i18n.t('crash.panelHint')}
                            error={error}
                            action={{ label: i18n.t('crash.retry'), run: retry }}
                        />
                    )}
                >
                    <Suspense fallback={null}>
                        <Preloaded
                            key={shows}
                            of={panel.view}
                            props={{
                                project,
                                folder,
                                header,
                                target,
                                targetTaken,
                                findInFiles,
                                showFolder,
                            }}
                        />
                    </Suspense>
                </ErrorBoundary>
            </div>
        </div>
    );
}
