import { IconHelp, IconPlus, IconSearch, IconSettings } from '@tabler/icons-react';
import { lazy, Suspense } from 'react';
import { DiskSpace, ProjectFacts } from '@/modules/project-folder';
import { useTranslation } from '@/shared/i18n';
import { keysLabel, withKeys } from '@/shared/platform/keys';
import type { ProjectFolder, ProjectInfo } from '@/shared/projects/project-info';
import { RemoteTag } from '@/shared/projects/RemoteTag';
import { useMediaQuery } from '@/shared/ui/hooks/use-media-query';
import { KeyCap } from '@/shared/ui/KeyCaps';
import type { Problem } from '../problems';
import { useTitleBarOverlaid } from '../providers';
import type { ZoomLevel } from '../zoom-level';
import { FolderMenu } from './FolderMenu';

/** Loaded with the first problem: most sessions have none. */
const ProblemsButton = lazy(() =>
    import('./ProblemsButton').then((module) => ({ default: module.ProblemsButton })),
);

/**
 * The window's top bar: where you are (all projects, a project and its folder), the way back, a new
 * card, the command palette, the problems that last, if any, the settings and the shortcuts. On
 * macOS it is also the title bar: the traffic lights sit in its first 78 pixels, and its empty parts
 * drag the window.
 */
export function TopBar({
    level,
    project,
    folder,
    problems,
    onZoom,
    onOpenSettings,
    onOpenPalette,
    helpOpen,
    onToggleHelp,
    onNewNote,
    facts,
    diskSpace,
    onShowFolder,
    onEditFolders,
    onSwitchBranch,
}: {
    level: ZoomLevel;
    project: ProjectInfo | null;
    /** The project's folder on screen; null without folder. */
    folder: ProjectFolder | null;
    problems: Problem[];
    onZoom: (level: ZoomLevel) => void;
    onOpenSettings: () => void;
    onOpenPalette: () => void;
    helpOpen: boolean;
    onToggleHelp: () => void;
    /** Opens a new card's box. */
    onNewNote: () => void;
    /** A repository's panel is on screen: Files' snapshot has the facts. */
    facts: boolean;
    /** Files is on screen: the room its folder takes on disk follows the facts. */
    diskSpace: boolean;
    /** Shows another folder of the project on screen. */
    onShowFolder: (folderId: string) => void;
    /** Opens the project's name and folders, to change them. */
    onEditFolders: () => void;
    /** Opens the branches of the folder on screen, to switch it to another. */
    onSwitchBranch: () => void;
}) {
    const overlaid = useTitleBarOverlaid();
    // a window under 1024 px gives the breadcrumb the room of the disk's, summing nothing, and of the
    // keys written on the buttons
    const roomy = useMediaQuery('(min-width: 1024px)');

    return (
        <header
            data-tauri-drag-region
            className={`flex h-10 shrink-0 items-center gap-5 border-b border-ui-border bg-ui-surface pr-2.5 ${
                overlaid ? 'pl-[78px]' : 'pl-3.5'
            }`}
        >
            <Breadcrumb
                level={level}
                project={project}
                folder={folder}
                onZoom={onZoom}
                onShowFolder={onShowFolder}
                onEditFolders={onEditFolders}
            />
            {folder && facts ? (
                <ProjectFacts folder={folder} onSwitchBranch={onSwitchBranch} />
            ) : null}
            {folder && diskSpace && roomy ? <DiskSpace folder={folder} /> : null}
            <BarActions
                withHints={roomy}
                problems={problems}
                onOpenPalette={onOpenPalette}
                onOpenSettings={onOpenSettings}
                helpOpen={helpOpen}
                onToggleHelp={onToggleHelp}
                onNewNote={onNewNote}
            />
        </header>
    );
}

/** The bar's end: a new card, the palette, the problems that last, the settings and the shortcuts. */
function BarActions({
    withHints,
    problems,
    onOpenPalette,
    onOpenSettings,
    helpOpen,
    onToggleHelp,
    onNewNote,
}: {
    /** The keys of a new card and of the palette are written on their buttons, not in the tooltips alone. */
    withHints: boolean;
    problems: Problem[];
    onOpenPalette: () => void;
    onOpenSettings: () => void;
    helpOpen: boolean;
    onToggleHelp: () => void;
    onNewNote: () => void;
}) {
    const { t } = useTranslation();
    return (
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
            <button
                type="button"
                className="btn-primary-sm mr-1.5 h-[26px] min-h-0 rounded-[7px]"
                title={withKeys(t('common.newTodo'), 'Mod+KeyN')}
                onClick={onNewNote}
            >
                <IconPlus size={14} stroke={2} />
                {t('common.newTodo')}
                {withHints ? (
                    <span className="ml-0.5 font-medium opacity-72">{keysLabel('Mod+KeyN')}</span>
                ) : null}
            </button>
            <button
                type="button"
                className="flex h-[26px] items-center gap-1.5 rounded-[7px] border border-ui-border px-1.5 text-xs text-ui-text-muted transition-colors hover:border-ui-border-hover hover:text-ui-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ui-accent-muted"
                title={withKeys(t('topBar.goToTitle'), 'Mod+K')}
                aria-label={t('common.goTo')}
                onClick={onOpenPalette}
            >
                <IconSearch size={13} />
                {withHints ? <KeyCap keys="Mod+K" /> : null}
            </button>
            {problems.length > 0 ? (
                <Suspense fallback={null}>
                    <ProblemsButton problems={problems} />
                </Suspense>
            ) : null}
            <button
                type="button"
                className="btn-icon h-7 w-7"
                title={withKeys(t('topBar.settings'), 'Mod+,')}
                aria-label={t('topBar.settings')}
                onClick={onOpenSettings}
            >
                <IconSettings size={16} />
            </button>
            <button
                type="button"
                className="btn-icon h-7 w-7"
                title={withKeys(t('common.shortcuts'), '?')}
                aria-label={t('common.shortcuts')}
                aria-pressed={helpOpen}
                onClick={onToggleHelp}
            >
                <IconHelp size={16} />
            </button>
        </div>
    );
}

/** Where you are: all projects, or the project and its folder on screen. */
function Breadcrumb({
    level,
    project,
    folder,
    onZoom,
    onShowFolder,
    onEditFolders,
}: {
    level: ZoomLevel;
    project: ProjectInfo | null;
    folder: ProjectFolder | null;
    onZoom: (level: ZoomLevel) => void;
    onShowFolder: (folderId: string) => void;
    onEditFolders: () => void;
}) {
    const { t } = useTranslation();
    const separator = <span className="font-normal text-ui-text-muted">/</span>;
    return (
        <nav
            aria-label={t('topBar.whereYouAre')}
            className="flex min-w-0 items-center gap-1.5 text-sm font-semibold"
        >
            <Crumb
                // short of room it is cut before the names: it always says the same
                className="max-w-max min-w-12 flex-1"
                onClick={level === 0 ? undefined : () => onZoom(0)}
            >
                {t('common.allProjects')}
            </Crumb>
            {project && level === 1 ? (
                <>
                    {separator}
                    <Crumb>{project.name}</Crumb>
                    <RemoteTag folder={folder} />
                </>
            ) : null}
            {project && folder && level === 1 && project.folders.length > 1 ? (
                <>
                    {separator}
                    <FolderMenu
                        project={project}
                        folder={folder}
                        onShow={onShowFolder}
                        onEdit={onEditFolders}
                    />
                </>
            ) : null}
        </nav>
    );
}

/** A step of the breadcrumb: where you are, or a button back to it. */
function Crumb({
    onClick,
    className = '',
    children,
}: {
    onClick?: () => void;
    className?: string;
    children: string;
}) {
    if (!onClick) {
        return (
            <span className={`truncate px-1.5 py-1 ${className}`} aria-current="location">
                {children}
            </span>
        );
    }
    return (
        <button
            type="button"
            className={`truncate rounded-md px-1.5 py-1 text-left hover:bg-ui-surface-hover focus-visible:outline-2 focus-visible:outline-ui-accent ${className}`}
            onClick={onClick}
        >
            {children}
        </button>
    );
}
