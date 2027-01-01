import { type ComponentProps, Suspense } from 'react';
import { INBOX_BOOK, InboxCount, NotesPane, type ProjectActions } from '@/modules/notes';
import { useProjectKind } from '@/modules/project-folder';
import { type FolderChoice, type ProjectList, ProjectsColumn } from '@/modules/projects';
import { useTranslation } from '@/shared/i18n';
import type { PanelDefinition, PanelProps, SummaryPart } from '@/shared/panels/panel';
import { onlyFolder, type ProjectFolder, type ProjectInfo } from '@/shared/projects/project-info';
import { remoteMachine } from '@/shared/projects/project-place';
import { CrashNotice } from '@/shared/ui/CrashNotice';
import { ErrorBoundary } from '@/shared/ui/ErrorBoundary';
import { Preloaded } from '@/shared/ui/Preloaded';
import { type Asked, notesTargetFor, targetFor } from '../asked';
import { rowSummaries } from '../project-views';
import { PanelFrame } from '../workspace-view/PanelFrame';
import type { ZoomLevel } from '../zoom-level';

/**
 * The workspace at its zoom level: all projects (the projects' column, the Inbox's row on top,
 * and the selected row's notes), or the project's panel.
 */
export function Workspace({
    project,
    folder,
    panel,
    level,
    request,
    targetTaken,
    findInFiles,
    showFolder,
    ...rows
}: ComponentProps<typeof AllProjects> & {
    project: ProjectInfo | null;
    /** The project's folder on screen; null without folder. */
    folder: ProjectFolder | null;
    /** The project's panel; null with no project, or while its folder's kind is read. */
    panel: PanelDefinition | null;
    level: ZoomLevel;
    findInFiles: PanelProps['findInFiles'];
    showFolder: PanelProps['showFolder'];
}) {
    if (!project || level === 0) {
        return <AllProjects {...rows} request={request} targetTaken={targetTaken} />;
    }
    if (!panel) return <WaitingPanels folder={folder} />;
    const target = targetFor(request, {
        project: project.id,
        folder: folder?.id ?? null,
        panel: panel.id,
    });
    return (
        <PanelFrame
            panel={panel}
            project={project}
            folder={folder}
            target={target}
            targetTaken={targetTaken}
            findInFiles={findInFiles}
            showFolder={showFolder}
        />
    );
}

/** The projects' column, which gives way first in a narrow window, and the selected row's notes. */
function AllProjects({
    list,
    selected,
    onSelect,
    onOpenRow,
    focusRow,
    request,
    targetTaken,
    onEdit,
    onRemove,
    asked,
    onAskedTaken,
}: {
    list: ProjectList;
    /** The row selected: a project's id, or null for the Inbox's. */
    selected: string | null;
    onSelect: (row: string | null) => void;
    /** Enters a row: a project's panel, or where a note is written in a row without one. */
    onOpenRow: (row: string | null) => void;
    /** Changed, the row selected takes the focus. */
    focusRow: number;
    /** What the notes, or a project's panel, were asked to show, until they take it. */
    request: Asked | null;
    targetTaken: PanelProps['targetTaken'];
    /** Asks to change a project's name and folders. */
    onEdit: (project: ProjectInfo) => void;
    /** Asks to remove a project. */
    onRemove: (project: ProjectInfo) => void;
    /** A folder given on the command line to ask about, until the New project dialog takes it. */
    asked: FolderChoice | null;
    onAskedTaken: () => void;
}) {
    // a row selected that is gone (removed meanwhile) shows the Inbox's notes
    const row = list.projects.find((each) => each.id === selected) ?? null;
    return (
        <div className="flex h-full">
            <ProjectsColumn
                list={list}
                selected={row?.id ?? null}
                onSelect={onSelect}
                onOpen={onOpenRow}
                inbox={<InboxCount />}
                summary={(each, part) => (
                    <RowSummaries project={each} folder={onlyFolder(each)} part={part} />
                )}
                asked={asked}
                onAskedTaken={onAskedTaken}
                focusRequest={focusRow}
            />
            <RowNotes
                project={row}
                actions={{
                    open: row && row.folders.length > 0 ? () => onOpenRow(row.id) : null,
                    edit: () => {
                        if (row) onEdit(row);
                    },
                    remove: () => {
                        if (row) onRemove(row);
                    },
                }}
                request={request}
                targetTaken={targetTaken}
            />
        </div>
    );
}

/**
 * The notes of the row selected at all projects, apart from the rest of the window: if they
 * break, they break alone, and another row tries again.
 */
function RowNotes({
    project,
    actions,
    request,
    targetTaken,
}: {
    project: ProjectInfo | null;
    actions: ProjectActions;
    request: Asked | null;
    targetTaken: PanelProps['targetTaken'];
}) {
    const i18n = useTranslation();
    const book = project?.id ?? INBOX_BOOK;
    return (
        <ErrorBoundary
            resetKey={book}
            fallback={({ error, retry }) => (
                <div className="flex min-w-80 flex-1 bg-ui-surface">
                    <CrashNotice
                        i18n={i18n}
                        title={i18n.t('crash.panel')}
                        hint={i18n.t('crash.panelHint')}
                        error={error}
                        action={{ label: i18n.t('crash.retry'), run: retry }}
                    />
                </div>
            )}
        >
            <NotesPane
                project={project}
                actions={actions}
                target={notesTargetFor(request, book)}
                targetTaken={targetTaken}
            />
        </ErrorBoundary>
    );
}

/**
 * What a project tells on its row at all projects, from what its folders are: nothing until that
 * is read, which the rows ask without starting a WSL distro.
 */
function RowSummaries({
    project,
    folder,
    part,
}: {
    project: ProjectInfo;
    folder: ProjectFolder | null;
    part: SummaryPart;
}) {
    // a project of several folders has a repository's panels when one of them is
    const folderKind = useProjectKind(project.folders);
    if (folderKind.waiting) return null;
    const repository = folderKind.kind === 'repository';
    return rowSummaries(folderKind.kind).map(({ id, summary }) => (
        <Suspense key={id} fallback={null}>
            <Preloaded of={summary} props={{ project, folder, part, repository }} />
        </Suspense>
    ));
}

/**
 * A project's panel before its folder's kind is read, as it waits for what it reads: nothing
 * drawn, but for a WSL project, whose first read may start Sidekyk's helper in its distro.
 */
function WaitingPanels({ folder }: { folder: ProjectFolder | null }) {
    const { t } = useTranslation();
    const machine = folder ? remoteMachine(folder) : null;
    return (
        <div className="flex h-full items-center justify-center text-sm text-ui-text-muted">
            {machine ? t('common.machineStarting', { distro: machine }) : null}
        </div>
    );
}
