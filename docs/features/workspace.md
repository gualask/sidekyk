# Workspace

The shell around the panels: zoom levels, tiles and sidebars, keys, settings, toasts and
problems. Why semantic zoom: `../product.md`.

## Behaviour

- Levels: 0 all projects (the Inbox, `notes.md`, and the projects' rows, `overview.md`), 1 a project's
  panels as tiles, 2 one panel full screen; View Transitions, 320 ms. The breadcrumb (All projects
  / project / panel; with several folders the one on screen after the project,
  `project-folders.md`) in the top bar is the only "where am I".
- Start: level 0, the project shown last selected; `sidekyk <folder>` opens its
  project at level 1. A project of several folders asks which on entering (`project-folders.md`).
- Panels from the project, Files (`1`) and Notes (`2`): a repository has Files, the main tile
  (sidebar and viewer), and Notes beside; a folder without git Notes (the main tile) and Files
  beside, its tree alone, whose file picked opens Files full screen (`files.md`); no folder, Notes only, shown at level 1 as full screen and with
  no level 2 (`↵`, zooming in and `1`-`9` do nothing). The top
  bar's facts only for a repository. `git init` or `.git` removed switches the panels at the level
  shown. A stopped WSL distro: `wsl.md`. Until the kind is read, nothing is drawn.
- Level 0 in a narrow window: the projects' rows give way first, down to 320 px, then the Inbox
  down to 320 px; the window's least width (760 px) fits both.
- Tiles, the only level 1 layout (no tabs): the main tile on the left keeps 560 px;
  the others in the side column, which gives way first. The column has one width, at least the
  widest tile shown (Files 160 px, Notes 320 px): Files' sidebar's while Files is in it (as VS
  Code's sidebar), else its own, so Files' sidebar in the main tile never resizes Notes. Its
  splitter's double click fits; the one between Files and Notes evens them. Files and Notes
  minimize to chips in the top bar; each project keeps its tiles.
- Sidebars resize alike: Files' (160 px min, 280 default), Notes'
  lists, the Inbox (320 px min, 40% of the window until dragged). Double click fits what it shows,
  again goes back; the content beside keeps 240 px; one width per sidebar, in a tile and full
  screen.
- Panel headers: in a tile the icon (title and key in its tooltip), what is open, icon actions;
  full screen no header when empty. Icons from Tabler. Copy is one icon everywhere, its tooltip
  says what it copies.
- Toasts for passing events (bottom center, at most three; errors stay); lasting problems in the
  top bar, each with its fix.
- A panel that breaks while rendering breaks alone: in its place "This panel stopped
  working", its error's message, Try again and Copy details; another project or folder tries it
  again by itself. Anything else that breaks (top bar, level 0, dialogs) shows the same in the
  whole window, with Reload: the page loads again, the backend and what it saved untouched.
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

- `↵`/`Esc` zoom (`Esc` first closes a field, menu or mode, or leaves a commit's files); `1`-`9` panels; `[`/`]` projects;
  `←`/`→` tiles at level 1 (the selected tile takes `j`/`k`); `⌘`+scroll and pinch (macOS) zoom
  under the pointer.
- `⌘K` / `⌘F` the palette (`search.md`), `⌘,` settings, `⌘N` a new note: the project's Notes at
  levels 1 and 2, the Inbox at level 0.
- `?` shows the shortcuts in a card, bottom right: sections with a title, two columns.
- Keys read as each system's menus write them: `⇧⌘Z` on macOS, `Ctrl+Shift+Z`
  elsewhere. Enter is `↵` on macOS, Return's shape in Apple's help ("What are those symbols shown
  in menus"); Esc, Tab, Space are words, clearer in a hint than `⎋` or `⇥`.

## How it is built

- `AppShell` (`app/app-shell/`) owns the level, the selected tile or full-screen panel and the
  pending target (`useNavigation`); every level change goes through `zoom` in a view transition.
  The level shown is as deep as the project goes; another project opens at the level seen. A target (`⌘N`, a file from the palette) names its
  project, so a switch leaves it behind. Level 0 composes `InboxColumn` and `ProjectsOverview`,
  both in the first chunk. Panel chunks start loading in `main.tsx`, before the first render. A
  `preloadable` part, shown by `Preloaded`, renders at once once loaded, so a transition never
  captures an empty frame. `Preloaded` is one component at module level: a factory
  defining one fails Biome's `noComponentHookFactories` (React's `component-hook-factories`).
- Start at level 1: the backend keeps what the folder argument opened (`Launch::opened`:
  a project and its folder, or a folder above repositories to ask about, `project-folders.md`) and says the list
  changed; the frontend takes it once (`take_opened`). `onProjectsChanged` also runs once as listening starts, so a change made
  before is not missed.
- Panels (`app/panels.ts`): each says what it needs (`PanelDefinition.needs`: Files a folder,
  Notes nothing); `projectTiles(kind)` gives a project's panels in their keys'
  order, the main tile (the first, Notes without git), its row's summaries and what opens full
  screen. A tile's panel can open itself full screen (`PanelProps.zoomIn`). A panel asked for that the project
  lacks gives way to its main one.
- Keys: `app/workspace-view/workspace-keys.ts`; keys a field, dialog or menu takes are theirs; panels listen with
  `useWindowKeys`, and the workspace skips handled keys. Handlers match `KeyboardEvent.key`, so a
  key works on any layout (`[` is `⌥è` on an Italian Mac); the shortcuts card (`ShortcutsHelp`,
  lazy) and the tooltips write their combinations by hand, which may name a key's place (`Mod+KeyN`,
  `Mod+Equal`): one keymap cannot drive both. The wheel listener exists only while `⌘`/`Ctrl` is
  held.
- Key names only in `shared/platform/keys.ts` (`keysLabel`, `withKeys`), from combinations as a
  global shortcut is stored (`Shift+Enter`, `Mod+K`); key caps: `shared/ui/KeyCaps.tsx`. Catalog
  texts take keys as placeholders (`{esc}`).
- Tiles: `SideColumn` owns the column's width (`sideWidth`: `sidebarWidths.files` or
  `column`); a splitter's double click
  fits what tiles report (`PanelProps.tileFit`). Each tile keeps its place in the tree, so
  minimizing one never remounts the other; chips share `zoom-panel-*` names with their tiles for
  the view transition. Per project (`ProjectList.layouts`, `set_project_layout`): shown in the same
  render, stored after.
- Sidebar widths: one setting (`sidebarWidths`: `files`, `column`, `notes`, `inbox`; a stored `changes` is
  dropped as the settings are read) through `shared/ui/sidebar-width.ts`; a drag stores the
  width the layout allowed.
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
- Errors while rendering: `shared/ui/ErrorBoundary` (our own class, about 30 lines) around each
  panel in `PanelTile` (reset by project and folder) and around the app in `App.tsx`;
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
- Panel icon in a tile, not its title: the title repeated what the panel shows.
- Notes the main tile of a folder without git, not Files: its uses are a
  topic with its material, a folder of documents or images, notes with captures; the files are
  looked up, a key away. A file picked in the tree opens Files full screen, not in the main tile in
  place of the notes (one meaning per tile, no new part) nor in a wider column (as wide as the
  tree). An agent at work before `git init` is a short phase.
