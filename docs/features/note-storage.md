# Note storage

How the notes are kept: books, their files in the app's data, the record of a note's statuses, the
store in memory, moves between books, export, a project's removal. What they show and how: `notes.md`,
`notes-board.md`, `sub-tasks.md`.

## How it is built

- Books: the notes of a project or of the Inbox. On the wire a string, the project's
  id or `inbox` (`INBOX_BOOK`, never a project id), made a `Book` (`Inbox | Project { id, name }`)
  in the interface. The store refuses on the Inbox what only a project's notes have (statuses, an
  order): programming errors, not user-facing codes. A note there is to do, whatever brings it: the
  book in memory decides it, not who asks (`NoteBook::begun`).
- Storage: `<app data>/notes/<name>-<6 hex>/` per project (named when first written) and
  `notes/inbox/`, never in a project's folder: `project.json` (the project's id), one `<id>.json` per
  note (`Note`: text, position, edited, statuses, images, sub-tasks), and its images' files. Ids are
  16 hex digits, the only names let through to files.
- A file has its form or has not (`contracts.rs`, `deny_unknown_fields`), and no version number: a
  field missing, unknown or of another kind in a note refuses the book (`notes_unreadable`, shown
  where its notes go), never written, not read again that session. So a version of Sidekyk that writes
  another form never loses what it does not know. A `project.json` may say more than the id; one that
  does not read leaves its folder to no project, untouched.
- Status and place are apart (`domain/status.rs`, `book/notes.rs`). A place is on top, at the bottom or
  right after a note, whatever its status: the middle of its neighbours' positions, the book
  renumbered only when no room is left.
- Every status a note took is kept, with when it began (`Statuses`, never empty: the last is its
  status now), from the one it was made with. What adds to it: a status given by anyone, a move to the
  Inbox. What does not: the one it has already, a new place, a move between projects. Undo takes the
  last off, unless another came since. It goes where the note goes and is deleted with it; a note made
  a sub-task ends it. Shown nowhere yet: it is kept because it cannot be had later.
- Every book read stays in memory (`NotesStore::books`, one lock) until quit or removal: a book is
  read the first time it is asked for (its row selected, its row's count; the palette at all
  projects reads them all), so files are read once per session. A change writes at once only the
  files it touched, whole (`write_whole`, `../backend-app.md`); a failed write drops that book,
  read again at the next call. Safe because only the app writes there (single instance, every
  change through the store); a sync must write through it too.
- What receives is written first, so a failure between two files leaves what moves in both, never in
  neither: of two books the one that takes (`NotesStore::exchange`), of two notes the one that gets the
  sub-task, and a sub-task made a note before its card. Reading keeps one (`NoteBook::mended`: the note
  over the sub-task, of two sub-tasks the first in order), and the next change writes it.
- Moving: a note (`move_note`) keeps its id, its record and its sub-tasks, and goes on top of the
  target. `unmove_note` undoes: back to its place as it is by then (`NoteBook::take_back`; with the
  record it had before, if it was in the Inbox), or as it was once gone from there. The book moved to
  is a key, as every command's. A project merged into another gives all its notes, below the other's
  own in their order (`merge_book`), then goes.
- An agent's change of several notes (`store/agents/changes/`) is checked whole on a copy, then
  written, a file once.
- Limits and failures: a text at most 1 MiB, and a note's file, with its sub-tasks and its record, at
  most what a read takes (`NOTE_FILE_LIMIT`): every file of a change is measured before the first is
  written, since a longer one would refuse its whole book at the next start (`note_too_long` for
  both). `too_many_subtasks`; `note_missing`; a change that changes nothing writes nothing. A new
  folder never takes one in use (two projects of one name).
- Over the list (`notes/application/`, `Notes`): a book is the Inbox or a project of the list, any
  other id refused. Export (`export_notes`): two calls, what the dialog needs (`export_target`: the
  name, a folder when there are images), then the export to the path chosen, written through the
  `ExportFiles` port (what it looks like: `domain/markdown.rs`); refused inside a project's folder
  (`export_in_project_folder`, `Machines::holds_host_path`: the machine whose path it is resolves
  it, `ProjectList::holds` and `holds_in_wsl` compare), checked for the Markdown file and `images/`,
  not only the path chosen: an `images/` there may link into one. It fails rather than leave less
  than asked: an image gone from the notes' folder, or a file already where a file's copy beside
  goes (`<name>.tmp`, never written over). Removing a project deletes its notes first; if they
  cannot go, the project stays (`RemoveProjectDialog`); a list that cannot be stored then fails the
  removal, the project left without notes.
- Measured (release, ~470-character notes): 1,000 notes read 25 ms, a change 5 ms (mostly
  `sync_all`); every book kept (1,000 / 9,000 / 30,000 notes): 0.65 / 6.2 / 18.6 MB,
  every book read (once a session: the palette's first search at all projects) 23 / 280 /
  1,030 ms, a project switch 0.01-0.05 ms (2.2-11.3 ms reading the book from disk). With five
  sub-tasks and ten statuses a note, 1,000 notes: 1.8 MB kept, read 3 ms longer, `get_notes`' answer
  1.7 MB, encoded and parsed in 4 ms, instead of 0.6 MB in 1.

## Decisions

- One file per note: a change writes one file, a sync conflict is one note.
- Removing a project never leaves its notes on disk.
- The record goes to the page whole, though it shows the last status alone: with ten a note it is
  0.4 MB and 1 ms of the above, not worth a second form of a note.
- Every book kept in memory once read (the maintainer: memory over disk reads): about
  0.6 MB per 1,000 notes; no eviction and no index until a measure asks.
