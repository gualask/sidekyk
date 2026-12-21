# Workspace

The shell around the panel and the notes: the two levels, sidebars, keys, settings, toasts and
problems. Why two levels: `../product.md`.

## Behaviour

- Level 0, all projects: the projects' column on the left (the Inbox's row, then a row per
  project, `overview.md`), the selected row's notes on the right with the room left (`notes.md`).
  Level 1, a project: its panel under the top bar, Files' sidebar and viewer (`files.md`), or
  Start while its WSL distro is stopped (`wsl.md`). The breadcrumb (All projects / project; with
  several folders the one on screen after the project, `project-folders.md`) in the top bar is
  the only "where am I"; the top bar's facts at level 1 for a repository.
- The zoom between them (View Transitions, 320 ms): the projects' column becomes Files' sidebar,
  the notes the viewer; back the other way.
- Start: level 0, the row selected last (the Inbox's included); `sidekyk <folder>` opens its
  project at level 1. A project of several folders asks which on entering (`project-folders.md`);
  a project without folder has no level 1: entering its row focuses its notes' field. Until a
  folder's kind is read, level 1 draws nothing.
- Narrow window: the notes shrink to 320 px, then the projects' column to its 320 px; the
  window's least width (760 px) fits both.
- Sidebars resize alike: Files' (160 px min, 280 default) and the projects' column (320 px min,
  340 default). Double click fits what it shows, again goes back; the content beside keeps
  240 px; one width per sidebar.
- The panel's header: a row over it, only while the panel puts something there (what is open,
  its icon actions); no title, the breadcrumb names where it is. Icons from Tabler. Copy is one
  icon everywhere, its tooltip says what it copies.
- Toasts for passing events (bottom center, at most three; errors stay); lasting problems in the
  top bar, each with its fix.
- The panel, or the notes at level 0, broken while rendering breaks alone: in its place "This
  panel stopped working", its error's message, Try again and Copy details; another project or
  folder (the panel), another row (the notes) tries again by itself. Anything else that breaks
  (top bar, the projects' column, dialogs) shows the same in the whole window, with Reload: the
  page loads again, the backend and what it saved untouched.
- Settings: a modal (`⌘,`), applied at once: theme (dark by default, no system following),
  language (`languages.md`), diff view and scrollbar width, long lines in code and in notes, copy
  template, how Markdown and SVG open (`previews.md`), the global shortcuts (`background.md`); at
  the end the version and Show log, which selects this session's log in the system's file
  manager, the previous one beside it (`tauri-plugin-opener`'s reveal), then Updates
  (`updates.md`). Not in the tray: a page
  broken once still shows it after a restart, the previous session kept; one broken at every
  start leaves the folder (`../testing.md`).

## Keys

`⌘` on macOS, `Ctrl` elsewhere.

- Level 0: `↑`/`↓` (`j`/`k`) with the focus in the projects' column, and `[`/`]` anywhere outside
  a field (going round), move the selection among the rows, the Inbox's included; `↵` enters the
  row selected, or focuses the notes' field on the Inbox or a project without folder; `⌘N` the
  selected row's notes' field; `Esc` in that field closes it, the focus back on the row.
- Level 1: `Esc` leaves a commit's files, else goes to level 0, the project's row selected with
  the focus; `[`/`]` the previous or next project with a folder; `↵` is the panel's (`files.md`);
  `⌘N` the note's box over the project (`quick-note.md`).
- Both: `Esc` first closes a field, menu or mode; `⌘`+scroll and pinch (macOS) between the levels,
  a pinch in over a row entering it; `⌘K` / `⌘F` the palette (`search.md`), `⌘,` settings.
- `?` shows the shortcuts in a card, bottom right: sections with a title, two columns.
- Keys read as each system's menus write them: `⇧⌘Z` on macOS, `Ctrl+Shift+Z`
  elsewhere. Enter is `↵` on macOS, Return's shape in Apple's help ("What are those symbols shown
  in menus"); Esc, Tab, Space are words, clearer in a hint than `⎋` or `⇥`.

## How it is built

- `AppShell` (`app/app-shell/`) owns the level and what a level is asked to show
  (`useNavigation`: `zoom`, `toPanel`, `toNotes`); every level change goes through one function,
  in a view transition (`shared/ui/zoom-transition.ts`: `ZOOM_NAMES`, `side` and `content`, one
  element at a time each). Level 1 needs a project and a folder on screen; another project opens
  at the level seen. What is asked (a file, a list, a note, the field) is a request addressed by
  level (`app/asked.ts`, `../architecture.md`, Frontend), so a switch leaves it behind.
- The row selected and the project on screen (`app/project-entry.ts`): `select` shows a row at
  once and puts it on screen once it rests 150 ms (`SETTLE_MS`), its folder then told to the
  backend, which watches it; `enter` puts a project on screen at once, dropping a row still
  resting. The Inbox's row selected is `active: None`, no project on screen. Where a project, a
  row or `⌘N` leads, by whether it has a folder: `app/app-shell/opening.ts`.
- First paint: level 0 (`ProjectsColumn`, `NotesPane` with `Composer` and `NoteCard`) in the
  first chunk; Files' chunk starts loading in `main.tsx`, before the first render, the rows'
  summaries' once idle. A `preloadable` part, shown by `Preloaded`, renders at once once loaded,
  so a transition never captures an empty frame. `Preloaded` is one component at module level: a
  factory defining one fails Biome's `noComponentHookFactories` (React's
  `component-hook-factories`).
- Start at level 1: the backend keeps what the folder argument opened (`Launch::opened`:
  a project and its folder, or a folder above repositories to ask about, `project-folders.md`) and says the list
  changed; the frontend takes it once (`take_opened`). `onProjectsChanged` also runs once as listening starts, so a change made
  before is not missed.
- The panel and the row by the folder's kind (`app/project-views.ts`): `projectPanel` (Files;
  Start while the distro is stopped; none without folder) and `rowSummaries` (Files' and the
  notes'; the notes' alone without folder). A panel is a `PanelDefinition` (id, view, summary;
  `shared/panels/panel.ts`); `PanelFrame` (`app/workspace-view/`) shows it the whole width, its
  header a portal (`PanelProps.header`).
- A focus ring drawn by script waits for a first key: before any input WebKit and Chromium both
  match `:focus-visible` for a focus given by script (checked in a WKWebView and in Chromium), as
  the row selected takes it at startup. `shared/ui/first-key.ts` marks the root at the first
  `keydown`; the `keys:` variant (`main.css`) draws only under that mark.
- Keys: `app/workspace-view/workspace-keys.ts`, the rows' arrows `ProjectsColumn`'s; keys a
  field, dialog or menu takes are theirs; panels listen with `useWindowKeys`, and the workspace
  skips handled keys. Handlers match `KeyboardEvent.key`, so a
  key works on any layout (`[` is `⌥è` on an Italian Mac); the shortcuts card (`ShortcutsHelp`,
  lazy) and the tooltips write their combinations by hand, which may name a key's place (`Mod+KeyN`,
  `Mod+Equal`): one keymap cannot drive both. The wheel listener exists only while `⌘`/`Ctrl` is
  held.
- Key names only in `shared/platform/keys.ts` (`keysLabel`, `withKeys`), from combinations as a
  global shortcut is stored (`Shift+Enter`, `Mod+K`); key caps: `shared/ui/KeyCaps.tsx`. Catalog
  texts take keys as placeholders (`{esc}`).
- Sidebar widths: one setting (`sidebarWidths`: `files`, `projects`) through
  `shared/ui/sidebar-width.ts`; a drag stores the width the layout allowed. The widths of the
  sidebars gone (`SIDEBARS_GONE` in the settings' contract) are left out as the settings are read
  and taken as read (`take_sidebars_gone`), so the settings' next change writes the file without
  them; a list of those gone, so a sidebar added needs nothing there.
- Settings in effect: one copy in memory (`AppliedSettings`, `desktop/application/settings.rs`), read at startup, written on each
  change. `set_settings` applies only what differs: theme and language set again only
  when changed, the shortcut only when not registered as asked; a dragged sidebar only writes the
  file.
- Pickers (the palette, Move, the folder to open): one shell, field and row of keys
  (`shared/ui/PickerDialog.tsx`), rows `.pick-row`, names ranked by `useRanking`; each keeps its
  own list and keys.
- Toasts (`useShowToast`) only for failures nothing on screen waits for; Base UI's toaster loads
  with the first. A toast with an action (Undo) stays 6 s. Dialogs show their own errors. Problems
  (`app/problems.ts`) are derived from caches, never fetched.
- Errors while rendering: `shared/ui/ErrorBoundary` (our own class, about 30 lines) around the
  panel in `PanelFrame` (reset by project and folder), around the notes at level 0 (`Workspace`,
  reset by book) and around the app in `App.tsx`;
  `CrashNotice` shows them. A caught error goes to `window.reportError`, so it reaches the log as
  an uncaught one does (`useReportUncaughtErrors`, or an error thrown out of a task where
  `reportError` is missing). The window's notice takes the language the app chose from
  `<html data-locale>`, else the system's, not from the providers, which may be what broke; a
  crash before the first show still shows within the backend's 3 s deadline. Try again cannot
  bring back a panel whose chunk failed to load (`React.lazy` keeps the failure): Reload does.

## Decisions

- Base UI (`@base-ui/react`, pinned to an exact version) for palette, menus,
  selects, tooltips, toasts: maintained, headless, virtualizes with `@tanstack/react-virtual`.
  Compared (kB gzip, palette/tooltip): Base UI 42/34, Radix+cmdk 19.5/21 (Radix slowing, cmdk
  not virtualized), Headless UI 54/none, Ariakit 38/35 (0.x), Ark 48/25, React Aria 56/22.
  CSS-only tooltips cannot flip. Never in the first paint chunk.
- The panel without title or icon: one panel at level 1, the breadcrumb names where it is.
- The folder on screen told once the selection rests 150 ms, at once on entering: holding `↓`
  over 20 rows starts one watcher, not 20; entering waits for nothing.
