# Backend

The Rust side in `src-tauri/`: the workspace and its crates, the modules and their layers, the
files the app writes. The data flow and the frontend: `architecture.md`; git and the watcher:
`git-and-watching.md`.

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
    machine holding the folder; `reads.rs`: each read by a folder's id, which decides its `Start` once
    (`features/wsl.md`).
  - `project_folder/infrastructure/`: `git_cli.rs` (the disk read in `worktree_files.rs`),
    `folder_walk.rs` (`ignore`), `watcher.rs` (notify; its throttled reports in `watch_reports.rs`),
    `wslpath.rs` (a Windows path as a distro names it), `helper/` (the helper's client and protocol,
    `features/wsl-helper.md`); `interfaces/helper_server/`: what the helper serves.
  - `projects/`: `domain/` (the list, places, avatars, contracts); `application/`: `machines.rs`
    (the `Machine` port, one adapter per kind of `Location`, and the policy over them: which reads
    a folder, what each watches and keeps, the window's visibility, `NameCase`) and `Projects`
    (ids outside the list refused, stored in order after each change through `ProjectsStorage`; a
    change that cannot be stored fails and changes nothing; the folder on screen and its watch, a
    folder opened); `projects/infrastructure/machines/` (`local.rs`, `wsl.rs`, `linux_helper.rs`;
    `wsl_exe.rs`: the distros through `wsl.exe`).
  - `notes/`: `domain/` (`NotesStore` over `NotesStorage`; a note's status and what it decides,
    `status.rs`, its title and description, `text.rs`; what agents ask and are told, `agents.rs`,
    done in `store/agents/`; Markdown export, images, `capture/`); `application/` (`Notes`: the
    list's books, a note's copy, the export through `ExportFiles`; `project_removal.rs`: a project
    removed or merged with its notes, the notes first; `note_references.rs`: the folders holding a
    file a note names).
  - `search/`: `domain/` (the palette's ranking across projects, files, lists and notes),
    `application/` (the palette's search).
  - `settings/domain/`: preferences, shortcuts, MCP registration rules; what the page takes from them
    is written to its files by a test (`testing.md`).
  - `shared/`: `AppError` and `ErrorPayload` (`{ code, message }`), `coalesce.rs` (one run in
    flight, later callers share the next), `threads.rs` (8 at most), `mcp.rs` (the server name and
    stdio flag), `infrastructure/process.rs` (a child within an output size and a time, no console
    window).
- `src-tauri/` (`sidekyk`), the desktop app, the same modules over Tauri:
  - `bootstrap/`: the composition root, the only place that names both adapters and entry points:
    plugins, managed state, the command registry (`commands.rs`), the machines' adapters, `Projects` over `ProjectsStore`,
    this machine's reader (through the helper with `SIDEKYK_AGENT=local`), `FolderLookup` over the
    list; the notes' ports (`Ports`: notes storage, files given to a note, files an export
    writes); what the tray's items, the shortcuts' presses and the app's events call.
  - `<module>/interfaces/`: entry points only, each translating and delegating to the core, to
    `desktop/application` or a Tauri plugin (dialog, opener); a URI scheme beside its commands. No
    entry point imports another; a module's helpers are none
    (`project_folder/interfaces/reading.rs`: a folder by its id; `notes/interfaces/access.rs`: a
    book's notes, the `Ports`). `notes/interfaces/projects.rs` handles project removal and merging.
    `stdio.rs` and `local.rs` handle [MCP calls](features/agents-mcp.md) in separate processes,
    joined by `notes/infrastructure/ipc/`; `stdio/catalog.rs` holds
    [the tools' texts](features/agents-tools.md). `bootstrap` selects stdio before starting Tauri.
    `notes/application.rs` holds the request both transports carry and gives a client's calls their
    turn.
  - `<module>/infrastructure/`: `projects_store.rs` and `settings_store.rs` over one settings file;
    `notes_files.rs`, `host_files.rs` (files given to a note, an export).
  - `desktop/`: the window's session. `application/`: the first show, showing and hiding it,
    closing into the tray (`window.rs`), the compact window (`compact_window/`,
    `features/compact-window.md`), one capture at a time (`capture.rs`), the settings in effect
    (`settings.rs`), per-client registration locks (`mcp_clients.rs`), what a launch opened
    or why it failed (`launch.rs`) and the update. Internal dependencies are
    `window -> compact_window`, `capture -> compact_window, window`, `mcp_clients -> settings`
    and `settings -> window`.
    `infrastructure/`: `tray.rs`, `global_shortcuts/`, `capture/`,
    `mcp_clients/` ([user registrations](features/agents-mcp.md#connect-a-client) through client CLIs),
    `window/` (hiding and bringing back the window, a Dock reopen, the platform the page is told);
    it never imports `application` nor `interfaces`: what a tray item, a click or a press does
    comes as a callback from `bootstrap/`. `interfaces/`: the page's commands and what the system
    tells, a file a subject; the command line is `cli.rs`, a page's load and close `lifecycle.rs`.
  - `shared/`: `texts.rs` (the backend's texts, its own types), `interfaces/blocking.rs` (work off
    the async runtime, logged) and `raw.rs` (what crosses without being JSON: the URI schemes'
    images, a body of a line of JSON then raw bytes), `infrastructure/` (`files.rs`,
    `settings_file.rs`, `logging.rs`).
- Files the app writes (notes, settings and projects, an export) go through `files.rs`'s
  `write_whole`: beside the file, `sync_all`, renamed over, so a crash or a full disk leaves the
  previous file, never half of one. Reads are bounded (`read_within`, the notes' too).
- Settings and projects: one `settings.json` in app data (`settings`, `projects`;
  `settings_file.rs`), read at startup, written whole under one lock at each change. No version
  number: the structure alone says whether a value reads.
  - A setting never stored takes its default, and so does one that does not read (a typo), alone and
    told in the log (every one when `settings` is not an object): the next change of any setting
    writes over it (`settings_store.rs`). A field nobody knows is ignored, and gone with the next
    change.
  - Projects are read whole. One that does not read, as text that is not JSON, sets the file aside
    as `settings.unreadable.json` (one, replaced) and the app starts from the defaults, settings
    included: it shows at once, and nothing in the file is lost.
  - A file the disk does not give (a lock, a permission) or that cannot be set aside is never
    written over that session.
  - No store plugin: tauri-plugin-store 2.5.0 saves with a plain `fs::write` and starts empty on a
    file it cannot read, written over at the next save.
- `src-tauri/crates/agent/` (`sidekyk-agent`): the helper's binary, `version` and `serve`.
