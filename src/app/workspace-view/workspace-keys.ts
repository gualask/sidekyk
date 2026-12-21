import { useEffect, useEffectEvent } from 'react';
import { type PaletteMode, paletteModeForKey } from '@/modules/search';
import { shortcutKey } from '@/shared/platform/shortcut';
import { isField, isInOverlay, isKeyTaken } from '@/shared/ui/keys';

/** A control that `↵` already presses: the key is its, not a zoom. */
const PRESSABLE = 'button, a[href], [role="button"], [role="radio"], [role="menuitem"]';

/**
 * Whether a printable key came without a shortcut modifier. `AltGr` counts as `Ctrl+Alt` on Linux
 * and Windows, and `⌥` types characters on macOS: `[` is `⌥è` on an Italian Mac, `AltGr+è` on
 * an Italian PC.
 */
function isPlain(event: KeyboardEvent): boolean {
    return !event.metaKey && (!event.ctrlKey || event.altKey);
}

/** What the workspace's keys do. */
interface WorkspaceKeys {
    /** Goes to the row or project before or after the one on screen (`[`, `]`); false if none. */
    switchProject: (step: -1 | 1) => boolean;
    zoomIn: () => void;
    /** A field was left with `Esc`. */
    fieldLeft: () => void;
    zoomOut: () => void;
    toggleSettings: () => void;
    togglePalette: (mode: PaletteMode) => void;
    toggleHelp: () => void;
    newNote: () => void;
}

/**
 * The workspace's keyboard: `↵` zooms in and `Esc` out (after leaving a field: `Esc` is
 * progressive), `[` and `]` switch row or project, `⌘,` (`Ctrl+,`) opens the settings, `⌘K`
 * (`Ctrl+K`) the command palette to go somewhere and `⌘F` (`Ctrl+F`) to find in the files, also
 * from inside the palette, `⌘N` (`Ctrl+N`) a new note, also from a field, and `?` the shortcuts.
 * Keys a field, a dialog or a menu takes are left to it.
 */
export function useWorkspaceKeys(actions: WorkspaceKeys) {
    const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
        if (event.defaultPrevented) return;
        const shortcut = shortcutAction(event, actions);
        if (shortcut) {
            event.preventDefault();
            shortcut();
            return;
        }
        if (event.key === 'Escape' && isField(event.target)) {
            event.target.blur();
            actions.fieldLeft();
            return;
        }
        if (isKeyTaken(event.target) || !isPlain(event)) return;
        if (plainKey(event, actions)) event.preventDefault();
    });

    useEffect(() => {
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, []);
}

/** What a key with `⌘` (`Ctrl`) does here, if anything: the settings, a new note, the palette. */
function shortcutAction(event: KeyboardEvent, actions: WorkspaceKeys): (() => void) | null {
    const shortcut = shortcutKey(event);
    if (shortcut === ',') return actions.toggleSettings;
    if (shortcut === 'n' && !isInOverlay(event.target)) return actions.newNote;
    const paletteKey = shortcut === null ? undefined : paletteModeForKey(shortcut);
    return paletteKey ? () => actions.togglePalette(paletteKey) : null;
}

/** Does what a plain key asks of the workspace; false when it asks nothing here. */
function plainKey(event: KeyboardEvent, actions: WorkspaceKeys): boolean {
    const { key } = event;
    if (key === 'Escape') {
        actions.zoomOut();
        return true;
    }
    if (key === 'Enter') {
        if (event.target instanceof Element && event.target.closest(PRESSABLE)) return false;
        actions.zoomIn();
        return true;
    }
    if (key === '?') {
        actions.toggleHelp();
        return true;
    }
    if (key === '[' || key === ']') return actions.switchProject(key === ']' ? 1 : -1);
    return false;
}
