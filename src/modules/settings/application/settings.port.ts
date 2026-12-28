import { createContext, createElement, type ReactNode, useContext } from 'react';
import type {
    GlobalShortcutStatuses,
    McpClient,
    McpClientStatus,
    Settings,
} from '../domain/settings.types';

/** The settings' runtime boundary: the native backend, or a fixture in browser dev mode. */
export interface SettingsPort {
    getSettings(): Promise<Settings>;
    agentExecutable(): Promise<string | null>;
    mcpClientStatus(client: McpClient): Promise<McpClientStatus>;
    /** Recheck before writing. A manual registration or another server is left alone. */
    setMcpClient(client: McpClient, installed: boolean): Promise<McpClientStatus>;
    /**
     * Applies the settings at once (the window's theme, the global shortcuts) and stores them. A
     * shortcut the system turns down fails with `shortcut_taken`, one with the other's keys with
     * `shortcut_in_use`; either leaves every setting as it was.
     */
    setSettings(settings: Settings): Promise<Settings>;
    getGlobalShortcutStatus(): Promise<GlobalShortcutStatuses>;
    /**
     * While a new shortcut is typed, pressing a current one does nothing: it neither acts nor
     * reaches the field.
     */
    setShortcutRecording(recording: boolean): Promise<void>;
    /** The app's version, as its bundle has it. */
    getVersion(): Promise<string>;
    /** This session's log selected in the system's file manager, the previous one beside it. */
    revealLog(): Promise<void>;
    /** A version newer than this one on the release server, or null; none in a development build. */
    checkUpdate(): Promise<string | null>;
    /**
     * Downloads the version `checkUpdate` found, installs it and restarts the app: it resolves
     * only if another install was already going. Fails when the download, its signature or the
     * install does.
     */
    installUpdate(): Promise<void>;
    /** Each whole percent of the update downloaded while it installs; null when its size is unknown. */
    onUpdateProgress(listener: (percent: number | null) => void): () => void;
}

const SettingsPortContext = createContext<SettingsPort | null>(null);

export function SettingsProvider({
    value,
    children,
}: {
    value: SettingsPort;
    children: ReactNode;
}) {
    return createElement(SettingsPortContext.Provider, { value }, children);
}

export function useSettingsPort(): SettingsPort {
    const port = useContext(SettingsPortContext);
    if (!port) {
        throw new Error('useSettingsPort must be used within SettingsProvider');
    }
    return port;
}
