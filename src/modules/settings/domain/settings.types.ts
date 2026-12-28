/**
 * Wire contracts with the Rust backend (`contracts.rs` and `mcp.rs` in
 * `src-tauri/crates/core/src/settings/domain/`).
 * Change both sides together.
 */

import type { CodeLines } from '@/shared/git/code-lines';
import type { CommitsPlace } from '@/shared/git/commits-place';
import type { DiffScrollbar } from '@/shared/git/diff-scrollbar';
import type { DiffView } from '@/shared/git/diff-view';
import type { FileView } from '@/shared/git/file-view';
import type { RepositoryView } from '@/shared/git/repository-view';
import type { Locale } from '@/shared/i18n';
import type { NoteLines } from '@/shared/notes/note-lines';

/** The app's colors: a choice of its own, never the system's; dark by default. */
export type Theme = 'dark' | 'light';

export type McpClient = 'codex' | 'claudeCode';

/** Global registration for this user, independent of access and of any live connection. */
export type McpClientStatus = 'cliMissing' | 'available' | 'installed' | 'manual' | 'conflict';

/**
 * A shortcut from any app for showing Sidekyk, capturing an area or opening a quick note.
 * `keys` is its combination as the backend registers it: modifiers first,
 * then a `KeyboardEvent.code`, such as `Control+Alt+Space` (see `shortcut-keys.ts`). Kept on Linux,
 * which registers no shortcut of its own.
 */
export interface GlobalShortcut {
    enabled: boolean;
    keys: string;
}

export interface Settings {
    /** The UI's language; null until the system's is stored, at the first start. */
    language: Locale | null;
    theme: Theme;
    /** The shortcut that shows and hides Sidekyk. */
    globalShortcut: GlobalShortcut;
    /** The shortcut that captures an area of the screen. */
    captureShortcut: GlobalShortcut;
    /** The shortcut that opens a quick note for the Inbox. */
    noteShortcut: GlobalShortcut;
    /** The view a diff opens in. */
    diffView: DiffView;
    /** How a file that has a preview opens. */
    fileView: FileView;
    /** How wide the scrollbar beside a diff, the map of its changes, is. */
    diffScrollbar: DiffScrollbar;
    /** How the viewer shows a line longer than its width: scrolled sideways, or wrapped. */
    codeLines: CodeLines;
    /** What a copy from a diff puts on the clipboard (`shared/copy/copy-template.ts`). */
    copyTemplate: string;
    /** The sidebars' widths in pixels, as last dragged, by sidebar; one missing takes its default. */
    sidebarWidths: Record<string, number>;
    /** Where the Files panel shows the recent commits. */
    commitsPlace: CommitsPlace;
    /** The view Files' sidebar shows, for every repository. */
    repositoryView: RepositoryView;
    /** Whether a repository's tree shows only its changed files. */
    onlyChanged: boolean;
    /** How a note's long lines show. */
    noteLines: NoteLines;
    /** Local agents may read all projects and create, complete and reopen their cards. */
    mcpEnabled: boolean;
}

/**
 * What a global shortcut does: shows and hides Sidekyk, captures an area of the screen, or opens a
 * quick note for the Inbox.
 */
export type ShortcutAction = 'toggle' | 'capture' | 'note';

/**
 * Where each global shortcut stands; `capture` and `note` are null where capture or the quick note
 * is not built yet.
 */
export interface GlobalShortcutStatuses {
    toggle: GlobalShortcutStatus;
    capture: GlobalShortcutStatus | null;
    note: GlobalShortcutStatus | null;
}

/** Where a global shortcut stands, as the backend registered it. */
export type GlobalShortcutStatus =
    | { kind: 'off' }
    /**
     * Registered. `conflict`: macOS uses the same keys for a shortcut of its own, which gets them
     * first.
     */
    | { kind: 'active'; keys: string; conflict: boolean }
    /**
     * The stored shortcut could not be registered at startup, as another app or the system holds
     * it: it does not work.
     */
    | { kind: 'refused'; keys: string }
    /** The stored shortcut has another's keys, which that one took first: it does not work. */
    | { kind: 'inUse'; keys: string }
    /** No global shortcut on this system: the plugin could not start. */
    | { kind: 'unavailable' }
    /** Linux: the desktop's own shortcut runs this command, which does what the shortcut would. */
    | { kind: 'command'; command: string };
