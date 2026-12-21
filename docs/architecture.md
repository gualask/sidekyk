# Architecture

Tauri 2 app: React/Vite frontend in `src/`, Rust backend in `src-tauri/`, a modular monolith as in
Fyler. Each area in `features/`.

## Data flow

```text
agent edits files ─▶ watcher of the project on screen (notify, 250 ms quiet period,
                       at most one report per second while changes go on)
                       └─▶ reads dropped (inotify reports them: git's own reads would loop)
                       └─▶ hidden window: batch dropped, project only marked
                       └─▶ paths git ignores sorted out (check-ignore, cached per directory);
                           without git, those the walk's rules hide; they count only where
                           Files shows them (an ignored folder opened, an ignored entry
                           coming or going)
                       └─▶ `.git` come or gone at the root: watched again as the other kind
                       └─▶ "folder-changed" { version: 6, folderId, gitDir, paths,
                                                  kindChanged, ignored }
                             └─▶ frontend invalidates ['repository', folderId, …]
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
  object's size (`get_blob_size`, a side of an image's diff), under `['blob', …]`.
- Commands name a project by its id and serve only projects in the list; the core reads a folder
  by its root on the machine that holds it (`features/wsl.md`).

## Frontend

- `app/`: composition root: providers, shell (`app-shell/`: levels, dialogs, where a project or
  a row leads), top bar (`top-bar/`), the panel's frame with the keys and zoom gestures
  (`workspace-view/`), the panel and row summaries by a folder's kind (`project-views.ts`), the
  row selected and the project on screen (`project-entry.ts`), problems.
- `modules/`: `projects` (list, level 0's column, dialogs), `project-folder` (Files, the folder's
  kind; the viewer in `interfaces/viewer/`, the panel in `files/`, its row summary in
  `summary/`), `notes` (level 0's notes, the `⌘N` box), `search` (the palette;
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
  project and zoom; what must survive lives in `useSessionState`.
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
  are TanStack Query caches, a project's keys starting with its id. Settings changed from the app
  go through `useChangeSettings`, each change from the settings as they are then. UI state: level
  and requests in `AppShell`, the row selected in `project-entry.ts`; per project, the selection,
  open folders and row (session). Theme: the backend
  sets the window's, the page follows `prefers-color-scheme`.

## Backend

A Cargo workspace (`src-tauri/Cargo.toml`), crates versioned together; commands cover every crate
(`default-members`) except `cargo fmt`, which needs `--all`.

- Modules by capability, the same in both crates, a module spanning them: `project_folder` (a
  project's folder read: tree, files, git's review, watch, previews, its search), `projects` (the
  list, the machines), `notes`, `search` (the palette), `settings`; `shared` below them, `desktop`
  (the app's window session) above. Each uses only those below it: `shared < project_folder <
  projects < notes < search`, `settings` only `shared`, `desktop` above `notes`, `projects` and
  `settings`, the app's `bootstrap` above all (`src-tauri/tests/module_direction.rs`, product code
  only, in both crates and across them).
- Inside a module, the layers it needs, pointing inward: `domain` (rules, wire contracts, the ports
  to the disk and git: `FolderBackend`, `FolderWatcher`), `application` (what a client asks, over
  the domain), `infrastructure` (adapters: git, the watcher, the helper's client, the machines,
  the app's files and system code), `interfaces` (entry points: Tauri commands and URI schemes,
  the helper's server). Every system `#[cfg]` sits in an `infrastructure` layer; the ones left
  elsewhere decide no system (`main.rs`'s console, `lib.rs`'s mobile entry, `bootstrap/`'s
  desktop-only single instance and dev-only helper).
- `src-tauri/crates/core/` (`sidekyk-core`): no Tauri, which the compiler keeps out; the app runs
  all of it, the helper what reads a folder. Its items are `pub` for the app, so one the app stops
  using no longer warns.
  - `project_folder/domain/`: a folder, with or without git: the ports above, its kind and root
    (`resolve_folder`), the tree and recent files (`tree/`), a file's content, path checks and
    read limits (`reading.rs`), what the watcher's changes mean (`watch/`), its contracts; git's
    review (`repository/`: parsers, the snapshot, diffs, commits, versions), `syntax/`, `preview/`
    (Markdown to the preview's tree), `diagram/` (Mermaid to an SVG with merman), `search/` (a
    folder's files and contents ranked; `rank.rs`, which the palette uses too). No disk of its own.
  - `project_folder/application/`: `reader/`: one machine's folders as a client reads them, the
    `Folders` port, one method per read, and `LocalFolders` (coalesced reads, the cached tree,
    the last content search, `ColorCache`, the watched folder); `ports.rs`: `FolderLookup` (a
    folder by its id, which `projects` implements) and `Start`, whether a read may start the
    machine holding the folder; `reads.rs`: each read by a folder's id, deciding its `Start` once
    (a distro starts when its repository is opened: the rows, the searches and the images never
    start one, `features/wsl.md`).
  - `project_folder/infrastructure/`: `git_cli.rs` (the disk read in `worktree_files.rs`),
    `folder_walk.rs` (`ignore`), `watcher.rs` (notify; its throttled reports in
    `watch_reports.rs`), `helper/` (the helper's client and protocol); `interfaces/helper_server/`:
    what the helper serves.
  - `projects/`: `domain/` (the list, places, avatars, contracts); `application/`: `machines.rs`
    (the `Machine` port, one adapter per kind of `Location`, and the policy over them: which reads
    a folder, what each watches and keeps, the window's visibility, `NameCase`) and `Projects`
    (ids outside the list refused, stored in order after each change through `ProjectsStorage`; a
    change that cannot be stored fails and changes nothing; the folder on screen and its watch, a
    folder opened); `projects/infrastructure/machines/` (`local.rs`, `wsl.rs`, `linux_helper.rs`;
    `wsl_exe.rs`: the distros through `wsl.exe`).
  - `notes/`: `domain/` (`NotesStore` over `NotesStorage`, Markdown export, images, `capture/`);
    `application/` (`Notes`: the list's books, a note's copy, the export through `ExportFiles`;
    `project_removal.rs`: a project removed or merged with its notes, the notes first;
    `note_references.rs`: the folders holding a file a note names).
  - `search/`: `domain/` (the palette's ranking across projects, files, lists and notes),
    `application/` (the palette's search). `settings/domain/`.
  - `shared/`: `AppError` and `ErrorPayload` (`{ code, message }`; a new code needs its key in
    `app-error.ts` and both catalogs), `coalesce.rs` (one run in flight, later callers share the
    next), `threads.rs` (8 at most); `infrastructure/process.rs` (a child within an output size and
    a time, no console window).
- `src-tauri/` (`sidekyk`), the desktop app, the same modules over Tauri:
  - `bootstrap/`: the composition root, the only place that names both adapters and entry points:
    plugins, managed state, the commands; the machines' adapters, `Projects` over `ProjectsStore`,
    this machine's reader (through the helper with `SIDEKYK_AGENT=local`), `FolderLookup` over the
    list; the notes' ports (`Ports`: notes storage, files given to a note, files an export
    writes); what the tray's items, the shortcuts' presses and the app's events call.
  - `<module>/interfaces/`: entry points only, each translating and delegating to the core, to
    `desktop/application` or a Tauri plugin (dialog, opener); a URI scheme beside its commands. No
    entry point imports another; a module's helpers are none (`project_folder/interfaces/reading.rs`:
    a folder by its id; `notes/interfaces/access.rs`: a book's notes, the `Ports`).
    `notes/interfaces/projects.rs`: removing or merging a project, which reaches its notes.
  - `<module>/infrastructure/`: `projects_store.rs` and `settings_store.rs` over one settings file;
    `notes_files.rs`, `host_files.rs` (files given to a note, an export).
  - `desktop/`: the window's session. `application/`: the first show, showing and hiding it,
    closing into the tray (`window.rs`), the compact window's views and stages (`compact_window.rs`)
    and frames (`compact_frame.rs`), one capture at a time (`capture.rs`), the settings in effect
    (`settings.rs`), what a launch opened or why it failed (`launch.rs`), the update; inside it,
    `window -> compact_window -> compact_frame`, `capture -> compact_window, window`,
    `settings -> window`. `infrastructure/`: `tray.rs`, `global_shortcuts/`, `capture/`,
    `window/` (hiding and bringing back the window, a Dock reopen, the platform the page is told);
    it never imports `application` nor `interfaces`: what a tray item, a click or a press does
    comes as a callback from `bootstrap/`. `interfaces/`: the window's, the compact window's,
    capture's and the settings' commands, the tray, the shortcuts, the command line (`cli.rs`),
    page load and close (`lifecycle.rs`), the update, diagnostics, what a launch opened.
  - `shared/`: `texts.rs` (the backend's texts, its own types), `interfaces/blocking.rs` (work off
    the async runtime, logged) and `raw.rs` (what crosses without being JSON: the URI schemes'
    images, a body of a line of JSON then raw bytes), `infrastructure/` (`files.rs`,
    `settings_file.rs`, `stored_json.rs`, `logging.rs`).
- Files the app writes (notes, settings and projects, an export) go through `files.rs`'s
  `write_whole`: beside the file, `sync_all`, renamed over, so a crash or a full disk leaves the
  previous file, never half of one. Reads are bounded (`read_within`, the notes' too).
- Settings and projects: one `settings.json` in app data (`settings`, `projects`;
  `settings_file.rs`), read at startup for what reads (`stored_json.rs`): a value that does not (a
  typo, another version's) takes its default, the values beside it still read; a project that does
  not is left out. Each change writes the file whole under one lock, storing only what changed
  since it was read: a value or a project not read, or one this version does not know, stays as
  stored, so an older version run on the same data (a development build, a downgrade) loses
  nothing of a newer one's. A file whose text does not read is set aside as
  `settings.unreadable.json` (one, replaced) and the app starts from the defaults; one the disk
  does not give (a lock, a permission) or that cannot be set aside is never written over that
  session. No store plugin: tauri-plugin-store 2.5.0 saves with a plain `fs::write` and starts
  empty on a file it cannot read, written over at the next save.
- `src-tauri/crates/agent/` (`sidekyk-agent`): the helper's binary, `version` and `serve`.

### Git

- The `git` CLI, no libgit2: every answer is what the user's git prints. Found on the PATH, else in
  `/opt/homebrew/bin`, `/usr/local/bin`, `/usr/bin` or `C:\Program Files\Git\cmd`; on Windows
  without a console window (`CREATE_NO_WINDOW`). No git runs for a folder without git.
- `GIT_OPTIONAL_LOCKS=0`, `-c core.fsmonitor=false` (no fsmonitor command from a repository's
  config on every refresh), `-c diff.autoRefreshIndex=false` (`git diff` against the working tree
  rewrites the index on a stat-only change, the lock variable notwithstanding),
  `GIT_NO_LAZY_FETCH=1` on reads (a partial clone's read fails rather than fetch an object and
  write a pack; git 2.45 on, ignored before; the branch switch may fetch, its checkout needs the
  files), `GIT_TERMINAL_PROMPT=0`, `LC_ALL=C`.
- Not every command a repository's config names is off: a `filter.<driver>.clean` runs when a diff
  or numstat reads the working tree, so a folder whose `.git` came from someone else runs what it
  names, as git in a terminal does.
- Diffs: `--no-ext-diff --no-textconv`. `git diff` alone runs a `diff=<driver>` textconv
  (numstat, diff-tree and log do not): its diff would show what that program prints, not the file
  the viewer reads. VS Code and Zed diff the blobs as stored.
- A repository another user owns, which git refuses (CVE-2022-24765), fails every read with
  `repository_unsafe_owner`, told by git's words (up to 2.37 "is owned by someone else", since 2.38
  "detected dubious ownership"); its message says how to add it to `safe.directory`, which
  Sidekyk never does itself: that repository's config could run programs as the user.
- Paths after `--` are literal: `--literal-pathspecs` on diff, diff-tree and the
  snapshot's numstats, else `[id].tsx` also matched `i.tsx` and a file's diff held both. Not
  `GIT_LITERAL_PATHSPECS` for every command: `check-ignore` refuses it.
- Bounded (`limits.rs`): status 8 MiB, numstat 4 MiB, diff 2 MiB, ls-files 32 MiB, `check-ignore`
  its input; past the limit git is killed and the output `truncated` (cut records dropped, diffs cut
  at a line). stderr 64 KiB. 30 s → `git_timed_out`, its end waited for too: a git that closed its
  output and runs on is killed at the deadline. The one write, the branch switch
  (`git_write`), 10 min and 1 MiB: a checkout killed midway leaves `index.lock`.

### Watching

- macOS and Windows: one recursive watch of the root (and of the git dir when outside it).
- Linux (the app and the helper): inotify watches one folder at a time, and notify's
  recursive watch took every folder, `node_modules/` included, and gave up the project at the first
  failure (`max_user_watches`); fanotify needs `CAP_SYS_ADMIN`. So, as VS Code and
  Zed, `watch/folders.rs` watches each folder git does not ignore
  (`check-ignore` once per level), each before reading it, not inside a submodule nor through a
  link; in the git dir itself, `refs/`, `info/`. A folder a batch created is watched before the
  change is told; one created while hidden when the window shows. A `.gitignore` changed: every
  folder looked at again. At the system's limit the watches stay, one `warn`, no more asked
  (8,192 before Linux 5.11, then 1% of RAM within 8,192-1,048,576).
- Reports: while an agent writes, the debouncer gives ~8 batches a second (its next
  deadline is the oldest pending path's last event + 250 ms), each a `check-ignore` and a snapshot
  (~165 ms CPU). `REPORT_INTERVAL` (1 s, `watcher.rs`; a thread per watch, `watch_reports.rs`):
  the first batch after a quiet second at once, the next ones joined and told when the second ends;
  no timer while idle; before `check-ignore`, so in the helper too. `.local/snapshot-churn/` (M4,
  CPU with git): 200 writes in 3.7 s 5.8 → 1.4 s, one every 0.5 s for 20 s 8.4 → 4.4 s, one every
  1.5 s even; first change ~360 ms, the last ≤ 0.75 s after the agent stops. Not 1.5 s (the last
  1.7 s late), not the debouncer's timeout at 1 s (the first in 1.4 s), not 5 s (too stale to
  watch an agent).
- Ignored paths: the filter sorts them out (`Sorted`); `FileTree::ignored_changes` keeps those
  in an ignored folder Files read since the tree was, and an edit to an ignored file in a shown
  folder, told as `ignored`; an ignored entry coming or going where the tree shows drops the
  tree. While hidden, those already known ignored mark the project the same way, no git run. On
  Linux an opened ignored folder is watched, not what it holds.
- A folder without git: no git dir; `FolderChanges` sorts out what the walk's rules hide
  (`folder_rules`: `ignore`'s `IncrementalIgnore` from the walk's own builder, so both agree,
  global excludes included); on Linux `watch/folders.rs` keeps those folders out too. An ignore
  file changed: rules read again.
- Kind: a batch with `<root>/.git` that no longer matches the watch restarts it as the other kind
  on its own thread and tells `kind_changed`, also while hidden (rare, no git).
- A repository inside the root (a submodule, a clone, Claude Code's
  `.claude/worktrees/` unless ignored): `git status` shows its folder, never its files, yet
  `check-ignore` calls them visible. `watch/ignored.rs` drops paths under a folder holding a
  `.git` (the disk asked once per folder of a batch, +1 ms on 5,000 paths), as Linux by not
  watching them.
- Events the system dropped (`IN_Q_OVERFLOW`, `MustScanSubDirs`): notify's pathless
  event, which the debouncer drops, goes as `Changed::Unknown`: git dir and any path may have
  changed, folders rescanned on Linux, the project marked if hidden. Windows: notify 8.2.1 loses
  both forms (a 0-byte completion; `ERROR_NOTIFY_ENUM_DIR`, which also ends the watch), 9.0.0-rc.5
  rescans (notify-rs#964).

### Logs

`tracing` to the app's log dir (one file per session, the previous kept, a size cap). Dev builds:
every git call, batch and command duration, also on stderr. The level applies to the app, the core
and the helper's lines (target `helper`). Release compiles out below `info` (+144 KiB): startup
(version, OS, architecture, the WebView's version), each page load (a second for one webview: it
crashed and reloaded), project opened, the window's visibility, failures, panics with their
backtrace (function names only in a release, which strips line tables), frontend errors (50 per
session). Crash dumps are the system's (macOS's crash reports, Windows Error Reporting), not
the app's.
Hot-path events are `debug`. A command's failure is logged once until that command succeeds
(`blocking.rs`): a read failing on every refresh writes one line, not one a second.
