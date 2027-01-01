# Repository Guidelines

Sidekyk is a Tauri 2 desktop companion (React frontend in `src/`, Rust backend in `src-tauri/`) for reviewing what changed in a local git working tree while a coding agent edits it. It targets macOS, Linux and Windows.

## Golden Rule: Performance

Instant when shown, near-zero CPU, memory and battery in the background. This outranks every other preference.

- Do no work nobody will see: nothing on a timer while idle, nothing for git-ignored paths but what Files shows of them or the user asks for (an ignored entry listed, an ignored folder open, an ignored file shown, the folder's disk space summed when shown or clicked), compute and render only what is on screen.
- Measure hot paths before and after a change; do not merge a regression without a reason.
- Run independent git commands in parallel, bound every read, never block the main thread. Lazy-load what the first paint does not need, virtualize long lists.
- Prefer a battle-tested crate or library to our own code, but never add a dependency yourself: present the candidates with pros and cons and wait for the maintainer's decision.
- How other tools drive git and watch files: `.local/references/README.md` (local). Read for ideas, never copy code.

## Commands

- `pnpm tauri:dev`: the desktop app as "Sidekyk Dev" (`src-tauri/tauri.dev.conf.json`), with its own data and single instance beside an installed Sidekyk; its log is `sidekyk-dev.log` in its log directory (macOS: `~/Library/Logs/io.github.gualask.sidekyk.dev/`).
- `pnpm dev`: the frontend on fixtures, `http://localhost:1420/?dev=app&scenario=review|clean|no-repo|large|problems` (`src/infrastructure/fixtures/`). Check UI changes there, in light and dark.
- UI work with the maintainer: start `pnpm dev` in the background once and keep it running until the maintainer asks to stop it; Vite reloads every change, so never restart it between edits. Open the fixture page in the Playwright browser with the dark theme emulated (`prefers-color-scheme: dark`) and leave it there, so the maintainer watches each change live in that window. Say when you change the emulation or the page, since it is the maintainer's view too.
- Checks: `pnpm lint && pnpm typecheck && pnpm test && pnpm knip && pnpm boundaries:check && pnpm i18n:check`; `cargo test`, `cargo fmt --all -- --check`, `cargo clippy --all-targets -- -D warnings`, all with `--manifest-path src-tauri/Cargo.toml`.
- Container fixture (a WSL stand-in on Colima, `docs/container-fixture.md`): `scripts/container-fixture.sh up|edit|watch|shell|status|test|helper|clean|down`.
- Backend timings: `SIDEKYK_BENCH_REPO=<repo> cargo test --release --manifest-path src-tauri/Cargo.toml backend_timings -- --ignored --nocapture`; through the helper against the direct path: same with `-p sidekyk-agent agent_timings`.
- Local projects through the helper (dev builds): `cargo build --manifest-path src-tauri/Cargo.toml -p sidekyk-agent`, then `SIDEKYK_AGENT=local pnpm tauri:dev`.
- Before handing off, run every check that covers the change: zero errors, zero warnings.

## Platforms

- Use a web API or CSS feature only if WKWebView, WebKitGTK and WebView2 all support it.
- Shortcuts: `⌘` on macOS, `Ctrl` elsewhere.
- Never assume `/` as separator or a Unix layout; paths exchanged with git and the frontend use `/`.
- Platform-specific code and child processes live in a module's `infrastructure/` layer (the core's or the app's), behind `#[cfg]` and a port or a callback; never a system `#[cfg]` in a `domain/`, `application/` or `interfaces/` layer. The platform is decided once, in the backend, and told to the page before its scripts (`desktop/infrastructure/window`, `PLATFORM`). Type-check `#[cfg(windows)]` code for `x86_64-pc-windows-msvc`; the Mac cannot (`onig_sys` builds C), so it is `ci.yml`'s job, run on demand (`docs/testing.md`, CI).

## Code

- Biome and rustfmt own formatting. Conditional JSX uses `cond ? (…) : null`, not `&&`. No `biome-ignore` or other suppressions: fix the root cause, or ask.
- Layers (`pnpm boundaries:check`): `@tauri-apps/*` only in `src/infrastructure/tauri/`; modules reach the backend through ports from React context; `modules` never import `app`, `infrastructure` or another module; outside a module only its `index.ts` is imported; inside one, `domain` <- `application` <- `interfaces`; `shared` imports only `shared`. In Rust (`docs/backend.md`): the same modules in both crates, a module spanning them, each using only those below it (`src-tauri/tests/module_direction.rs`), each with the layers it needs: `domain`, `application`, `infrastructure`, `interfaces`. `src-tauri/crates/core` has no Tauri; the domain reaches git and the disk only through its ports (`FolderBackend`, `FolderWatcher`). In the app crate, `<module>/interfaces/` holds entry points only (no state, importing no other entry point; shared code in helpers that are none), `desktop/` the window's session, `bootstrap/` alone names adapters and entry points both. "repository" names only what needs git; what any project folder has takes the module's name.
- Colors only from the `--ui-*` tokens (`*-ui-*` in Tailwind).
- UI text only from the catalogs (`src/shared/i18n/messages/`), English and Italian together;
  keys written whole, never built; no number another layer owns, such as a limit, written in a
  text (`docs/features/languages.md`). Rust text for the user: `src-tauri/src/shared/texts.rs`.
- A contract change (`contracts.rs`, `project-folder.types.ts`) also updates the Tauri adapter, the fixtures and the serialization tests; its TS docs name a backend constant (`MAX_TREE_PATHS`), never its value, which would go stale unseen; a new error code needs its key in `app-error.ts` and its message in both catalogs.
- Hot-path logs are `debug`; `info` and above only for rare events and problems.
- Code comments in English.

## Docs

- In English, for people and coding agents: terse facts, decisions with their reason, measures, sources; no narrative, nothing the code already says.
- The current state, not a changelog: no dates, no "was X", no "tried then dropped"; a changed design rewrites its bullets in place and drops the decision it replaces. History is git's.
- One file per area, about 500-1,200 words (`docs/README.md` lists them): neither one file that explains a bit of everything nor a tree of small files. One fact in one file; the others point to it.
- Work left, open questions included, is a card on the project's board in Sidekyk (MCP `sidekyk`), in Italian as the others, where the maintainer follows it, naming its plan when it has one; never in a tracked file. A built item leaves its plan for `docs/features/` in the same commit.
- Plans, designs agreed but not built, and the specs made from them are local, not versioned: `.cflow/plans/`, `.cflow/specs/`. A plan wholly built is deleted.
- Facts about other tools cite their documentation. Tracked files never cite another app's source nor name an app studied for ideas: those notes live in `.local/references/` (local, one file per app), a decision they led to stated on its own. A familiar editor's behavior may be named ("as VS Code's explorer").

## Invariants

- Read-only but one write: the branch switch the user asks for (`git switch`, `FolderBackend::git_write`); never stage, commit, revert, stash, fetch or write files in a repository.
- Git runs with `GIT_OPTIONAL_LOCKS=0`, `-c core.fsmonitor=false` and `-c diff.autoRefreshIndex=false`; its reads with `GIT_NO_LAZY_FETCH=1`.
- Paths from the frontend pass `checked_path` before reaching git.
- Only relevant changes refresh the app: never `*.lock`; git-ignored paths only where Files shows them (an ignored folder open, an ignored entry coming or going), and never git's status.
- In a WSL distro the app writes only its helper, under `~/.sidekyk-server/`; the helper runs the same core, so these invariants hold there. `wsl.exe` is a child process, in `infrastructure/`; nothing that waits on it runs on the main thread.
