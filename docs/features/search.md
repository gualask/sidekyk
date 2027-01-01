# Search

The palette is the only search; the panel and the notes have no filter.

## Behaviour

- `⌘K` by name: at level 1 the project's files and notes, no other project; at level 0 the projects
  and the notes of every project and of the Inbox, no files. `⌘F` in the
  project's files' contents, its open file first; with a file open `⌘F` opens its find bar first
  (`viewer.md`). `⌘K`/`⌘F` switch mode inside the palette, keeping the text.
- Nothing typed: where to go, the projects, at either level. Typed: one list by score, no
  titles, the best 2 of each kind first so no kind hides another; equal scores:
  project, then file, then note. Every row starts with the icon of what it opens,
  a project with its avatar (`projects.md`). A project shows its folder under its name and its
  machine's tag (`wsl.md`), as Zed's recent projects.
- Files: every file of the project on screen (the tree plus deleted files), a change marked by a
  quiet word; `↵` through the shared selection (`files.md`).
- Notes by the words typed, anywhere in them (letters scattered over a sentence match almost any
  note). `↵` on a note goes to level 0, its book's row selected (the Inbox's or the project's), the
  note scrolled to and lit up, Done unfolded for a done one; no distro is started.
- A sub-task found is a row of its own, which says its card. `↵` brings the card into view with its
  rows open and that one lit up.
- `↵` on a project enters it at level 1; one without folder is selected at level 0.
- At level 0 a note's row says its project or "Inbox", a sub-task's "{card} in {project}"; at level 1 a
  note's says nothing. At most 50 notes and sub-tasks, the best of every book; equal scores open
  before done (a sub-task counts as done when it or its card is), a note before a sub-task, then the
  Inbox's, then the projects' in the rows' order.
- In contents: results streamed, the open file first; `↵` opens the file with the find bar at the
  line.

## How it is built

- `search` (`search/application/`, over the project list and the notes) runs at every key: with
  nothing typed the projects; once something is typed, the files and notes of the project
  named (its folder on screen's files, none while its distro is stopped), or the projects and
  every book's notes when none is. Files: the cached tree plus
  deleted files, marked from the last snapshot. Words match independently, case ignored; matched
  letters as UTF-16 offsets; at most 500 files, the best picked without sorting the rest; from
  20,000 paths on up to 8 threads (a real repository's 4,366 paths 0.37 ms; 200,000 synthetic 80 → 14 ms).
  Names score fuzzy (`nucleo` default), paths and notes in path mode; for one word a name ranks
  over a file over a note (`rank.rs` test). `palette-rows.ts` mixes kinds by score.
- Notes (`search/domain/notes.rs`): ranked where `NotesStore` keeps them, no copy. Each text by
  itself, a note's and every sub-task's, holding every word (substring atoms, case and accents
  ignored, 2 characters at least), shown by its first line when it holds them all, else by the part
  around the first word. At level 0, `with_every_book` and `search_every_book`: each book's best 50
  merged, each match naming its `book`.
- In the frontend: `paletteRows` names the books; a note chosen selects its book's row and asks its
  notes at level 0 for it, or for its sub-task (`notesTarget`, `app/app-shell/palette-content.ts`,
  `../architecture.md`, Frontend: requests).
- `rank_names`: plain names ranked as the palette's projects, for every field that says where a note
  goes (`notes.md`), the folder dialog and the branch picker. `useRanking` keeps
  the previous ranking while the next comes (the list does not jump), names compared by content.
- Until the rows answer what is typed (`pending`), `↵` does nothing in the palette and in every
  picker (`PickerInput`), so it never acts on rows about to change. A line found carries the text
  it was found for: a click opens its file on that text, even while the next is searched.
- `search_contents` (`project_folder/domain/search/contents.rs`, `grep-searcher`): the tree's files through
  `open_file` (no links, no git), up to 8 threads, binary skipped at the first NUL, UTF-16 by BOM,
  the first 2 MiB per file. Literal, smart case, 2 characters at least, 2,000 lines at most, long
  lines cut to 300 characters around the match (`content_line.rs`). Batches every 50 ms through a `Channel`; a newer
  search (or `stop_content_search`) stops the older. A complete search is kept so a longer text
  reads only the files it found; any watcher batch drops it. The frontend waits 150 ms after
  typing.
- Measured (release): notes, 1,000 of ~470 characters, 0.06-0.42 ms a key, 0.23-0.39 with five
  sub-tasks each; every book at level 0, worst case (almost every note matching), 1,000 / 9,000 /
  30,000 notes 1.5-2.7 / 6-13 / 17-38 ms, nothing found 0.1 / 1.1 / 4.8 ms; contents 43-50 ms on a
  4,366-file Rust repository, ~5 MB.

## Decisions

- One key for "find" rather than `⌘F` in a file plus `⌘⇧F` in the project; the find bar
  covers the file.
- In contents, in-process over a file list, not `git grep`: it serves folders without git too.
  `grep-searcher` + `grep-regex` over our own loop on `regex` + `memchr`: the same time
  on a 4,366-file Rust repository (36-41 ms, ~0.28 s CPU on 8 threads; the cost is reading files), 4.7-5.8 MB peak
  against 20-25 MB, other encodings.
- Fuzzy matching: `nucleo-matcher` 0.3 (fzf scoring, path mode; MPL-2.0 per file,
  unmodified, notice shipped), used by Zed, nushell, Rerun. Not `frizbee` (monthly breaking
  releases, no path mode) nor `fuzzy-matcher` (unmaintained). Ranking and a stable API decide, not
  speed.
- Notes at level 0 without an index or threads: the times above; revisited on a
  measured need.
