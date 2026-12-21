import type { ComponentType } from 'react';
import type { ProjectFolder, ProjectInfo } from '@/shared/projects/project-info';
import { type Preloadable, preloadable } from '@/shared/ui/preloadable';

/**
 * Something the app asks a panel to show, such as a file picked in the command palette. Each
 * request is a new object, so asking twice for the same thing shows it twice.
 */
export interface PanelTarget {
    /** What to show, in the panel's own terms (the panel's module builds it). */
    key: string;
}

/** What the project's panel gets at its level (1), the whole width under the top bar. */
export interface PanelProps {
    project: ProjectInfo;
    /** The project's folder on screen, which its panels of files read; null without folder. */
    folder: ProjectFolder | null;
    /**
     * Where the panel shows what is open in it and the actions on it, through a portal: a row
     * over it, shown only while the panel puts something in it. Null until it is mounted.
     */
    header: HTMLElement | null;
    /**
     * What to show, when the app asks for something; null leaves the panel as the user left it.
     * A request, not state: the panel writes what it asks into its own state, does its effects
     * once, then says it took it (`targetTaken`), and the app forgets it
     * (`docs/architecture.md`, Frontend).
     */
    target: PanelTarget | null;
    /** The target given was applied: it is not given again. */
    targetTaken: (target: PanelTarget) => void;
    /** Looks for a text in all the project's files, as `⌘F` does from where no file is open. */
    findInFiles: (query: string) => void;
    /** Shows another folder of the project. */
    showFolder: (folderId: string) => void;
}

/**
 * The parts of a project's row at all projects: the line under its name (`lead`), the line under
 * it of what is not committed (`uncommitted`), and what ends the name's line (`end`).
 */
export type SummaryPart = 'lead' | 'uncommitted' | 'end';

/**
 * What a panel's summary gets: the project of the row it is on, and the part to show. The row
 * shows each summary once per part, so a summary shows nothing in the parts it has nothing for.
 */
export interface PanelSummaryProps {
    project: ProjectInfo;
    /**
     * The project's one folder, whose summary the row shows; null without folder, and with
     * several (their summaries are the project's folders').
     */
    folder: ProjectFolder | null;
    part: SummaryPart;
    /** The project's folder is a repository: false without folder, or for a folder without git. */
    repository: boolean;
}

/**
 * What a module gives the app to show as a project's panel (level 1), and on the project's row at
 * all projects. A panel knows nothing of where it sits.
 */
export interface PanelDefinition {
    /** Stable: names the panel, and its summary among a row's. */
    id: string;
    /**
     * The panel itself, loaded on its first show (one chunk per module). Its queries live inside
     * it, so a panel that is not on screen runs none. It is mounted again for another project, so
     * its state (a selection, a scroll position) always belongs to the project it shows.
     */
    view: Preloadable<PanelProps>;
    /**
     * What the panel tells about a project on its row at all projects (level 0), if anything.
     * A chunk of its own, loaded with level 0; it fetches only what the row shows.
     */
    summary?: Preloadable<PanelSummaryProps>;
}

/** A component of a module's UI, loaded by `load`, a dynamic `import()`. */
interface LazyPart<M, P> {
    load: () => Promise<M>;
    pick: (module: M) => ComponentType<P>;
}

/** Builds a panel whose component, and summary if any, are loaded on their first show. */
export function definePanel<M, S = never>({
    id,
    load,
    pick,
    summary,
}: { id: string } & LazyPart<M, PanelProps> & {
        summary?: LazyPart<S, PanelSummaryProps>;
    }): PanelDefinition {
    return {
        id,
        view: preloadable(load, pick),
        summary: summary ? preloadable(summary.load, summary.pick) : undefined,
    };
}
