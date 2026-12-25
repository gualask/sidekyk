import { MACOS } from './system';

/** The `KeyboardEvent.key` of the platform's shortcut modifier. */
export const SHORTCUT_MODIFIER = MACOS ? 'Meta' : 'Control';

/** Whether only the platform's modifier is held among `⌘` and `Ctrl`, as a shortcut needs. */
export function hasShortcutModifier(event: { metaKey: boolean; ctrlKey: boolean }): boolean {
    return MACOS ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
}

/** Whether `⌘`, `Ctrl` or `⌥` (`Alt`) is held. `⇧` types characters too, and is asked apart. */
export function hasModifier(event: {
    metaKey: boolean;
    ctrlKey: boolean;
    altKey: boolean;
}): boolean {
    return event.metaKey || event.ctrlKey || event.altKey;
}

/**
 * The key of a shortcut made with the platform's modifier and no `⌥` (`Alt`), lowercased, as
 * shortcuts are named (`k` for `⌘K`); null for any other key.
 */
export function shortcutKey(event: {
    metaKey: boolean;
    ctrlKey: boolean;
    altKey: boolean;
    key: string;
}): string | null {
    return hasShortcutModifier(event) && !event.altKey ? event.key.toLowerCase() : null;
}
