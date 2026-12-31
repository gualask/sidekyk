# Disk space

The room the folder on screen takes on disk, among its facts in the top bar at level 1.

## Behaviour

- After the breadcrumb and a repository's facts (branch, files and lines changed), muted: a disk
  icon and the size, decimal units as file managers' (`1,4 GB`). A folder without git shows it
  alone after the breadcrumb. Level 0 and Start (a stopped distro) have none.
- Every file under the folder, whatever `.gitignore` says: `.git`, `node_modules`, `target`
  included, links not followed, entries that are neither files nor folders left out, entries
  that cannot be read counted apart. A walk stops at 10 s or 50,000 folders, its sum partial: a
  warning icon, the reason in the tooltip.
- The tooltip: the total, the folders read and how long, why a sum is partial, the entries not
  read, the rules, "Click to sum it again".
- Summed when the folder first shows in the session, again only on a click: a change on disk does
  not. While a walk runs a spinner turns, the last sum shown beside it; a failed walk shows `–`,
  its error in the tooltip. A folder leaving the screen stops its walk; that stopped sum is not
  kept, the folder shown again sums it again.
- A window under 1024 px leaves it out, so the breadcrumb keeps its room, and sums nothing.

## How it is built

- `get_folder_size` → `load_folder_size` (`project_folder/domain/size.rs`, the limits in
  `SIZE_LIMITS`) → `FolderBackend::disk_usage` (`project_folder/infrastructure/folder_size.rs`):
  `ignore`'s parallel `WalkBuilder` with its filters off, links not followed, the threads as the
  tree's walk; each file's `metadata().len()` (apparent size) into atomic sums. The limits and a
  stop asked are checked at each entry; past either the walk quits, its cut told.
- One walk at a time per machine (`reader/sizes.rs`, `SizeRuns`): a walk asked for stops the one
  going on, told `cancelled`; the folder the watch leaves (`watch_in_turn`) stops the walk of that
  folder only, so a switch of the watched folder never stops the walk of the folder coming. Over
  WSL the helper walks, as for any read.
- Frontend: `DiskSpace` (`project-folder/interfaces/`), in the top bar while Files is on screen
  and the window is 1024 px wide (`useMediaQuery`); `useFolderSize`, its key outside
  `['project-folder', folderId]` (`projectFolderKeys.size`), so the batches of a change never read
  it again; a sum told `cancelled` is stale at once.
- Measured (release, warm cache): Sidekyk's folder, 11.3 GB in 13,229 folders (its `target/`
  and `node_modules/` within), 225 ms.

## Decisions

- From the maintainer's own VS Code extension, with its rules; not taken: its terminal button,
  lines of code, the breakdown of the size by folder. Its other item, the lines selected, is the
  viewer's (`viewer.md`).
- In the top bar, a fact of the folder as its branch and changes are; no status bar, which would
  take a row for two numbers.
- The size reads git-ignored paths whole, where the tree reads only what it shows of them: the
  room on disk is what `node_modules` and `target` take. It runs once when the folder shows and on
  a click, never on a change, bounded by its limits, so it costs nothing in the background
  (`AGENTS.md`, Golden Rule).
- Apparent size, not blocks allocated: the same on every system and file system, as the extension
  counts it. Decimal units, as `fileSize` everywhere else in the app.
- Limits 10 s and 50,000 folders, as the extension's: enough for a large monorepo on a warm
  cache, bounded on a cold disk or a network share.
