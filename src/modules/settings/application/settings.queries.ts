import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { useCallback } from 'react';
import type { Settings } from '../domain/settings.types';
import { type SettingsPort, useSettingsPort } from './settings.port';

const settingsKey = ['settings'] as const;
const shortcutStatusKey = ['settings', 'global-shortcut'] as const;
const versionKey = ['settings', 'version'] as const;

/** The settings, read once per session: the backend answers from memory. */
function settingsQuery(port: SettingsPort) {
    return {
        queryKey: settingsKey,
        queryFn: () => port.getSettings(),
        staleTime: Number.POSITIVE_INFINITY,
    };
}

/** The settings; the component waits for them (`Suspense`). */
export function useSettings() {
    return useSuspenseQuery(settingsQuery(useSettingsPort()));
}

/**
 * The settings without waiting for them: `undefined` until read. Read at startup by what the
 * first screen needs of them (the view a diff opens in), from the backend's memory.
 */
export function useSettingsWhenRead(): Settings | undefined {
    return useQuery(settingsQuery(useSettingsPort())).data;
}

/**
 * Where each global shortcut stands: read at startup, for the top bar's problems, and again after
 * each change of the settings. The backend answers from memory.
 */
export function useGlobalShortcutStatus() {
    const port = useSettingsPort();
    return useQuery({
        queryKey: shortcutStatusKey,
        queryFn: () => port.getGlobalShortcutStatus(),
        staleTime: Number.POSITIVE_INFINITY,
    });
}

/**
 * Sends the settings to the backend, which applies and stores them. Changes run one at a time, in
 * the user's order, so the last one clicked is the one that stays. A failure puts the settings
 * back as the backend has them.
 */
function useUpdateSettings() {
    const port = useSettingsPort();
    const queryClient = useQueryClient();
    return useMutation({
        mutationKey: settingsKey,
        scope: { id: 'settings' },
        mutationFn: (settings: Settings) => port.setSettings(settings),
        onMutate: async (settings) => {
            await queryClient.cancelQueries({ queryKey: settingsKey, exact: true });
            queryClient.setQueryData(settingsKey, settings);
        },
        onSettled: () => {
            // Shortcuts may already be applied when saving an MCP change fails.
            void queryClient.invalidateQueries({ queryKey: shortcutStatusKey });
        },
        onError: () => {
            void queryClient.invalidateQueries({ queryKey: settingsKey, exact: true });
        },
    });
}

/** The app's version, read once; the settings wait for it (`Suspense`), as for themselves. */
export function useAppVersion() {
    const port = useSettingsPort();
    return useSuspenseQuery({
        queryKey: versionKey,
        queryFn: () => port.getVersion(),
        staleTime: Number.POSITIVE_INFINITY,
    });
}

/** Tells the backend a new shortcut is being typed, or no longer is. */
export function useShortcutRecording() {
    const port = useSettingsPort();
    return useCallback(
        (recording: boolean) => {
            void port.setShortcutRecording(recording).catch(() => undefined);
        },
        [port],
    );
}

/** A change of the settings: the next ones, from the current. */
type SettingsChange = (settings: Settings) => Settings;

/** A change the backend refused: the settings it tried, and why. */
export interface FailedChange {
    settings: Settings;
    error: unknown;
}

/**
 * Changes the settings from what is on screen now, not from what a render saw: two changes in a
 * row (two `⌥Z`, a drag ending as another lands) each keep the other's. Shown at once, then sent.
 * `failed`: the last change, when the backend refused it, until the next one starts.
 */
export function useChangeSettings(): {
    change: (change: SettingsChange) => void;
    failed: FailedChange | null;
} {
    const queryClient = useQueryClient();
    const { mutate, isError, variables, error } = useUpdateSettings();
    const change = useCallback(
        (change: SettingsChange) => {
            const current = queryClient.getQueryData<Settings>(settingsKey);
            if (!current) return;
            const next = change(current);
            queryClient.setQueryData(settingsKey, next);
            mutate(next);
        },
        [queryClient, mutate],
    );
    return { change, failed: isError && variables ? { settings: variables, error } : null };
}
