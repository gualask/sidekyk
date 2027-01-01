# The desktop app's crate

`src-tauri/` (`sidekyk`): the core's modules over Tauri, the window's session, what puts them together,
and the files the app writes. The workspace, the modules and their layers, the core: `backend.md`.

## Its modules

- `bootstrap/`: the composition root, the only place that names both adapters and entry points:
  plugins, managed state, the command registry (`commands.rs`), the machines' adapters, `Projects`
  over `ProjectsStore`, this machine's reader (through the helper with `SIDEKYK_AGENT=local`),
  `FolderLookup` over the list; the notes' ports (`Ports`: notes storage, files given to a note, files
  an export writes); what the tray's items, the shortcuts' presses and the app's events call.
- `<module>/interfaces/`: entry points only, each translating and delegating to the core, to
  `desktop/application` or a Tauri plugin (dialog, opener); a URI scheme beside its commands. No
  entry point imports another; a module's helpers are none
  (`project_folder/interfaces/reading.rs`: a folder by its id; `notes/interfaces/access.rs`: a
  book's notes, the `Ports`). `notes/interfaces/projects.rs` handles project removal and merging.
  `stdio.rs` and `local.rs` handle [MCP calls](features/agents-mcp.md) in separate processes,
  joined by `notes/infrastructure/ipc/`; `stdio/catalog.rs` holds
  [the tools' texts](features/agents-texts.md). `bootstrap` selects stdio before starting Tauri.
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

## The files it writes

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
