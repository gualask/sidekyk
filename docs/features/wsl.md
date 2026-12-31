# WSL projects

A folder in a WSL distro, read by a helper of Sidekyk's inside the distro (`wsl-helper.md`): what the
user sees, how a folder finds its machine, what starts a distro. Not tried on Windows yet
(`../../ROADMAP.md`).

## Behaviour

- A folder under `\\wsl.localhost\<distro>\` or `\\wsl$\<distro>\` (folder picker, Locate…, command
  line) makes a WSL project, read in its distro, never through Windows' view of its files.
- `WSL: Ubuntu` after the name, on its row at level 0 as in the top bar, as VS Code's remote
  indicator: a Windows and a WSL clone of one repository are
  otherwise two `shop`s.
- A stopped distro starts only from its project's Start button, whatever way the
  project is opened (its row, `↵`, `[`/`]`, the palette). Its row: "Ubuntu is not running." Level 1:
  the Start panel ("Start Ubuntu", then "Starting Ubuntu…"; no key) until Files takes its place;
  its notes stay at level 0. Palette: no files; `⌘F` says the distro is not
  running. A distro already running opens at once, "Starting Ubuntu…" while its helper starts. One
  stopped while on screen starts again at the next read. `sidekyk <folder>` resolves the folder in
  its distro, starting it.
- Problems (Try again, Remove): WSL or the distro gone ("Ubuntu is not installed"), no git ("git is
  not installed in Ubuntu", with the package manager's command), the helper not starting
  ("Sidekyk could not start in Ubuntu", details in the log).

## How it is built

- Identity: `{ distro, root }`, `root` a Linux path, the distro's default user. `wsl_path` reads
  `\\wsl.localhost\`, `\\wsl$\` and `\\?\UNC\` once, where a path comes in: a folder chosen, the
  place of an export, refused inside a project's folder there as on Windows.
- Routing: `Machines` (`projects/application/machines.rs`, the core) sends a folder to the `Machine` adapter that
  holds its `Location` (`projects/infrastructure/machines/`): `LocalMachine` (`LocalFolders`) or
  `WslFolders` (an `AgentFolders` per distro, one helper each). Every reader made is
  told the window's visibility and the folders it keeps; one with nothing on screen is told to
  watch nothing, which starts no helper. A container is one more adapter
  (`../../.cflow/plans/remote-projects.md`).
- "Nothing starts a distro unasked": one gate, `Machines::of` and `host_path`, each call naming
  `Start::May` or `Start::Never`; `Never` asks the adapter's `readable_without_starting` first.
  Each read by a folder's id decides it once (`project_folder/application/reads.rs`). Never: the
  kind without `start`, the rows' summary and week of commits, images, both searches, the
  palette's files, the folders holding a file a note names. The kind's query asks with `start` only
  from the Start button (`useStartFolder`). A note's copy may start the distro (`host_path`, the
  paths of its images: `note-images.md`).
- Distro state: `wsl.exe --list --running --quiet` and `--list --quiet`, names only (the columns of
  `--list --verbose` are in Windows' language); `WSL_UTF8=1`, UTF-16LE read too. Checked before a
  summary when no helper runs: `distro_stopped`, `distro_missing`, kept 5 s for the distro's other
  rows. A helper that cannot start or a `wsl.exe` that does not answer is `helper_failed`, never
  `distro_missing` (which offers Remove).

## Decisions

- Read in the distro, not through `\\wsl.localhost`: `ReadDirectoryChangesW` is not supported there
  (Everything's author, Syncthing), Microsoft advises against working across the two file systems,
  and Windows git refuses a repository the Linux user owns until `safe.directory`. Not `wsl.exe git`
  per call: a start each time and no watcher.
- Identity typed, not the `\\wsl.localhost` path: two forms to parse, two distros with
  one path collide, and code treating it as a folder starts the distro (Zed drops such workspaces
  from its history).
- A distro starts only when asked (the maintainer): one rule for every way in, not by
  intent, else `[`/`]` would start every distro it passes; one click to work in a stopped one. Zed
  and VS Code start it on opening.

## Sources

- `wsl.exe` output UTF-16LE ([WSL#4607](https://github.com/microsoft/WSL/issues/4607)),
  `WSL_UTF8=1` since [0.64.0](https://github.com/microsoft/WSL/releases/tag/0.64.0).
- [WSL: working across file systems](https://learn.microsoft.com/en-us/windows/wsl/filesystems);
  watchers on `\\wsl$`: [Everything](https://www.voidtools.com/forum/viewtopic.php?p=83200),
  [Syncthing](https://forum.syncthing.net/t/filesystem-watcher-errors-incorect-function/17756).
