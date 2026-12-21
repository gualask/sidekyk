import { useEffect, useMemo, useState } from 'react';
import { NoteReferencesProvider, useCaptures } from '@/modules/notes';
import {
    filesPanel,
    useFolderKind,
    useReadFolderAgain,
    useRepositoryChangeSubscription,
} from '@/modules/project-folder';
import { neighbourProject, neighbourRow, useProjects, useRelocateFolder } from '@/modules/projects';
import { useSettingsWhenRead, useUpdateNotice } from '@/modules/settings';
import { errorMessage } from '@/shared/errors/app-error';
import { useTranslation } from '@/shared/i18n';
import type { ProjectFolder } from '@/shared/projects/project-info';
import { whenIdle } from '@/shared/ui/when-idle';
import { zoomControlAt } from '@/shared/ui/zoom-transition';
import { CompactHost } from '../CompactHost';
import { useAppNoteReferences } from '../note-references';
import { useProblems } from '../problems';
import { useProjectEntry } from '../project-entry';
import { preloadRowSummaries, projectPanel } from '../project-views';
import { useShowWindowWhen } from '../providers';
import { TopBar } from '../top-bar/TopBar';
import { useWorkspaceKeys } from '../workspace-view/workspace-keys';
import { useZoomGestures } from '../workspace-view/zoom-gestures';
import { preloadDialogs } from './dialogs/dialog-chunks';
import { useDialogs } from './dialogs/dialogs';
import { ShellDialogs } from './dialogs/ShellDialogs';
import { useNavigation } from './navigation';
import { useOpening } from './opening';
import { useOverviewAsks } from './overview-asks';
import { usePaletteContent } from './palette-content';
import { Workspace } from './Workspace';

/** The window: the top bar, and below it the workspace at its zoom level. */
export function AppShell() {
    useRepositoryChangeSubscription();
    const projects = useProjects();
    const i18n = useTranslation();
    // the project and folder on screen, which its panel reads, and the ways into a project
    const entry = useProjectEntry(projects.data);
    const { project, folder } = entry;
    // what that folder is: read without starting a stopped WSL distro, which its Start panel starts
    const folderKind = useFolderKind(folder);
    // the project's panel, from what its folder is; none without project or folder, and not yet
    // while its folder's kind is read
    const panel =
        project && !folderKind.waiting
            ? projectPanel(folderKind.stopped ? 'stopped' : folderKind.kind)
            : null;
    // the folder on screen read, its distro not stopped: Files shows it, the palette finds in it
    const hasFiles = panel !== null && !folderKind.stopped;
    // a repository on screen: its facts in the top bar
    const repository = hasFiles && folderKind.kind === 'repository';
    const nav = useNavigation({ list: projects.data, project, folder });
    const { level, zoom } = nav;
    // the window, created hidden, shows with the workspace laid out, not an empty shell, and in
    // the language of the settings
    const settingsRead = useSettingsWhenRead() !== undefined;
    useShowWindowWhen(!projects.isPending && settingsRead);
    const dialogs = useDialogs();
    // the row selected at all projects takes the focus as this changes
    const [focusRow, setFocusRow] = useState(0);
    const { openProject, openRow, newNote } = useOpening({
        entry,
        nav,
        openNoteBox: () => dialogs.setNoteBox(true),
    });
    const asks = useOverviewAsks({ enter: entry.enter, nav });
    const readAgain = useReadFolderAgain();
    const { mutate: relocate } = useRelocateFolder({ readAgain, open: openProject });
    const fixProject = useMemo(
        () => ({
            locate: (folder: ProjectFolder) => relocate(folder.id),
            remove: dialogs.setRemoving,
            retry: (folder: ProjectFolder) => readAgain(folder.id),
        }),
        [relocate, readAgain, dialogs.setRemoving],
    );
    const problems = useProblems(projects.data, dialogs.openSettings, fixProject);

    // a capture with no place of its own goes to the row selected, a project's or the Inbox's,
    // before any is chosen
    useCaptures(() => entry.selected);
    useUpdateNotice();

    // a file a note names: in Files, at its lines; in another folder of the project when only
    // that one has it, which comes on screen first (asked which, when several do)
    const noteReferences = useAppNoteReferences({
        project,
        folder,
        hasFiles,
        openInFiles: (fileAsked, folderId, among) => {
            if (!project) return;
            // the folder on screen, or that one first; picked among several, whichever is
            const of = { project: project.id, folder: folderId };
            entry.enter(project.id, () => nav.toPanel(filesPanel, fileAsked, of), folderId, among);
        },
    });

    const palette = usePaletteContent({
        open: dialogs.palette.open,
        list: projects.data,
        project,
        folder,
        hasFiles,
        stopped: folderKind.stopped,
        nav,
        select: entry.select,
        openProject,
    });

    useWorkspaceKeys({
        // at all projects the rows, the Inbox's included, round; at a project's panel, the
        // projects with a folder
        switchProject: (step) => {
            const list = projects.data;
            if (!list) return false;
            if (level === 0) {
                const next = neighbourRow(list, entry.selected, step, true);
                if (next === undefined) return false;
                entry.select(next);
                return true;
            }
            const next = neighbourProject(list, step);
            if (next) openProject(next);
            return next !== null;
        },
        // at all projects, `↵` enters the row selected, or focuses its notes' field
        zoomIn: () => {
            if (level === 0) openRow(entry.selected);
        },
        // a field left at all projects gives the focus back to the row selected
        fieldLeft: () => {
            if (level === 0) setFocusRow((count) => count + 1);
        },
        zoomOut: nav.zoomOut,
        toggleSettings: dialogs.toggleSettings,
        togglePalette: dialogs.togglePalette,
        toggleHelp: dialogs.toggleHelp,
        newNote,
    });
    useZoomGestures({
        // at all projects, the row under the pointer zooms in as its `›` would, else the row
        // selected: a project with a folder has its panel, whatever the folder turns out to be
        // (one of several asks which)
        zoomInAt: (target) => {
            const control = zoomControlAt(target);
            if (control) control.click();
            else if (level === 0 && entry.selected !== null) openProject(entry.selected);
        },
        zoomOut: nav.zoomOut,
    });

    // the settings and the palette are a key away: their code is fetched while nothing else
    // happens
    useEffect(
        () =>
            whenIdle(() => {
                preloadDialogs();
                preloadRowSummaries();
            }),
        [],
    );

    return (
        <CompactHost>
            <div className="flex h-full flex-col">
                <TopBar
                    level={level}
                    project={project}
                    folder={folder}
                    problems={problems}
                    onZoom={zoom}
                    onOpenSettings={dialogs.toggleSettings}
                    onOpenPalette={() => dialogs.togglePalette('names')}
                    helpOpen={dialogs.helpOpen}
                    onToggleHelp={dialogs.toggleHelp}
                    facts={level === 1 && repository}
                    onShowFolder={entry.showFolder}
                    onEditFolders={() => dialogs.setEditing(project)}
                    onSwitchBranch={() => dialogs.setBranching(folder)}
                />
                <main className="min-h-0 flex-1">
                    {projects.isError ? (
                        <div className="flex h-full items-center justify-center p-8 text-sm text-ui-danger">
                            {errorMessage(projects.error, i18n)}
                        </div>
                    ) : projects.data ? (
                        // the notes' references: only the workspace shows notes
                        <NoteReferencesProvider value={noteReferences}>
                            <Workspace
                                list={projects.data}
                                selected={entry.selected}
                                onSelect={entry.select}
                                onOpenRow={openRow}
                                focusRow={focusRow}
                                project={project}
                                folder={folder}
                                panel={panel}
                                level={level}
                                request={nav.request}
                                targetTaken={nav.targetTaken}
                                findInFiles={dialogs.findInFiles}
                                showFolder={entry.showFolder}
                                onEdit={dialogs.setEditing}
                                onRemove={dialogs.setRemoving}
                                asked={asks.asked}
                                onAskedTaken={asks.takeAsked}
                            />
                        </NoteReferencesProvider>
                    ) : null}
                </main>
                <ShellDialogs
                    dialogs={dialogs}
                    picker={entry.picker}
                    palette={palette}
                    project={project?.id ?? null}
                />
            </div>
        </CompactHost>
    );
}
