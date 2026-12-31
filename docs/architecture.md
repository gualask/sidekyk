# Architecture

Tauri 2 app: React/Vite frontend in `src/`, Rust backend in `src-tauri/`, a modular monolith as in
Fyler. Each area in `features/`; the backend's crates, modules and layers in `backend.md`; how git
runs and the watcher in `git-and-watching.md`.

## Data flow

```text
agent edits files ─▶ watcher of the project on screen (notify, 250 ms quiet period,
                       at most one report per second while changes go on)
                       └─▶ reads not watched (git's own would loop)
                       └─▶ hidden window: batch dropped, project only marked
                       └─▶ paths git ignores sorted out (check-ignore, cached per directory);
                           without git, those the walk's rules hide; they count only where
                           Files shows them (an ignored folder opened, an ignored entry
                           coming or going)
                       └─▶ `.git` come or gone at the root: watched again as the other kind
                       └─▶ "folder-changed" { folderId, gitDir, paths, kindChanged, ignored }
                             └─▶ frontend invalidates ['project-folder', folderId, …]
                                 (kindChanged: reset; commits and staged diffs only when
                                 gitDir; the open file, diff and colors only when paths touch
                                 them; ignored: only folders and the open file they touch;
                                 paths null over 100 or when unknown)
                                   ├─▶ get_repository_snapshot   status + numstats, with summary
                                   ├─▶ get_repository_summary    level 0 only
                                   ├─▶ get_file_diff             one file, one area
                                   ├─▶ get_recent_commits        only while unfolded
                                   ├─▶ get_directory             each open folder, from memory,
                                   │                             the snapshot's deleted paths
                                   │                             below it laid in; an ignored
                                   │                             one from disk
                                   ├─▶ get_recent_files          only while Recent shows
                                   ├─▶ get_file_content          the unchanged file shown
                                   ├─▶ get_markdown_preview      a Markdown file as it reads
                                   ├─▶ get_file_stamp            an image's size and mtime
                                   └─▶ get_syntax_colors         blocks of lines on screen
```

- A commit's files and diffs never change: cached under `['commit', …]`, read once; so does a git
  object's size (`get_blob_size`, a side of an image's diff), under `['blob', …]`. The folder's
  room on disk (`get_folder_size`) is outside `['project-folder', …]` too: read when the folder
  first shows, again on a click, never on a change (`features/disk-space.md`).
- Commands name a project, or one of its folders, by its id and serve only those of the list; the core
  reads a folder by its root on the machine that holds it (`features/wsl.md`).

## Frontend

- `app/`: composition root: providers, shell (`app-shell/`: levels, dialogs, where a project or
  a row leads), top bar (`top-bar/`), the panel's frame with the keys and zoom gestures
  (`workspace-view/`), the panel and row summaries by a folder's kind (`project-views.ts`), the
  row selected and the project on screen (`project-entry.ts`), problems.
- `modules/`: `projects` (list, level 0's column, dialogs), `project-folder` (Files, the folder's
  kind; the viewer in `interfaces/viewer/`, the panel in `files/`, its row summary in
  `summary/`), `notes` (level 0's notes, a card's box), `search` (the palette;
  ranking and reading are the backend's), `settings`. Inside each, layers pointing inward:
  `domain/` (wire types, parsers, rules), `application/` (the port, queries, hooks), `interfaces/`
  (components). Files one lazy chunk. Inside a layer, a folder groups what one owner
  uses; a file two of them use stays in the folder above.
- `infrastructure/`: the two implementations of `RuntimePorts` (`runtime-ports.ts`), `tauri/` (the
  backend) and `fixtures/` (in memory, for the browser), a file per port in each but the fixtures'
  window ports, in one (`window.ts`: the compact window's state is also the quick note's and the
  capture's), the scenarios' data in `*.fixture-data.ts`; `app/` picks one, `DevModePage.tsx` the
  fixtures in a chunk loaded only in dev builds. `shared/`: tokens, primitives, session state (`useSessionState`),
  keys, errors, i18n, the panel contract, the project type.
- Rules (`pnpm boundaries:check`): `app` composes and owns no workflow state; `modules` never import
  `app`, `infrastructure` or another module; outside a module only its `index.ts`; inside one,
  `domain` imports neither `application` nor `interfaces`, `application` not `interfaces`;
  `infrastructure` never imports `app`; `shared` imports only `shared`; `@tauri-apps/*` only in
  `infrastructure/tauri/`; `infrastructure/fixtures/` only from `app/DevModePage.tsx`; only
  `shared/projects/` reads a location's variant (`project-place.ts`), the fixtures aside. A
  relative import meets the rules of the `@/` path it names.
- Panels: `PanelDefinition` and `PanelProps` (`shared/panels/panel.ts`): what a module gives the
  app, and what the app gives a panel, each field documented there. The panel remounts per
  project, folder and zoom; what must survive lives in `useSessionState`.
- Requests: a target is a change to what a level shows, never what it shows. Each field is state,
  written once into its one owner (the selection with its marked lines, the find bar, the open
  list), or an effect done once (open on a hunk or lines, bring a note into view, focus a field);
  then the owner calls `targetTaken` and `AppShell` forgets it, so a remount (minimize and
  restore, zoom, another folder and back) never applies it again. A request is addressed by level
  (`app/asked.ts`): at level 0 to the notes of one book, at level 1 to the panel of one project
  and folder; it waits while that mounts (a lazy chunk, a project being entered, a row resting);
  a zoom without target drops it. Kept as state, every mount would apply it again, over the
  user's choice.
- State: no client store; projects, snapshots, summaries, diffs, tree folders, notes and settings
  are TanStack Query caches, a folder's keys starting with its id. Settings changed from the app
  go through `useChangeSettings`, each change from the settings as they are then. UI state: level
  and requests in `AppShell`, the row selected in `project-entry.ts`; by folder of a project, the
  selection, open folders and row (session). Theme: the backend
  sets the window's, the page follows `prefers-color-scheme`.

## Logs

`tracing` to the app's log dir (one file per session, the previous kept, a size cap; where on each
system: `../README.md`, Logs). Dev builds: every git call, batch and command duration, also on
stderr. The level applies to the app, the core and the helper's lines (target `helper`). Release
compiles out below `info` (+144 KiB) and writes only what is rare, nothing while the app is idle:
startup (version, OS, architecture, the WebView's version), each page load (a second for one
webview: it crashed and reloaded), a folder opened, by its path, and its change of kind, the
window's visibility, updates, a capture refused, a helper installed, started and stopped, failures,
panics with their backtrace (function names only in a release, which strips line tables), frontend
errors (50 per session). Crash dumps are the system's (macOS's crash reports, Windows Error
Reporting), not the app's.
Hot-path events are `debug`. A command's failure is logged once until that command succeeds
(`blocking.rs`): a read failing on every refresh writes one line, not one a second.
