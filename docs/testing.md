# Testing

Commands: `AGENTS.md`, Commands. This file says what each covers.

## Checks and tests

- Frontend: `vitest` (models and parsers, some hooks), Biome, TypeScript, knip, `boundaries:check`
  (`architecture.md`), `i18n:check` (`features/languages.md`). Tests run in Node; a hook's test
  (`*.test.tsx`, `// @vitest-environment happy-dom` at the top) renders it with `renderHook`
  (`src/shared/testing/render-hook.tsx`, React's `act`); `vi.waitFor` waits for a query. Fakes
  give only the port methods the hook calls. Components with layout (virtualized lists, view
  transitions) are checked on the browser fixtures.
- Backend: `cargo test`, clippy, rustfmt. End-to-end tests run a real git on scratch repositories,
  the watched ones a real watcher too. Unit tests fake the machine through `FakeBackend`
  (`project_folder/domain/fake.rs`): a fake writes only the `FolderBackend` methods it uses, the
  others panic.
- Helper (`crates/agent/tests`): the `sidekyk-agent` binary started as the app starts it, its
  answers compared with direct reads; failures keep their code; changes, and one missed while
  hidden, come through.
- Test dependencies: `happy-dom` over `jsdom` (7 dependencies against 20, faster) and
  over Vitest's browser mode (Playwright's browsers on every machine and run); no
  `@testing-library/react`: its `renderHook` is a few lines on `act`, and it brings
  `@testing-library/dom` (2.5 MB, 8 dependencies).

## CI

On demand only (Actions, Run workflow), or a release's tag: the checks run on the Mac day to
day, every platform before a release. Actions pinned to a commit, the version in a comment.

- `ci.yml`: the frontend checks and rustfmt on Linux; clippy and `cargo test` on Linux, macOS and
  Windows, so `#[cfg]` code and each real watcher are built and tried. The Mac cannot type-check
  for Windows (`onig_sys` builds C).
- `build.yml`: an unsigned Windows x64 build, NSIS and MSI as artifacts (14 days; SmartScreen
  warns). `helper.yml` builds the static x64 helper for the installer (musl, `musl-gcc` for
  its C). An independent arm64 job builds the helper natively for the container fixture.
  Both this workflow and `release.yml` bundle the x64 helper in their Windows installers
  through `src-tauri/tauri.helper.conf.json`.
- `release.yml`: on a `v*` tag, `ci.yml` and every platform's build into a release
  (`features/updates.md`).

## Trying it on Windows and Linux

What the Mac cannot show (ROADMAP, Verify on the packaged app), tried by hand; the log comes back
for reading.

- On Windows, use the installer from `build.yml` to test the packaged app with WSL projects.
  On Linux x64, download the package for your distribution from the
  [latest release](https://github.com/gualask/sidekyk/releases/latest).
- From a clone, with Tauri's prerequisites (Tauri's docs, Prerequisites; WebKitGTK
  4.1 and the rest on Linux): `pnpm install`, then `pnpm tauri:dev`, or `pnpm tauri build
  --debug` for the installed app (installer under `src-tauri/target/debug/bundle/`). Both write
  the development log and have the WebView's devtools, unoptimized, so for behaviour, never
  timings; neither bundles the helper, so opening a WSL project fails with `helper_failed`.
- Logs: Settings, Show log; by hand `%LOCALAPPDATA%\io.github.gualask.sidekyk\logs\` on Windows,
  `~/.local/share/io.github.gualask.sidekyk/logs/` on Linux (Tauri's `app_log_dir`):
  `sidekyk.log` from a release, `sidekyk-dev.log` from a debug build, the previous session's
  beside it. `pnpm tauri:dev` is "Sidekyk Dev": the same under `io.github.gualask.sidekyk.dev`.
- What each build writes: `architecture.md`, Logs; a debug build also tells `watcher batch while
  hidden`.
- Visibility (the webview must report it, or the watcher runs git while nobody looks):
  minimize, close to the tray, move the window to another desktop, cover it whole with another
  window, then bring it back each time; each gesture writes `window visibility visible=false`,
  then `visible=true`.

## Browser fixtures

`pnpm dev`, `http://localhost:1420/?dev=app&scenario=…` (`src/app/DevModePage.tsx` on `src/infrastructure/fixtures/`, dev builds only): the app on
in-memory ports. UI changes are checked there, light and dark.

- Scenarios: `review` (changes, commits, notes, long files changed in many places; a WSL clone
  whose helper takes 1.5 s to start), `clean`, `no-repo`, `large`, `problems` (a missing
  repository; WSL projects stopped, gone or without git; `api`'s distro stopped shows its Start
  panel). `review` and `clean` have `Vault`, a folder without git (Markdown, an `.ignore`;
  `guide.md` holds every construct the preview shows, a Mermaid block among them, an image and an
  SVG beside it, `architecture.mmd` a diagram of its own); `review`'s `README.md` is changed, for
  its Preview. The Vault and the shop's Markdown are files (`src/infrastructure/fixtures/fixture-files/`); their
  previews are the backend parser's, written to `previews.json` by the Rust test
  `fixture_previews`, their diagrams the backend's renderer's in both themes, written to
  `diagrams.json` by `fixture_diagrams`. Each fails while its file is out of date
  (`SIDEKYK_UPDATE_FIXTURES=1 cargo test --manifest-path src-tauri/Cargo.toml -p sidekyk-core
  fixture_` writes both again; not a second parser or renderer in TypeScript). The folder
  picker answers in turn: in New project, a parent of 4 repositories, a repository no project
  follows, the scenario's repository (already a project), a folder without git; adding a folder,
  a repository no project follows, another project's folder (to merge), the parent of
  repositories (refused when one of the project's folders is inside it).
- `&platform=macos|windows|linux` is the system the backend would tell (macOS when absent).
- `&open=<name>` starts as `sidekyk <folder>`. In the console: `sidekykDev.openFolder('<name>')`
  (the project, else one made; `Missing` fails as a folder gone), `gitInit('<name>')` and `gitRemove('<name>')` (told as the
  watcher would), `stopDistro('<name>')` (`wsl --shutdown`; the next read starts it),
  `writeFile('<name>', '<path>', '<text>')` (an agent writing a file, told as the watcher would;
  without a text, its later version in `fixture-files/edits/`, whose preview is generated too),
  `quickNote()` (the quick note's global shortcut: opens it, or closes it when open).

## Timing tests

Ignored by default, run in release with `--ignored --nocapture`:

- `backend_timings` (`SIDEKYK_BENCH_REPO=<repo>`): snapshot, summary, tree and its walk without
  git, the palette's search over it, the largest Markdown file's preview (read, parsed, as JSON),
  recent commits, the diff of the largest changed file.
- `syntax_colors_while_written` (`SIDEKYK_BENCH_FILE=<file>`): colors while the file on screen is
  written every 250 ms.
- `agent_timings` (`-p sidekyk-agent`): the same reads directly and through the helper.
- `notes_timings`: 1,000 notes read and changed.

## Container fixture

A Linux container standing in for a WSL distro on the Mac (Colima), to try the helper
(`features/wsl.md`) without Windows.

- Same shape as WSL: files on the VM's own file system, edited by Linux processes; the app reaches
  them only through a process started in there (`docker exec -i` here, `wsl.exe --exec` on
  Windows) over its stdin and stdout. It covers everything above that process (helper, protocol,
  versions, lifecycle, inotify, Linux git, a uid-1000 account); not `wsl.exe` and its distro list,
  `\\wsl.localhost\` paths, the copy into the distro, a distro starting, `CREATE_NO_WINDOW`, WSL1,
  ARM64.
- Setup: `brew install colima docker docker-buildx docker-compose`; `~/.docker/config.json` needs
  `"cliPluginsExtraDirs": ["/opt/homebrew/lib/docker/cli-plugins"]`. Without Colima the current
  Docker context is used.
- VM: Colima profile `sidekyk`, 1 CPU, 512 MiB, disks 4 GiB data and 4 GiB system (thin, 1.2 and 1.3
  GB used), made by the first `up` or `test`; the user's Docker context is given back. `test` grows
  it to 2 CPUs and 3 GiB while building: two jobs, as four linkers at once ran out of memory even in
  4 GiB. A disk only grows (shrink: `colima delete --profile sidekyk --data`). On the Mac the VM
  takes its whole memory once its cache fills it (524 MB at 512 MiB); the script runs `fstrim`
  before each stop, or the disk file keeps what Docker freed.
- Image (`tests/container/`): Ubuntu 24.04 pinned by digest, git, inotify-tools and the Rust
  toolchain (the Mac's version, given by the script), 1.25 GB, the engine's arch (aarch64 on Apple
  Silicon: `aarch64-unknown-linux-musl`). Account `ubuntu` (uid 1000). Repository
  `/home/ubuntu/project` on a named volume (`seed.sh`: two commits, one change of each kind, an
  ignored `build/`), kept until `down`.
- The VM keeps one image and no build cache: built again only when a file of `tests/container/` or
  the Mac's Rust changes, the old image removed first (two of them and their cache fill the disk).
  Without Colima the engine's build cache is left alone: it is not the fixture's only.

```bash
scripts/container-fixture.sh up       # starts Colima if needed, builds, seeds
scripts/container-fixture.sh edit     # a burst of writes from inside, one under ignored build/
scripts/container-fixture.sh watch    # inotify events inside (Ctrl-C to stop)
scripts/container-fixture.sh shell    # bash in the repository
scripts/container-fixture.sh status   # engine, fixture, git status
scripts/container-fixture.sh test     # the core's and the helper's tests on Linux
scripts/container-fixture.sh helper [sidekyk-agent]  # the helper end to end
scripts/container-fixture.sh clean    # removes what test built (src-tauri/target/linux)
scripts/container-fixture.sh down     # removes fixture and repository (--colima: stops the VM)
```

- `test`: `cargo test -p sidekyk-core -p sidekyk-agent` on Linux git and inotify, the Linux half of
  `ci.yml` without CI. Sources mounted read-only, crates from the Mac's `~/.cargo/registry`, builds
  in `src-tauri/target/linux` (1.2 GB). First build 8 min; then, from a stopped VM, 1 min.
- `helper`: `crates/agent/tests/container.rs` with the real Linux helper (the one `test` built, or
  `build.yml`'s static `sidekyk-agent-linux-arm64`), installed in `~/.sidekyk-server/` through
  `docker exec -i`, then read, watched (an edit inside, a write under ignored `build/`), told the
  window hid and showed, a folder without git read and watched (its `.ignore`, `git init` as a
  change of kind), closed once idle.
- Never a bind mount: with Colima's virtiofs a write on the Mac to a bind-mounted folder gives no
  inotify event inside; a repository edited on the Mac is the local case anyway.
