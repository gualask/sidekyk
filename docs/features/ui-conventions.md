# UI conventions

What every area of the UI shares: keys and their names, the focus ring, icons and copy, settings,
pickers, toasts and problems, errors while rendering. The levels and the top bar:
`workspace.md`.

## Behaviour

- Icons from Tabler. Copy is one icon everywhere, its tooltip says what it copies.
- Toasts for passing events (bottom center, at most three; errors stay); lasting problems in the
  top bar, each with its fix.
- The panel, or the notes at level 0, broken while rendering breaks alone: in its place "This
  panel stopped working", its error's message, Try again and Copy details; another project or
  folder (the panel), another row (the notes) tries again by itself. Anything else that breaks
  (top bar, the projects' column, dialogs) shows the same in the whole window, with Reload: the
  page loads again, the backend and what it saved untouched.
- Settings: a modal (`⌘,`), applied at once: theme (dark by default, no system following), language
  (`languages.md`), diff view and scrollbar width, long lines in code and in notes, copy template,
  how Markdown and SVG open (`previews.md`), the local agents' access (`agents-mcp.md`), the global
  shortcuts (`background.md`); at the end the version and Show log, which selects this session's log
  in the system's file manager, the previous one beside it (`tauri-plugin-opener`'s reveal), then
  Updates (`updates.md`). Not in the tray: a page broken once still shows it after a restart, the
  previous session kept; one broken at every start leaves the folder (`../testing.md`).

## Keys

`⌘` on macOS, `Ctrl` elsewhere.

- Level 0: `↑`/`↓` (`j`/`k`) with the focus in the projects' column, and `[`/`]` anywhere outside
  a field (going round), move the selection among the rows, the Inbox's included; `↵` enters the
  row selected: a project's panel, the Inbox's field, a new card's box for a project without
  folder; `Esc` in the field leaves it, the focus back on the row.
- Level 1: `Esc` leaves a commit's files, else goes to level 0, the project's row selected with
  the focus; `[`/`]` the previous or next project with a folder; `↵` is the panel's (`files.md`).
- Both: `Esc` first closes a field, menu or mode; `⌘`+scroll and pinch (macOS) between the levels,
  a pinch in over a row entering it; `⌘N` a new card's box (`note-box.md`), `⌘K` / `⌘F` the palette
  (`search.md`), `⌘,` settings, these from a field or over a dialog too.
- The settings, the palette and a new card's box are open one at a time, each in place of the others.
- `↵` held down acts once: opening a card it does not write in it, closing it does not open what
  takes the focus next. In a field it goes on breaking lines, if it was pressed there.
- The keys of a composition (a word chosen in Japanese or Chinese, an accent given to a letter) are
  the input method's: its `↵` and its `Esc` do nothing else.
- `?` shows the shortcuts in a card, bottom right: sections with a title, two columns.
- Keys read as each system's menus write them: `⇧⌘Z` on macOS, `Ctrl+Shift+Z`
  elsewhere. Enter is `↵` on macOS, Return's shape in Apple's help ("What are those symbols shown
  in menus"); Esc, Tab, Space are words, clearer in a hint than `⎋` or `⇥`.

## How it is built

- A focus ring drawn by script waits for a first key: before any input WebKit and Chromium both
  match `:focus-visible` for a focus given by script (checked in a WKWebView and in Chromium), as
  the row selected takes it at startup. `shared/ui/first-key.ts` marks the root at the first
  `keydown`; the `keys:` variant (`main.css`) draws only under that mark.
- Keys: `app/workspace-view/workspace-keys.ts`, the rows' arrows `ProjectsColumn`'s; keys a field,
  dialog or menu takes are theirs; panels listen with `useWindowKeys`, and the workspace skips
  handled keys. Two listen ahead of every field: `keepComposingKeys` (`shared/ui/composing-keys.ts`),
  which keeps a composition's keys from the page, and the one that takes `↵` held down (`heldEnter`).
  Handlers match `KeyboardEvent.key`, so a key works on any layout (`[` is `⌥è` on an
  Italian Mac); the shortcuts card (`ShortcutsHelp`, lazy) and the tooltips write their combinations
  by hand, which may name a key's place (`Mod+KeyN`, `Mod+Equal`): one keymap cannot drive both. The
  wheel listener exists only while `⌘`/`Ctrl` is held.
- Key names only in `shared/platform/keys.ts` (`keysLabel`, `withKeys`), from combinations as a
  global shortcut is stored (`Shift+Enter`, `Mod+K`); key caps: `shared/ui/KeyCaps.tsx`. Catalog
  texts take keys as placeholders (`{esc}`).
- Settings in effect: one copy in memory (`AppliedSettings`, `desktop/application/settings.rs`),
  read at startup, written on each change. `set_settings` applies only what differs: theme and
  language set again only when changed, the shortcut only when not registered as asked; a dragged
  sidebar only writes the file. Ordinary preferences survive a failed save for this session.
  [MCP access](agents-mcp.md#consistency-and-transport) keeps its last saved value.
- Pickers (the palette, Move, the folder to open): one shell, field and row of keys
  (`shared/ui/PickerDialog.tsx`), rows `.pick-row`, names ranked by `useRanking`; each keeps its
  own list and keys.
- Toasts (`useShowToast`) say what the screen does not: a failure nothing there waits for, what can
  be undone, what happened elsewhere (a note added to another project, an export written, an update
  found), the last change reached. Base UI's toaster loads with the first. A toast with an action
  (Undo) stays 6 s. Dialogs show their own errors. Problems (`app/problems.ts`) are derived from
  caches, never fetched.
- Errors while rendering: `shared/ui/ErrorBoundary` (our own class, about 30 lines) around the panel
  in `PanelFrame` (reset by project and folder), around the notes at level 0 (`Workspace`, reset by
  book) and around the app in `App.tsx`; `CrashNotice` shows them. A caught error goes to
  `window.reportError`, so it reaches the log as an uncaught one does (`useReportUncaughtErrors`, or
  an error thrown out of a task where `reportError` is missing). The window's notice takes the
  language the app chose from `<html data-locale>`, else the system's, not from the providers, which
  may be what broke; a crash before the first show still shows within the backend's 3 s deadline.
  Try again cannot bring back a panel whose chunk failed to load (`React.lazy` keeps the failure):
  Reload does.

## Decisions

- Base UI (`@base-ui/react`, pinned to an exact version) for palette, menus,
  selects, tooltips, toasts: maintained, headless, virtualizes with `@tanstack/react-virtual`.
  Compared (kB gzip, palette/tooltip): Base UI 42/34, Radix+cmdk 19.5/21 (Radix slowing, cmdk
  not virtualized), Headless UI 54/none, Ariakit 38/35 (0.x), Ark 48/25, React Aria 56/22.
  CSS-only tooltips cannot flip.
