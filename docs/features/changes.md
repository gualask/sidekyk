# Changes

What changed in the working tree against HEAD: the Git view of Files (`files.md`), and its diffs
in the viewer (`viewer.md`).

## Behaviour

- Files grouped as changes, new files, staged, with line counts; `↑`/`↓` or `j`/`k` move. A file
  staged and changed again has a row in each group, each its own diff; the viewer's header names
  the area ("Not staged", "New file", "Staged") beside the counts. Read again when files or refs
  change on disk; the open diff only when the change touches its file.
- Viewer: "Changes | Full file" (default in settings). Changes: unified diff, notices for binary
  and cut. Full file: the diff with full context, cut into git's three-line hunks (20 ms on a
  13,291-line file).
- Copy with a click (line, hunk, selection) through the user's `{row}`/`{text}` template (default
  `{row}\n{text}`: `path:lines`, then the text as copied, no formatting that could break where it
  is pasted). A selection is copied on release, exactly: blank lines, rows scrolled off the screen
  and a line break at its end included; `{row}` leaves out a line whose start ends it, as selecting
  whole lines does. `⌘C` copies its text alone. Only when it lies wholly in the diff: one reaching
  the sidebar or the header would carry their text, under lines it does not span.
- `n`/`p`: next or previous change across the changed files in the order shown: the list's, the
  tree's rows top to bottom (closed folders and untouched files skipped), or a commit's; past the
  last, the next file opens on its first; a word at either end.
- Recent commits, the graph and the branch switch: `history.md`.
- Syntax colors on both sides: `syntax-colors.md`.
- In a replacement, a stronger background marks the changed stretch on each side, including
  adjacent ASCII letters, digits and underscores. Two edits on one line share one stretch.
  The viewer computes the stretch for mounted rows, and only for equal-sized replacement blocks with both lines
  at most 1,024 UTF-16 units. Find matches take precedence over the changed background.
- Formatting: when changed lines differ only in whitespace or line endings, a strip
  pinned above the diff says so: "Only formatting changed" or "6 of 8 changed lines differ only in
  formatting" (a commit's file too). On those lines spaces (`•`), tabs (`→`, Zed's glyphs) and the
  line end (`CRLF`, `LF`) are drawn. "Check all changes", working tree only, counts them over every
  staged and unstaged file ("24 of 110 lines are formatting only, in 2 of 8 files"); the answer
  holds until the next snapshot. Nothing is hidden: the diff stays what git commits.

## How it is built

- Snapshot, in parallel: `git status --porcelain=v2 -z --branch --untracked-files=all`,
  `git diff --numstat -z` unstaged, and the staged area: `--cached --name-status` names it, then, if
  not empty, `--cached --numstat` beside `HEAD --numstat -- <its paths, literal>` (the whole diff
  past 16 KiB of paths). The summary is against HEAD: unstaged counts but for staged paths. One in
  flight per project. Untracked files read to count lines (binary: NUL in the first 8,000 bytes, as
  git): 4 MiB per file, 32 MiB and 2,000 files per snapshot. At most 10,000 changed paths
  (`truncated`, `10k+`).
- Diff: `git diff [--cached] --no-color --no-ext-diff --no-textconv -U3 -- <path>` (both paths for a staged
  rename, `--no-index /dev/null <path>` for untracked); full file with `-U` at git's maximum. Parsed
  from the first `@@`, so `diff.noprefix` and the like do not matter; a file that became a link, or
  a link a file, comes in two sections, both read.
- A selection's copy: its ends as places in the rows (`selectedRows`), its text from the rows
  (`domain/diff/text-selection.ts`), since the page holds only those on screen and
  `Selection.toString()` skips a blank one. The rows at its ends stay in the page as the list
  scrolls (`shownAndSelected`), or the browser would forget where it started.
- `n`/`p`: `HunkReader` steps from the hunk gone to while on screen, else from the line read; past
  either end Files opens the next or previous file (`useFilesKeys`, `openAt`; the tree's order
  from `changesInRows`).
- Formatting: the parser pairs, in each block of removed then added lines of equal counts, the
  n-th with the n-th, and compares them skipping git's whitespace (`sameButWhitespace`, no
  copies); counts are lines added plus removed, as numstat's. 2 MiB diff (the viewer's limit),
  every line changed: parse 3.1 → 8.3 ms in JavaScriptCore; a usual diff,
  microseconds. Glyphs and labels are generated text (`::before`) over the characters: a copy and
  the columns are unchanged. "Check all changes": `git diff --numstat -z --ignore-all-space`,
  unstaged and `--cached` together (`get_changes_ignoring_whitespace`), against the snapshot's
  counts per file and area; git leaves out a file that is all formatting, so a missing one counts
  whole; a cut read answers "too many". Its query is outside the folder's keys: a change on
  disk never runs it again. The answer goes with the snapshot read it was asked on, by its time:
  a read with the same counts keeps the same files, not the same lines.

## Decisions

- Against HEAD, not the default branch or merge base, as VS Code and Zed.
- Summary counts without a numstat against HEAD of every path: a path not staged
  counts against HEAD as unstaged, so only staged paths are diffed against HEAD. A 4,366-file repository, M4,
  CPU per snapshot: 20 files edited 225 → 152 ms, 300 edited 422 → 254 ms, 10 of 20 staged and
  edited again 222 → 200 ms; 300 staged and edited again 543 → 558 ms, wall time even (168 →
  170 ms) since `--name-status` (14 ms) lets both staged diffs run at once (`.local/snapshot-cost/`).
  The summary alone (level 0) keeps status plus one numstat against HEAD, its cheapest.
- Formatting: one kind, spaces and line ends together. Told, never hidden: Zed and
  VS Code normalize line endings before diffing and VS Code's `diffEditor.ignoreTrimWhitespace` is
  on by default, right for an editor, wrong for a review before a commit. No mark in the list: a `-w` numstat per snapshot is +30% CPU, +47% with 300 files
  reformatted (`.local/format-cost/`). Paired in TS, not Rust as planned: the diff is parsed there
  already, the cost is of the order of Rust's 4.6 ms, and there is no second parser.
