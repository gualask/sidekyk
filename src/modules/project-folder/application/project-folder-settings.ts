import { createContext, createElement, type ReactNode, useContext } from 'react';
import type { CodeLines } from '@/shared/git/code-lines';
import type { CommitsPlace } from '@/shared/git/commits-place';
import type { DiffScrollbar } from '@/shared/git/diff-scrollbar';
import type { DiffView } from '@/shared/git/diff-view';
import type { FileView } from '@/shared/git/file-view';

/** What the Changes and Files panels take from the settings, which the app reads for them. */
export interface ProjectFolderSettings {
    /** The view a diff opens in; null until the settings are read. */
    diffView: DiffView | null;
    /** The view a file with a preview opens in. */
    fileView: FileView;
    /** What a copy from a diff puts on the clipboard. */
    copyTemplate: string;
    /** How wide the scrollbar beside a diff is. */
    scrollbar: DiffScrollbar;
    /** Whether lines longer than the viewer scroll sideways or wrap. */
    codeLines: CodeLines;
    /** Where the Changes panel shows the recent commits, and how the section moves them. */
    commitsPlace: CommitsPlace;
    setCommitsPlace: (place: CommitsPlace) => void;
}

const ProjectFolderSettingsContext = createContext<ProjectFolderSettings | null>(null);

export function ProjectFolderSettingsProvider({
    value,
    children,
}: {
    value: ProjectFolderSettings;
    children: ReactNode;
}) {
    return createElement(ProjectFolderSettingsContext.Provider, { value }, children);
}

export function useProjectFolderSettings(): ProjectFolderSettings {
    const settings = useContext(ProjectFolderSettingsContext);
    if (!settings) {
        throw new Error(
            'useProjectFolderSettings must be used within ProjectFolderSettingsProvider',
        );
    }
    return settings;
}
