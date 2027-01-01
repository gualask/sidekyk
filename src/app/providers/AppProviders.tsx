import { QueryClientProvider } from '@tanstack/react-query';
import { type ReactNode, useEffect, useMemo, useState } from 'react';

import type { RuntimePorts } from '@/infrastructure/runtime-ports';
import { tauriRuntimePorts } from '@/infrastructure/tauri/runtime';
import {
    type MoveTargets,
    MoveTargetsProvider,
    NotesProvider,
    NotesSettingsProvider,
    useNotesSubscription,
} from '@/modules/notes';
import { ProjectFolderProvider, ProjectFolderSettingsProvider } from '@/modules/project-folder';
import { ProjectsProvider, useProjects } from '@/modules/projects';
import { SearchProvider } from '@/modules/search';
import {
    DEFAULT_VIEW_SETTINGS,
    SettingsProvider,
    useChangeSettings,
    useSettingsWhenRead,
} from '@/modules/settings';
import type { CommitsPlace } from '@/shared/git/commits-place';
import type { RepositoryView } from '@/shared/git/repository-view';
import { createTranslator, detectLocale, formatTag, TranslationProvider } from '@/shared/i18n';
import type { NoteLines } from '@/shared/notes/note-lines';
import type { ProjectInfo } from '@/shared/projects/project-info';
import { SidebarWidthsProvider } from '@/shared/ui/sidebar-width';
import { CompactWindowProvider } from './compact-window';
import { createAppQueryClient } from './query-client';
import { useReportUncaughtErrors } from './report-uncaught-errors';
import { ShowWindowProvider } from './show-window';
import { TitleBarProvider } from './title-bar';
import { ToastsHost } from './toasts';

export function AppProviders({
    children,
    runtime = tauriRuntimePorts,
}: {
    children: ReactNode;
    runtime?: RuntimePorts;
}) {
    const [queryClient] = useState(createAppQueryClient);
    useReportUncaughtErrors(runtime.reportError);

    return (
        <QueryClientProvider client={queryClient}>
            <ShowWindowProvider value={runtime.showWindow}>
                <TitleBarProvider value={runtime.titleBar}>
                    <CompactWindowProvider value={runtime.compactWindow}>
                        <SettingsProvider value={runtime.settings}>
                            <TranslationBridge>
                                <ProjectsProvider value={runtime.projects}>
                                    <ProjectFolderProvider value={runtime.projectFolder}>
                                        <ProjectFolderSettingsBridge>
                                            <SidebarWidthsBridge>
                                                <SearchProvider value={runtime.search}>
                                                    <NotesProvider value={runtime.notes}>
                                                        <NotesSettingsBridge>
                                                            <MoveTargetsBridge
                                                                rank={runtime.search.rankNames}
                                                            >
                                                                <ToastsHost>{children}</ToastsHost>
                                                            </MoveTargetsBridge>
                                                        </NotesSettingsBridge>
                                                    </NotesProvider>
                                                </SearchProvider>
                                            </SidebarWidthsBridge>
                                        </ProjectFolderSettingsBridge>
                                    </ProjectFolderProvider>
                                </ProjectsProvider>
                            </TranslationBridge>
                        </SettingsProvider>
                    </CompactWindowProvider>
                </TitleBarProvider>
            </ShowWindowProvider>
        </QueryClientProvider>
    );
}

/** The attribute the page keeps the language chosen in, for what shows without the providers. */
export const LOCALE_ATTRIBUTE = 'data-locale';

/**
 * The UI's language: the settings', else the system's, which the first start stores (the tray and
 * the backend's dialogs speak the stored one). The window shows once the settings are read
 * (`AppShell`), so its first frame is in the right language.
 */
function TranslationBridge({ children }: { children: ReactNode }) {
    const settings = useSettingsWhenRead();
    const { change } = useChangeSettings();
    const locale = settings?.language ?? detectLocale(navigator.languages);
    const translator = useMemo(
        () => createTranslator(locale, formatTag(locale, navigator.languages)),
        [locale],
    );
    const unstored = settings !== undefined && settings.language === null;
    useEffect(() => {
        if (unstored) change((current) => ({ ...current, language: locale }));
    }, [unstored, change, locale]);
    // the page's language, and the one chosen, for the window's crash notice
    useEffect(() => {
        document.documentElement.lang = locale;
        document.documentElement.setAttribute(LOCALE_ATTRIBUTE, locale);
    }, [locale]);
    return <TranslationProvider value={translator}>{children}</TranslationProvider>;
}

/**
 * What the Files panel takes from the settings, which it cannot import: the view a diff opens in,
 * the one a file with a preview opens in, the copy template, the scrollbar's width, how long lines
 * show, where the recent commits are, how a repository's files are listed and whether its tree
 * shows only the changed ones, the defaults until the settings are read.
 * Read at startup alongside the projects, from the backend's memory, so the first diff asks for
 * the right view.
 */
function ProjectFolderSettingsBridge({ children }: { children: ReactNode }) {
    const settings = useSettingsWhenRead();
    const { change } = useChangeSettings();
    const value = useMemo(
        () => ({
            diffView: settings?.diffView ?? null,
            fileView: settings?.fileView ?? DEFAULT_VIEW_SETTINGS.fileView,
            copyTemplate: settings?.copyTemplate ?? DEFAULT_VIEW_SETTINGS.copyTemplate,
            scrollbar: settings?.diffScrollbar ?? DEFAULT_VIEW_SETTINGS.diffScrollbar,
            codeLines: settings?.codeLines ?? DEFAULT_VIEW_SETTINGS.codeLines,
            commitsPlace: settings?.commitsPlace ?? DEFAULT_VIEW_SETTINGS.commitsPlace,
            setCommitsPlace: (commitsPlace: CommitsPlace) =>
                change((current) => ({ ...current, commitsPlace })),
            repositoryView: settings?.repositoryView ?? DEFAULT_VIEW_SETTINGS.repositoryView,
            setRepositoryView: (repositoryView: RepositoryView) =>
                change((current) => ({ ...current, repositoryView })),
            onlyChanged: settings?.onlyChanged ?? DEFAULT_VIEW_SETTINGS.onlyChanged,
            setOnlyChanged: (onlyChanged: boolean) =>
                change((current) => ({ ...current, onlyChanged })),
        }),
        [settings, change],
    );
    return <ProjectFolderSettingsProvider value={value}>{children}</ProjectFolderSettingsProvider>;
}

/** Notes receives line wrapping and the global MCP switch from Settings. */
function NotesSettingsBridge({ children }: { children: ReactNode }) {
    useNotesSubscription();
    const settings = useSettingsWhenRead();
    const lines = settings?.noteLines ?? DEFAULT_VIEW_SETTINGS.noteLines;
    const mcpEnabled = settings?.mcpEnabled ?? false;
    const { change } = useChangeSettings();
    const value = useMemo(
        () => ({
            lines,
            mcpEnabled,
            setLines: (noteLines: NoteLines) => change((settings) => ({ ...settings, noteLines })),
        }),
        [lines, mcpEnabled, change],
    );
    return <NotesSettingsProvider value={value}>{children}</NotesSettingsProvider>;
}

const NO_PROJECTS: readonly ProjectInfo[] = [];

/** Where Notes can move notes: the projects, ranked by name as the palette ranks them. */
function MoveTargetsBridge({ rank, children }: { rank: MoveTargets['rank']; children: ReactNode }) {
    const projects = useProjects().data?.projects ?? NO_PROJECTS;
    const value = useMemo(() => ({ projects, rank }), [projects, rank]);
    return <MoveTargetsProvider value={value}>{children}</MoveTargetsProvider>;
}

const NO_WIDTHS: Readonly<Record<string, number>> = {};

/**
 * Every panel's sidebar widths, from the settings: the defaults until they are read; a width
 * stored before then is dropped, as the settings it would go into are not known yet. Each change
 * starts from the settings as they are then.
 */
function SidebarWidthsBridge({ children }: { children: ReactNode }) {
    const widths = useSettingsWhenRead()?.sidebarWidths ?? NO_WIDTHS;
    const { change } = useChangeSettings();
    const value = useMemo(
        () => ({
            widths,
            store: (sidebar: string, width: number | null) =>
                change((settings) => {
                    const sidebarWidths = { ...settings.sidebarWidths };
                    if (width === null) delete sidebarWidths[sidebar];
                    else sidebarWidths[sidebar] = width;
                    return { ...settings, sidebarWidths };
                }),
        }),
        [widths, change],
    );
    return <SidebarWidthsProvider value={value}>{children}</SidebarWidthsProvider>;
}
