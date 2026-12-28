export { type SettingsPort, SettingsProvider } from './application/settings.port';
export {
    useChangeSettings,
    useGlobalShortcutStatus,
    useSettingsWhenRead,
} from './application/settings.queries';
export { useUpdateNotice } from './application/updates';
export { SHORTCUT_ACTIONS, SHORTCUT_SETTING } from './domain/global-shortcuts';
export { mcpChange } from './domain/mcp-clients';
export type {
    GlobalShortcutStatuses,
    McpClient,
    McpClientStatus,
    Settings,
} from './domain/settings.types';
export { DEFAULT_VIEW_SETTINGS } from './domain/settings-defaults';
export { shortcutProblem } from './domain/shortcut-problem';

/** The settings dialog, loaded once the window is idle after the first paint, or on first use. */
export const loadSettingsDialog = () => import('./interfaces/SettingsDialog');
