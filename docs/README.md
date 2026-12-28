# Docs

For people and coding agents working on Sidekyk. Terse: facts, decisions with their reason,
numbers, sources; the current state, not a changelog (no dates, no history). One fact in one file;
the others point to it.

- `product.md`: what Sidekyk is for, guardrails, layout, what is not taken, out of scope.
- `architecture.md`: data flow, the frontend's map and layer rules, logs.
- `backend.md`: the Rust workspace, its crates, modules and layers, the files the app writes.
- `git-and-watching.md`: how git runs, the watcher on each system.
- `features/`: one file per area as built: behaviour, how it is built, decisions.
  - `workspace.md`: the two levels, the zoom, sidebars, the top bar.
  - `ui-conventions.md`: what every area shares: keys, focus ring, settings, pickers, toasts and
    problems, errors while rendering.
  - `projects.md`: identity, folders and their kind, new/edit/remove, moved folders.
  - `overview.md`: level 0, the projects' column: the Inbox's row, what each project's says, the
    selection, the week of commits, when they are read.
  - `project-folders.md`: several folders in a project, one on screen; merging projects; a folder
    above repositories.
  - `wsl.md`: WSL projects and the helper (protocol, lifecycle, shipping).
  - `changes.md`: snapshot, the changed files, diffs, copy, formatting.
  - `viewer.md`: any file's text: long lines and wrapping, the scrollbar's map, find, the lines
    selected.
  - `history.md`: recent commits as a graph, the branch switch.
  - `syntax-colors.md`
  - `files.md`: the Files panel: its views, the tree and its filter, the selection.
  - `without-git.md`: a folder without git: its tree walked and dimmed, Recent.
  - `disk-space.md`: the room the folder takes on disk, in the top bar.
  - `previews.md`: Markdown, SVG and images as they read; links, images loaded from the app.
  - `diagrams.md`: Mermaid diagrams in the preview: colors, font, zoom, merman.
  - `search.md`: palette, by name, notes, in contents.
  - `notes.md`: cards, lists as chips, the Inbox, the notes at level 0, the Move dialog.
  - [agents-mcp.md](features/agents-mcp.md) covers the global switch, project selection and local clients.
  - `note-storage.md`: books, their files, the store in memory, moves, export, removal.
  - `note-images.md`: images in notes: in, thumbnails, copy, export, files.
  - `note-references.md`: files and addresses in a note's text, `@` suggesting files.
  - `capture.md`: an area of the screen captured: overlay, entries, per system.
  - `capture-window.md`: the step after it: the crops of a note, marks, text, where it goes.
  - `quick-note.md`: a note for the Inbox from any app, the window shrunk to a field; the same
    note over a project (`⌘N` at level 1).
  - `background.md`: tray, global shortcuts, hidden window, the app icon.
  - `languages.md`: English and Italian, catalogs, `i18n:check`.
  - `updates.md`: the app's own updates, the release workflow, signatures, macOS's first launch.
- `testing.md`: what the checks, fixtures and timing tests cover; the container fixture.
- Plans, designs agreed but not built, are local and not versioned: `../.cflow/plans/`; specs
  made from them in `../.cflow/specs/`.

## Where things go

- To do: one line in `ROADMAP.md`, with a link to its plan when it has one.
- Built: the item leaves `ROADMAP.md`; what it does and why goes into `features/`, in the same
  commit, and leaves the plan. A plan wholly built is deleted.
- A decision states its reason; facts about other tools cite their source.
- Paths in `docs/` are relative to the file; `AGENTS.md` and `ROADMAP.md` are at the root.
