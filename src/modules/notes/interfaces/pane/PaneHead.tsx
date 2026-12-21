import { Menu } from '@base-ui/react/menu';
import {
    IconChevronRight,
    IconDots,
    IconFileExport,
    IconInbox,
    IconPencil,
    IconTrash,
} from '@tabler/icons-react';
import { useTranslation } from '@/shared/i18n';
import { withKeys } from '@/shared/platform/keys';
import { ProjectAvatar } from '@/shared/projects/ProjectAvatar';
import type { ProjectInfo } from '@/shared/projects/project-info';
import { useExportNotes } from '../../application/notes.queries';

/** What the app does for a project from the notes' header. */
export interface ProjectActions {
    /** Shows the project's panel; null for a project without folder, which has none. */
    open: (() => void) | null;
    /** Opens the dialog that changes its name and folders. */
    edit: () => void;
    /** Asks what to do with its notes, then removes it. */
    remove: () => void;
}

/**
 * Over the notes at all projects: a project's avatar and name, "Open" into its panel and its ⋯
 * (edit, export the notes, remove); for the Inbox (`project` null) its title and what it is for.
 */
export function PaneHead({
    project,
    actions,
}: {
    project: ProjectInfo | null;
    actions: ProjectActions;
}) {
    const { t } = useTranslation();
    if (!project) {
        return (
            <header className="flex min-h-9 items-center gap-2.5 px-4 pt-3.5 pb-2">
                <span className="grid h-[26px] w-[26px] shrink-0 place-items-center rounded-md bg-ui-surface-raised text-ui-text-secondary">
                    <IconInbox size={15} />
                </span>
                <h2 className="shrink-0 text-[17px] font-bold">{t('inbox.title')}</h2>
                <p className="min-w-0 truncate text-xs text-ui-text-muted">{t('inbox.what')}</p>
            </header>
        );
    }
    return (
        <header className="flex min-h-9 items-center gap-2.5 px-4 pt-3.5 pb-2">
            <ProjectAvatar
                project={project}
                className="h-[26px] w-[26px] rounded-md text-[11.5px]"
            />
            <h2 className="mr-auto min-w-0 truncate text-[17px] font-bold">{project.name}</h2>
            {actions.open ? (
                <button
                    type="button"
                    className="btn-ghost-sm"
                    title={withKeys(t('common.open'), 'Enter')}
                    onClick={actions.open}
                >
                    {t('common.open')}
                    <IconChevronRight size={14} />
                </button>
            ) : null}
            <ProjectMenu project={project} actions={actions} />
        </header>
    );
}

/** The project's ⋯: edit its name and folders, export its notes, remove it. */
function ProjectMenu({ project, actions }: { project: ProjectInfo; actions: ProjectActions }) {
    const { t } = useTranslation();
    const exportNotes = useExportNotes(project.id);
    return (
        <Menu.Root>
            <Menu.Trigger
                className="btn-icon h-8 w-8 data-popup-open:bg-ui-surface-hover data-popup-open:text-ui-text"
                title={t('common.more')}
                aria-label={t('projects.moreFor', { name: project.name })}
            >
                <IconDots size={16} />
            </Menu.Trigger>
            <Menu.Portal>
                <Menu.Positioner sideOffset={4} align="end">
                    <Menu.Popup className="menu-popup">
                        <Menu.Item className="menu-item" onClick={actions.edit}>
                            <IconPencil size={14} />
                            {t('projects.editMenu')}
                        </Menu.Item>
                        <Menu.Item className="menu-item" onClick={() => void exportNotes()}>
                            <IconFileExport size={14} />
                            {t('notes.export')}
                        </Menu.Item>
                        <Menu.Separator className="mx-1.5 my-1 h-px bg-ui-border" />
                        <Menu.Item className="menu-item danger" onClick={actions.remove}>
                            <IconTrash size={14} />
                            {t('projects.removeMenu')}
                        </Menu.Item>
                    </Menu.Popup>
                </Menu.Positioner>
            </Menu.Portal>
        </Menu.Root>
    );
}
