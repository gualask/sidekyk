import { useTranslation } from '@/shared/i18n';
import type { PanelTarget } from '@/shared/panels/panel';
import type { ProjectInfo } from '@/shared/projects/project-info';
import { ZOOM_NAMES } from '@/shared/ui/zoom-transition';
import { InboxNotes } from './InboxNotes';
import { PaneHead, type ProjectActions } from './PaneHead';
import { ProjectNotes } from './ProjectNotes';

/**
 * The notes of the row selected at all projects, right of the projects: a project's, its lists as
 * chips, or the Inbox's (`project` null). What the app asks of them (a list, a note, the field)
 * comes as a target.
 */
export function NotesPane({
    project,
    actions,
    target,
    targetTaken,
}: {
    project: ProjectInfo | null;
    actions: ProjectActions;
    /** What the app asks the notes shown to show, until they take it. */
    target: PanelTarget | null;
    targetTaken: (target: PanelTarget) => void;
}) {
    const { t } = useTranslation();
    return (
        <section
            aria-label={project ? t('notes.of', { name: project.name }) : t('inbox.title')}
            className="flex h-full min-w-80 flex-1 bg-ui-surface font-sans"
            // the zoom turns it into the file shown
            style={{ viewTransitionName: ZOOM_NAMES.content }}
        >
            <div className="flex w-full max-w-[760px] min-w-0 flex-col">
                <PaneHead project={project} actions={actions} />
                {project ? (
                    // another project's notes start as left: no reorder, no list being named
                    <ProjectNotes
                        key={project.id}
                        book={project.id}
                        target={target}
                        targetTaken={targetTaken}
                    />
                ) : (
                    <InboxNotes target={target} targetTaken={targetTaken} />
                )}
            </div>
        </section>
    );
}
