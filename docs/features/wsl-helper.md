# The WSL helper

The process that reads a folder inside a WSL distro, over the same core as the app: what runs there,
how it gets there, how the two talk, when it starts and ends. WSL projects: `wsl.md`. Containers
will reuse it (`../../.cflow/plans/remote-projects.md`); tried on the Mac in one:
`../container-fixture.md`.

## How it is built

- `sidekyk-agent` (`crates/agent`, over `crates/core`): `project_folder` runs there
  (git, files, the watcher and its filter, the palette's ranking of files), so only
  answers cross the pipe, never files, the tree or a burst under `node_modules`. Notes stay in the
  app. Cost: syntect's 7-16 MB in both processes when local and WSL projects are both colored.
- Shipped in the Windows installer (`bundle.resources`, the static x64 build of `helper.yml`).
  Installed on first use as `~/.sidekyk-server/sidekyk-agent-<hash of its content>`: copied from
  `/mnt/…` (`wslpath -u`, `cp`), else sent through stdin; a temporary name, `chmod 755`, `mv`.
  `version` is run at each start, to know that it runs; the helper removes the other builds.
- Started as `wsl.exe --distribution <d> --cd ~ --exec env .sidekyk-server/<name> serve`, no shell;
  `env` finds the path from the home (`projects/infrastructure/machines/wsl_exe.rs`, `linux_helper.rs`
  over a `LinuxMachine`, which the container fixture also implements).
- Protocol (`project_folder/infrastructure/helper/protocol.rs`): frames of a u32 LE length and a JSON
  envelope `{ id, … }`, several in flight. One request per method of the `Folders` port, `linuxPath`
  (a Windows path as the distro names it, `wslpath -u` run by the helper) and `ping`. A reply's value
  is raw JSON, read once as the caller's type; an image's bytes follow a `Bytes` message as a raw
  frame, not base64; a search in contents streams its files, then its reply; changes come unasked;
  cancel is a message; over 64 MiB is a broken stream; failures keep their code.
- In the helper each request has a thread of its own, except what depends on order: stop, visibility,
  forgetting projects, and the turn of a content search or a watch, taken as the request comes
  (`next_content_search`, `next_watch`): a newer search stops an older one, an older watch never
  replaces a newer one, whichever thread runs first. Visibility is not waited for: a change missed
  while hidden comes up as a change. A change names the root it was watched by; one of a
  folder not watched any more is dropped. The helper's stderr goes to the app's log.
- The app's side (`helper/client/`): `asking.rs` sends a request and waits for its reply, `kept.rs`
  holds what outlives a helper (the folder watched, the visibility, when the next may start),
  `connection.rs` is one helper, `output.rs` reads what it says, `idle.rs` closes it.
- One helper per distro, a child of the app, started by the first request that waits for a reply; no
  daemon, no timer. Alive while a project of its distro is on screen (hidden window included), else
  its stdin closes 10 min after its last request.
- One that dies fails the requests waiting; the next starts a new one, told the folder watched and the
  visibility. One that ran 10 s or more makes the app read the project on screen again; one that dies
  sooner is not started again for 10 s. No acks, replay, heartbeat or reconnection: over a local pipe
  a dead helper is end of file.
- Requests are queued and one thread per helper writes them in order: no caller waits on the pipe
  (visibility is told on the main thread), however full a stuck helper left it. A stuck one (a
  distro frozen) is not end of file: a request 30 s without a word asks it a `ping`, answered as it
  is read; none in 30 s more kills it, failing the requests waiting and ending a write blocked on
  its pipe. Only while a request waits, and a slow request is never cut: a search in contents or a
  switch running hooks has no bound of its own.
- Measured (release): through the helper on the Mac (`agent_timings`), a round trip 20-35 µs, a
  snapshot unchanged (a 4,366-file Rust repository 36.2 ms), the palette's files 173 → 254 µs, a 2
  MiB diff 32.2 → 36.9 ms. In the container fixture (aarch64, 1 CPU): installed and first answer 292
  ms, a snapshot 4.4 ms, started again 119 ms.

## Decisions

- A helper in the distro, as Zed's remote server and VS Code Server; why not through Windows:
  `wsl.md`.
- Split by module, not by `FolderBackend` call: content search and syntax read
  whole files, which would cross the pipe.
- Shipped, not downloaded: one small static binary, offline and behind proxies; Zed and VS Code
  download theirs to serve any OS over SSH. App and helper from one commit: no version matrix.
- JSON over protobuf (a second schema) or a binary serde format (a dependency): a real
  2 MiB diff +3.0% bytes, encode 2.5 ms, decode 2.4 ms; under the 20 ms threshold. To measure again
  through `wsl.exe`.
- 10 min idle (the maintainer): a pause or level 0 never waits for a new helper; Zed
  10 min after a disconnect, VS Code 5 min, opt-in.

## Sources

- VS Code's WSL stdio relay seen in a user's log (https://qna.habr.com/q/1399122).
- [Tauri: embedding additional files](https://v2.tauri.app/develop/resources/).
