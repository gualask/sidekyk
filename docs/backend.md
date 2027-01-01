# Backend

The Rust side in `src-tauri/`: the workspace and its crates, the modules and their layers, the core.
The desktop app's crate and the files it writes: `backend-app.md`. The data flow and the frontend:
`architecture.md`; git and the watcher: `git-and-watching.md`.

A Cargo workspace (`src-tauri/Cargo.toml`), crates versioned together; commands cover every crate
(`default-members`) except `cargo fmt`, which needs `--all`:

- `src-tauri/crates/core/` (`sidekyk-core`): all that needs no Tauri.
- `src-tauri/` (`sidekyk`): the desktop app, the same modules over Tauri (`backend-app.md`).
- `src-tauri/crates/agent/` (`sidekyk-agent`): the helper's binary, `version` and `serve`.

## Modules and layers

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

## The core

No Tauri in it, which the compiler keeps out; the app runs all of it, the helper what reads a folder.
Its items are `pub` for the app, so one the app stops using no longer warns.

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
- `notes/`: `domain/` (`NotesStore` over `NotesStorage`; the changes to a book, `book/`: its notes,
  their sub-tasks, the text and images of both; a note's status and what it decides, `status.rs`,
  its title and description, `text.rs`; what agents ask and are told, `agents.rs`, done in
  `store/agents/`; Markdown, for a copy and the export, `markdown.rs`; images, `capture/`);
  `application/` (`Notes`: the projects' books and the Inbox's, a note's copy, the export through
  `ExportFiles`; `project_removal.rs`: a project removed or merged with its notes, the notes first;
  `note_references.rs`: the folders holding a file a note names).
- `search/`: `domain/` (the palette's ranking across projects, files and notes),
  `application/` (the palette's search).
- `settings/domain/`: preferences, shortcuts, MCP registration rules; what the page takes from them
  is written to its files by a test (`testing.md`).
- `shared/`: `AppError` and `ErrorPayload` (`{ code, message }`), `coalesce.rs` (one run in
  flight, later callers share the next), `threads.rs` (8 at most), `mcp.rs` (the server name and
  stdio flag), `infrastructure/process.rs` (a child within an output size and a time, no console
  window).
