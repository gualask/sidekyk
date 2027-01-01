# Git and watching

How the backend runs git and watches a project's folder, in the app and in the helper alike. The
data flow they feed: `architecture.md`, Data flow; the crates and layers: `backend.md`.

## Git

- The `git` CLI, no libgit2: every answer is what the user's git prints. Found on the PATH, else in
  `/opt/homebrew/bin`, `/usr/local/bin`, `/usr/bin` or `C:\Program Files\Git\cmd`; on Windows
  without a console window (`CREATE_NO_WINDOW`). No git runs for a folder without git.
- `GIT_OPTIONAL_LOCKS=0`, `-c core.fsmonitor=false` (no fsmonitor command from a repository's
  config on every refresh), `-c diff.autoRefreshIndex=false` (`git diff` against the working tree
  rewrites the index on a stat-only change, the lock variable notwithstanding),
  `GIT_NO_LAZY_FETCH=1` on reads (a partial clone's read fails rather than fetch an object and
  write a pack; git 2.45 on, ignored before; the branch switch may fetch, its checkout needs the
  files), `GIT_TERMINAL_PROMPT=0`, `LC_ALL=C`.
- Not every command a repository's config names is off: a `filter.<driver>.clean` runs when a diff
  or numstat reads the working tree, so a folder whose `.git` came from someone else runs what it
  names, as git in a terminal does.
- Diffs: `--no-ext-diff --no-textconv`. `git diff` alone runs a `diff=<driver>` textconv
  (numstat, diff-tree and log do not): its diff would show what that program prints, not the file
  the viewer reads. VS Code and Zed diff the blobs as stored.
- A repository another user owns, which git refuses (CVE-2022-24765), fails every read with
  `repository_unsafe_owner`, told by git's words (up to 2.37 "is owned by someone else", since 2.38
  "detected dubious ownership"); its message says how to add it to `safe.directory`, which
  Sidekyk never does itself: that repository's config could run programs as the user.
- Paths after `--` are literal: `--literal-pathspecs` on diff, diff-tree and the
  snapshot's numstats, else `[id].tsx` also matched `i.tsx` and a file's diff held both. Not
  `GIT_LITERAL_PATHSPECS` for every command: `check-ignore` refuses it.
- Bounded (`limits.rs`): status 8 MiB, numstat 4 MiB, diff 2 MiB, ls-files 32 MiB, `check-ignore`
  its input; past the limit git is killed and the output `truncated` (cut records dropped, diffs cut
  at a line). stderr 64 KiB. 30 s → `git_timed_out`, its end waited for too: a git that closed its
  output and runs on is killed at the deadline. The one write, the branch switch
  (`git_write`), 10 min and 1 MiB: a checkout killed midway leaves `index.lock`.

## Watching

- macOS and Windows: one recursive watch of the root (and of the git dir when outside it).
- Linux (the app and the helper): inotify watches one folder at a time, and notify's
  recursive watch takes every folder, `node_modules/` included, and gives up the project at the first
  failure (`max_user_watches`); fanotify needs `CAP_SYS_ADMIN`. So, as VS Code and
  Zed, `watch/folders.rs` watches each folder git does not ignore
  (`check-ignore` once per level), each before reading it, not inside a submodule nor through a
  link; in the git dir itself, `refs/`, `reftable/`, `info/` with all they hold. The folders a
  batch names are watched before the change is told, those named while hidden when the window
  shows, the git dir's again at its every change (a branch `feat/x` makes a folder). A
  `.gitignore` changed: every folder looked at again. At the system's limit the watches stay, one
  `warn`, no more asked (8,192 before Linux 5.11, then 1% of RAM within 8,192-1,048,576).
- No list of the folders watched is kept: the system drops a watch as its folder goes, and a list
  would take the one put in its place (a branch switch, a clone again) for watched. One asked for
  again costs a call (`.local/watched-folders/`, container on an M4): 0.2 ms at a git dir's change,
  15 ms with 305 folders of refs; 360 ms for all of 5,042 folders, as the start.
- A watch that cannot start (the folder missing, no git there), or whose folder went, is tried
  again as the window shows and as the folder's kind reads, which the problem's Retry asks for
  (`watch_again`): no timer waits for the folder.
- Reports: while an agent writes, the debouncer gives ~8 batches a second (its next deadline is the
  last event of one pending path, whichever it meets first, + 250 ms), each a `check-ignore` and a
  snapshot (~165 ms CPU). `REPORT_INTERVAL` (1 s, `watcher.rs`; a thread per watch,
  `watch_reports.rs`): the first batch after a quiet second at once, the next ones joined and told
  when the second ends; no timer while idle; before `check-ignore`, so in the helper too.
  `.local/snapshot-churn/` (M4, CPU with git): 200 writes in 3.7 s 5.8 → 1.4 s, one every 0.5 s for
  20 s 8.4 → 4.4 s, one every 1.5 s even; first change ~360 ms, the last ≤ 0.75 s after the agent
  stops. Not 1.5 s (the last 1.7 s late), not the debouncer's timeout at 1 s (the first in 1.4 s),
  not 5 s (too stale to watch an agent).
- Ignored paths: the filter sorts them out (`Sorted`); `FileTree::ignored_changes` keeps those
  in an ignored folder Files read since the tree was, and an edit to an ignored file in a shown
  folder, told as `ignored`; an ignored entry coming or going where the tree shows drops the
  tree. While hidden, those already known ignored mark the project the same way, no git run. On
  Linux an opened ignored folder is watched, not what it holds.
- A folder without git: no git dir; `FolderChanges` sorts out what the walk's rules hide
  (`folder_rules`: `ignore`'s `IncrementalIgnore` from the walk's own builder, so both agree,
  global excludes included); on Linux `watch/folders.rs` keeps those folders out too. An ignore
  file changed: rules read again.
- Kind: a batch with `<root>/.git` that no longer matches the watch restarts it as the other kind
  on its own thread and tells `kind_changed`, also while hidden (rare, no git).
- A repository inside the root (a submodule, a clone, Claude Code's
  `.claude/worktrees/` unless ignored): `git status` shows its folder, never its files, yet
  `check-ignore` calls them visible. `watch/ignored.rs` drops paths under a folder holding a
  `.git` (the disk asked once per folder of a batch, +1 ms on 5,000 paths), as Linux by not
  watching them.
- Events the system dropped (`IN_Q_OVERFLOW`, `MustScanSubDirs`, on Windows a full buffer): the
  debouncer's `Rescan` goes as `Changed::Unknown`: git dir and any path may have changed, folders
  rescanned on Linux, the project marked if hidden.
- Reads are no change: the debouncer's default event mask leaves them out, as git's own reads
  (`check-ignore`, `status`) would else report themselves on Linux.
