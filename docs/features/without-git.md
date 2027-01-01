# Without git

A folder without git in Files (`files.md`): its tree (`files-tree.md`), walked and dimmed by its ignore
files, and Recent, its files by their last change.

## Behaviour

- The tree: no change colors. Dimmed: what `.gitignore` and `.ignore` files say (each for its
  folder and below, `.ignore` first) and git's global excludes. Dot files show. After a `git init`
  the tree is git's, so what only `.ignore` hid shows undimmed, and a tracked file an ignore rule
  matches is in git's tree undimmed but dimmed in the walk's.
- Recent, the second view, in the place of a repository's Git: its files by last change on disk,
  newest first; the view open kept by folder for the session. Headings as a file manager by
  date modified: Today, Yesterday, Previous 7 days, Previous 30 days, Earlier, each with its
  count. A row: name, its folder muted, the time (`14:32` today and yesterday, `Mon 18:05` in the
  week, then the date, with its year when not this one), the whole date in the tooltip. Keys and
  picking as the tree's. Files deleted are not listed.

## How it is built

- The tree: `FolderBackend::walk` (`project_folder/infrastructure/folder_walk.rs`, `ignore`'s
  parallel `WalkBuilder`, 8 threads at most), links listed, not followed; each folder entered is
  also read, and what it holds that the walk left out is ignored (`ignore`'s matcher is not meant
  for a walk), none past the limit. Past the tree's 200,000 files a walk may keep different files
  each time.
- `get_recent_files`: the tree's files (the cached list) timed by
  `FolderBackend::modified_times`: `lstat` in parallel (8 threads, one below 1,024 files), each
  folder on the way checked once against links (a link's own time, never followed), sorted newest
  first, path order within a time; at most 10,000 plus a count. Read only while Recent shows,
  again at any change on disk and when the window shows after one; grouped as of the read, no
  timer. Measured (release, warm cache): a 4,366-file Rust repository 4.2 ms (JSON included);
  200,000 files of `~/Library` 230-250 ms warm, 1.45 s cold, 1.5 MB of JSON; `file_stamp` per file
  on one thread 2.9 s.

## Decisions

- `ignore` 0.4 (ripgrep's walker and matcher), chosen by the maintainer over `walkdir` plus our
  own parser, `jwalk`, `gix`'s dirwalk. Found paths go to one list under a lock: as fast as
  per-thread lists merged at the end; a channel to a collector (ripgrep's `--files`) 10-25%
  slower; one thread 3-13x slower.
- Rules as Zed (every `.gitignore` it meets).
- Walked again on a file added or removed, as `ls-files` runs again: one path for both kinds,
  until a measure asks otherwise.
- Recent from the disk's times, not the watcher: only the project on screen is
  watched, and an agent works while the window is hidden or another project shows; the times hold
  whatever writes, across restarts, at no cost in the background. Costs: a file copied or unpacked
  with its old time (`cp -p`, `unzip`) shows as old, a deleted one leaves no trace. Not the tree
  sorted by date modified (VS Code's `explorer.sortOrder: "modified"`): a folder sorts by its own
  time, which changes only when an entry comes or goes, and touched files stay in closed folders.
  Computed whole at each read: a batch patching the times is left until the cost shows (in the
  worst case it is below the walk a folder without git already does again on a file added).
