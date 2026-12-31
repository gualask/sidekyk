import { createContext, createElement, type ReactNode, useContext } from 'react';
import type { NoteLines } from '@/shared/notes/note-lines';

/** What Notes takes from the settings, which the app reads and stores for it. */
export interface NotesSettings {
    lines: NoteLines;
    mcpEnabled: boolean;
    setLines: (lines: NoteLines) => void;
}

const NotesSettingsContext = createContext<NotesSettings | null>(null);

export function NotesSettingsProvider({
    value,
    children,
}: {
    value: NotesSettings;
    children: ReactNode;
}) {
    return createElement(NotesSettingsContext.Provider, { value }, children);
}

export function useNotesSettings(): NotesSettings {
    const settings = useContext(NotesSettingsContext);
    if (!settings) {
        throw new Error('useNotesSettings must be used within NotesSettingsProvider');
    }
    return settings;
}
