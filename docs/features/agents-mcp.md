# Local agents over MCP

How a client on this machine reaches the projects' notes: connecting it, which project it works in,
the channel to the app. What it can do there: [the agents' tools](agents-tools.md).

## Connect a client

In **Settings → Local agents**, turn on **Enable MCP**. It starts off. One switch covers
every current and future project. Local clients can see project names, every
[card](notes-board.md) of their boards with its [sub-tasks](sub-tasks.md), done ones too, and
displayed [images](note-images.md). What they add or change is saved at once. The Inbox stays
private. Moving an Inbox card to a project makes it available to agents.

Choose **Install** beside [Codex](https://learn.chatgpt.com/docs/extend/mcp) or
[Claude Code](https://code.claude.com/docs/en/mcp#user-scope). Each client's CLI registers
`sidekyk` for the current OS user across projects. No project files change. **Installed**
means registered. Open a new client session if its tools have not appeared. Keep Sidekyk
running. A hidden app serves calls without taking focus. After Quit, start it again and
repeat the read.

The rows check on first view. Codex reports the entry via `mcp get sidekyk --json`.
Claude Code's `get` can start the configured command, so Sidekyk reads the user entry in
`~/.claude.json` or `$CLAUDE_CONFIG_DIR/.claude.json`. **Remove** requires the same executable,
`--mcp` and the registration's `SIDEKYK_MANAGED=1` environment marker. Manage manual or
conflicting entries in the client.

Before each change, Sidekyk reads the entry again and stops if the file appeared,
disappeared or changed size or modification time during that check. Avoid editing the
same entry while the CLI runs. The CLI writes by name and cannot check a file version.
Sidekyk verifies the result after a successful command. After an error, use the row's
refresh button to check the current registration.

Switching off leaves registrations in place. **Manage MCP installations** allows removal
while access stays off.

For other clients or a missing CLI, **Copy configuration** gives an `mcpServers` entry.
Use its `command` and `args` in the client's own format.

The switch applies to local clients running as the same OS user. A client can send
content to its model provider. Switching off blocks subsequent calls, including project
discovery. Clients keep what they received. Software with access to Sidekyk's files can
read them separately.

## Choose a project

For the project containing the directory where the client started `sidekyk --mcp`,
call `list_todos` without `projectId`. One call returns the project's name and ID with its
first cards.

To choose another project or resolve a missing or ambiguous match, call `list_projects`.
It returns names and opaque IDs, plus `currentProjectId` for the launch directory.
It reads the catalog without opening books or running Git. Folder paths stay out of
the catalog.

The five tools of the cards accept `projectId`. Pass it on each call for a particular
project, including projects without folders and WSL projects. Their notes live on the
host. Reading them leaves the distro stopped. One client can work across projects without
restarting. An unknown or removed ID fails, even inside another project's directory.

Without `projectId`, the deepest registered local [folder](project-folders.md) containing the
launch directory wins. Sidekyk resolves links and compares path components with the
machine's case rules. With no unique match, `currentProjectId` is null and the tools
need an explicit ID. The window selection plays no part. If names repeat, confirm the
intended project ID before writing.

## Consistency and transport

The desktop owns the [store](note-storage.md). Each call checks [the effective MCP setting](ui-conventions.md)
and, for a project operation, membership in the catalog. A switch change takes effect only after a successful save.
Disabling access, removing a project and merging projects wait for calls in progress.
Card writes check membership and every revision under the book lock, then return after saving.

A successful change reports the affected book ID. The page refreshes the board on screen and
the counts after local writes drain and discards superseded reads. While hidden, the desktop
collects each changed book once for the next show.

The [stdio server](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/stdio)
uses `rmcp` with per-request metadata and optional `server/discover` in `2026-07-28`, or
the `initialize` handshake in `2025-11-25`. Protocol discovery and `tools/list` work
offline. EOF ends the process. Each tool call opens one private, length-prefixed connection.
A client and an app of different builds that do not read each other say so, and what to do. Unix
checks the effective UID at both ends in an owner-only directory. Windows restricts a
local pipe to the user's SID and checks its owner before use. Development and release
have distinct endpoints.

Clients send several calls at once, above all those that only read. A bridge sends one at a time;
the desktop serves a few at once, and so many a second (`CAPACITY`, `RATE`), across clients. The
others wait their turn, none is refused: a refusal would have to be read by a client still writing,
and one lost reads as an app that is not running. A client that leaves before its turn costs nothing
to the others. A call with no answer in ten seconds says so; the deadline or a disconnect cancels
waiting work, a commit already in progress finishes. No polling, network listener or fallback store
is involved.

## Release measurements

macOS arm64, a release build:

- From the start of `sidekyk --mcp` to the tools' list, with either handshake: 4.6 ms, the median of
  60 runs, p95 7 ms. macOS adds seconds to the first launch of a new build.
- Over the local channel with 1,000 notes in the project (`agent_book_timings`, ignored, on temporary
  files): the first page 39 ms, the notes read from disk, then 0.1 ms a page. Twenty cards added
  107 ms, twenty given a status 120 ms: 5 to 6 ms of disk a file.
- Forty clients sending 200 calls at once: all answered in 5.4 s, at the channel's pace.
- With the window hidden, six seconds each (`proc_pid_rusage`): the desktop takes 34.6 MB with MCP
  off, 35.7 with one client or four, and under 0.5 ms of CPU. A bridge takes 2.3 to 2.8 MB, no CPU
  that shows and no periodic wakeups.

`src-tauri/tests/mcp_stdio.rs` runs the executable in CI.
