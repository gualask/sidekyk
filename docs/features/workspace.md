# Workspace

The shell around the panel and the notes: the two levels and the zoom between them, the sidebars,
the top bar. Why two levels: `../product.md`. Keys, settings, toasts and what every area shares:
`ui-conventions.md`.

## Behaviour

- Level 0, all projects: the projects' column on the left (the Inbox's row, then a row per
  project, `overview.md`), the selected row's notes on the right with the room left (`notes.md`).
  Level 1, a project: its panel under the top bar, Files' sidebar and viewer (`files.md`), or
  Start while its WSL distro is stopped (`wsl.md`). The breadcrumb (All projects / project; with
  several folders the one on screen after the project, `project-folders.md`) in the top bar is
  the only "where am I": the panel has no title row.
- The zoom between them (View Transitions, 320 ms): the projects' column becomes Files' sidebar,
  the notes the viewer. A hidden window changes level immediately because WebKit rejects
  a transition before the first show.
- Start: level 0, the row selected last (the Inbox's included); `sidekyk <folder>` opens its
  project at level 1. A project of several folders asks which on entering (`project-folders.md`);
  a project without folder has no level 1: entering its row opens a new card's box for it
  (`note-box.md`). Until a folder's kind is read, level 1 draws nothing.
- Narrow window: the notes shrink to 320 px, then the projects' column to its 320 px; the
  window's least width (760 px) fits both. In the top bar, under 1024 px, the room on disk goes
  (`disk-space.md`), and the keys written on the buttons, which their tooltips still say; then the
  branch's name and "All projects" are cut, before the project's name and its folder's.
- Sidebars resize alike: Files' (160 px min, 280 default) and the projects' column (320 px min,
  340 default). Double click fits what it shows, again goes back; the content beside keeps
  240 px; one width per sidebar.
- The top bar: the breadcrumb; at level 1 the folder's facts 20 px apart, no separators (a
  repository's branch, `↑` and `↓` the commits not pushed and not pulled; against HEAD, the files
  changed as a changed file's icon and the count, words in the tooltip, "clean" when none, and the
  lines; the room on disk, `disk-space.md`); at its end, the same at both levels, "New todo" in the
  accent's color (`note-box.md`), the palette, problems, settings, shortcuts.

## How it is built

- `AppShell` (`app/app-shell/`) owns the level and what a level is asked to show (`useNavigation`:
  `zoom`, `toPanel`, `toNotes`); every level change goes through one function, in a view transition
  (`shared/ui/zoom-transition.ts`: `ZOOM_NAMES`, `side` and `content`, one element at a time each).
  Level 1 needs a project and a folder on screen; another project opens at the level seen. What is
  asked (a file, a note, a sub-task, the Inbox's field) is a request addressed by level (`app/asked.ts`,
  `../architecture.md`, Frontend), so a switch leaves it behind.
- The row selected and the project on screen (`app/project-entry.ts`): `select` shows a row at
  once and puts it on screen once it rests 150 ms (`SETTLE_MS`), its folder then told to the
  backend, which watches it; `enter` puts a project on screen at once, dropping a row still
  resting. The Inbox's row selected is `active: None`, no project on screen. Where a project or a
  row leads, by whether it has a folder: `app/app-shell/opening.ts`.
- First paint: level 0 (`ProjectsColumn`, `NotesPane`, a card's box) in the first chunk; Files'
  chunk starts loading in `main.tsx`, before the first render, the rows' summaries' once idle. A
  `preloadable` part, shown by `Preloaded`, renders at once once loaded, so a transition never
  captures an empty frame. `Preloaded` is one component at module level: a factory defining one
  fails Biome's `noComponentHookFactories` (React's `component-hook-factories`).
- Start at level 1: the backend keeps what the folder argument opened (`Launch::opened`:
  a project and its folder, or a folder above repositories to ask about, `project-folders.md`) and says the list
  changed; the frontend takes it once (`take_opened`). `onProjectsChanged` also runs once as listening starts, so a change made
  before is not missed.
- The panel and the row by the folder's kind (`app/project-views.ts`): `projectPanel` (Files;
  Start while the distro is stopped; none without folder) and `rowSummaries` (Files' and the
  notes'; the notes' alone without folder). A panel is a `PanelDefinition` (id, view, summary;
  `shared/panels/panel.ts`); `PanelFrame` (`app/workspace-view/`) shows it the whole width.
- Sidebar widths: one setting (`sidebarWidths`: `files`, `projects`) through
  `shared/ui/sidebar-width.ts`; a drag stores the width the layout allowed.

## Decisions

- The panel without title or icon: one panel at level 1, the breadcrumb names where it is.
- The folder on screen told once the selection rests 150 ms, at once on entering: holding `↓`
  over 20 rows starts one watcher, not 20; entering waits for nothing.
