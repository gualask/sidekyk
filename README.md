# Sidekyk

A small desktop companion for reviewing what changed in a local git working tree, while a coding
agent works in your terminal. Keep it in the background; bring it up when you want to look at the
changes, then copy a hunk and paste it back to the agent.

Sidekyk only reads your repositories, but for a branch switch you ask for: it never stages,
commits or edits files. It is built to be fast and light: instant when you bring it up, close to
idle when it sits in the background.

## Features

- Several repositories as projects: see them all in a column (branch, changes, the week of
  commits), each one's notes beside it; zoom into a project's files and back, `[` and `]` to the
  one before or after.
- Files: the changes grouped as changes, new files and staged, or the project's tree, filtered to
  them or whole; diff or full file, syntax colored, refreshed when files or refs change on disk;
  recent commits; a scrollbar that maps the changes; `n`/`p` from change to change across files;
  any file viewed.
- Copy on click: a line, a hunk or a selection goes to the clipboard through your template
  (`path:lines`, then the text, by default), ready to paste to Codex, Claude Code or any other
  agent.
- One palette: `⌘K` by name (projects, files, notes), `⌘F` in the files' contents.
- Notes per project, as cards on one board (To do, In progress, Review, Done), a big one split into
  sub-tasks, and an Inbox for whatever comes to mind; a new todo from any view (`⌘N`); export to
  Markdown.
- Enable [local MCP](docs/features/agents-mcp.md) in Settings to let agents read notes and
  marked screenshots, add cards and move them across the board as they work, in all projects.
  Install Sidekyk for all your projects in Codex or Claude Code from the same settings,
  or copy the configuration for another client. MCP starts off. The Inbox stays private.
- A tray icon and a global shortcut to show or hide the window. Idle while waiting for work.

## Docs

What is left to build: [ROADMAP.md](ROADMAP.md). How Sidekyk works and why it is built that way:
[docs/](docs/README.md).

## Install

From the [latest release](https://github.com/gualask/sidekyk/releases/latest): the `.dmg` on
macOS (Apple silicon and Intel), the AppImage, `.deb` or `.rpm` on Linux, the `-setup.exe` or
`.msi` on Windows. Sidekyk updates itself: it checks when it starts and offers a new version in a
toast and in Settings, About.

- macOS, first launch: Sidekyk is signed, but not notarized by Apple, so macOS refuses to open it
  the first time ("Apple could not verify…"). Press Done, then System Settings, Privacy &
  Security, Open Anyway, and confirm with your password. Or, once in Applications:
  `xattr -dr com.apple.quarantine /Applications/Sidekyk.app`. Updates open with no prompt.
- Windows: the installer is not signed, so SmartScreen warns before it runs: More info, Run
  anyway.

## Requirements

- macOS, Linux or Windows. Sidekyk is built for all three with Tauri; it is developed and tested
  on macOS, and Linux and Windows are not tested yet
- `git` on the PATH, or in `/opt/homebrew/bin`, `/usr/local/bin` or `/usr/bin` (macOS and Linux),
  or in `C:\Program Files\Git\cmd` (Windows)
- On Linux, the WebKitGTK and other system libraries listed in Tauri's
  [prerequisites](https://v2.tauri.app/start/prerequisites/)
- Rust toolchain and pnpm (`packageManager` in `package.json`)

## Run

```sh
pnpm install
pnpm tauri:dev
```

The app opens the project of the folder given as its first argument, added when no project has it;
else it starts at all projects, the one it showed last selected.

`pnpm tauri:dev` runs "Sidekyk Dev" (`src-tauri/tauri.dev.conf.json`): identifier
`io.github.gualask.sidekyk.dev`, so its own projects, notes, settings and logs, and its own single
instance, beside an installed Sidekyk. Give it other global shortcuts in its own Settings, or
the two apps hold the same keys. To start from the installed app's data (macOS):

```sh
ditto ~/Library/Application\ Support/io.github.gualask.sidekyk \
  ~/Library/Application\ Support/io.github.gualask.sidekyk.dev
```

## Logs

Sidekyk writes a log to the app's log directory, and keeps the previous session's next to it:

| System | Log directory |
|---|---|
| macOS | `~/Library/Logs/io.github.gualask.sidekyk/` |
| Linux | `~/.local/share/io.github.gualask.sidekyk/logs/` (or under `$XDG_DATA_HOME`) |
| Windows | `%LOCALAPPDATA%\io.github.gualask.sidekyk\logs\` |

`pnpm tauri:dev` writes under `io.github.gualask.sidekyk.dev` instead.

- `sidekyk.log` (release builds): what is rare, as startup and failures, and nothing while the app is
  idle ([the whole list](docs/architecture.md#logs)). It holds the paths of the folders opened. Attach
  it when reporting a problem.
- `sidekyk-dev.log` (development builds, also on stderr): every git command with its duration,
  every watcher batch and whether it refreshed the app, every command's duration.

`SIDEKYK_LOG=error|warn|info|debug|trace` changes the level; release builds stop at `info`.

## Check

The checks to run, and the conventions they do not cover: [AGENTS.md](AGENTS.md). What each check covers:
[docs/testing.md](docs/testing.md). The layering: [docs/architecture.md](docs/architecture.md) and
[docs/backend.md](docs/backend.md).
