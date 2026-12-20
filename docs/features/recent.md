# Recent

The files of a folder without git by their last change.

## Behaviour

- A folder without git's other view in Files (`files.md`): its files by last change on disk,
  newest first, as VS Code's Source Control switches tree and list; kept per project for the
  session. Headings as a file manager by date modified: Today, Yesterday, Previous 7 days,
  Previous 30 days, Earlier, each with its count. A row: name, its folder muted, the time
  (`14:32` today and yesterday, `Mon 18:05` in the week, then the date, with its year when not
  this one), the whole date in the tooltip. Keys, picking and the tile as the tree's. Files
  deleted are not listed.

## How it is built

- `get_recent_files`: the tree's files (the cached list) timed by
  `FolderBackend::modified_times`: `lstat` in parallel (8 threads, one below 1,024 files), each
  folder on the way checked once against links (a link's own time, never followed), sorted newest
  first, path order within a time; at most 10,000 plus a count. Read only while Recent shows,
  again at any change on disk and when the window shows after one; grouped as of the read, no
  timer. Measured (release, warm cache): a 4,366-file Rust repository 4.2 ms (JSON included);
  200,000 files of `~/Library` 230-250 ms warm, 1.45 s cold, 1.5 MB of JSON; `file_stamp` per file
  on one thread 2.9 s.

## Decisions

- Recent from the disk's times, not the watcher: only the project on screen is
  watched, and an agent works while the window is hidden or another project shows; the times hold
  whatever writes, across restarts, at no cost in the background. Costs: a file copied or unpacked
  with its old time (`cp -p`, `unzip`) shows as old, a deleted one leaves no trace. Not the tree
  sorted by date modified (VS Code's `explorer.sortOrder: "modified"`): a folder sorts by its own
  time, which changes only when an entry comes or goes, and touched files stay in closed folders.
  Computed whole at each read: a batch patching the times is left until the cost shows (in the
  worst case it is below the walk a folder without git already does again on a file added).
