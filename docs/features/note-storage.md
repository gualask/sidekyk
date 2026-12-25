# Note storage

How the notes are kept: books, their files in the app's data, the store in memory, moves between
books, export, a project's removal. What they show and how: `notes.md`.

## How it is built

- Books: the notes of a project or of the Inbox. On the wire a string, the project's
  id or `inbox` (`INBOX_BOOK`, never a project id), made a `Book` (`Inbox | Project { id, name }`)
  in the interface. The Inbox has one list, never shown; the store refuses on it what only
  projects have (lists, done, order): programming errors, not user-facing codes.
- Storage: `<app data>/notes/<name>-<6 hex>/` per project (named when first written) and
  `notes/inbox/`, never in repositories: `project.json` (the project's id), `lists.json` (order),
  `state.json` (open list, this machine only), one `<id>.json` per note (text, list, position,
  edited, done, images), and its images' files. A move takes the middle of its neighbours'
  positions, renumbering only when no room is left. Ids are 16 hex digits, the only names let
  through to files.
- Each file says its form's `version` (`STORED_VERSION`): a change older versions would not keep
  whole (a field added: they write the note again without it) raises it. A book with a note or
  `lists.json` that does not read, or of a newer version, is refused (`notes_unreadable`, shown
  where its notes go): never written, not read again that session. A `state.json` that does not
  read opens the first list; a `project.json` that does not read leaves its folder to no project,
  untouched.
- Every book read stays in memory (`NotesStore::books`, one lock) until quit or removal: a book is
  read the first time it is asked for (its row selected, its row's count; the palette at all
  projects reads them all), so files are read once per session. A change writes at once only the
  files it touched, whole (`write_whole`, `../backend.md`); a failed write drops that book,
  read again at the next call. Safe because only the app writes there (single instance, every
  change through the store); a sync must write through it too. Until its first change a book's
  first list has a fixed id, so the frontend's survives a failed write.
- Moving (`move_note`, `move_list`): a note keeps its id and goes on top of the target's open
  notes (`ListTarget`: the open list, a list, a new one); done stays done, except into the Inbox.
  The book that takes is written first (`NotesStore::exchange`), so a failure leaves the notes in
  both, never in neither. `unmove_note` and `unmove_list` undo: a note goes back to its list and
  place as it is by then (`NoteBook::sent_back`; done again if the Inbox opened it), or as it was
  once gone from there. The book moved to is a key, as every command's.
- Limits and failures: a note at most 1 MiB (`note_too_long`); `note_missing`, `note_list_missing`;
  a broken file is skipped and logged, never removed; a change that changes nothing writes
  nothing. A new folder never takes one in use (two projects of one name).
- Over the list (`notes/application/`, `Notes`): a book is the Inbox or a project of the list, any
  other id refused. Export (`export_notes`): two calls, what the dialog needs (`export_target`:
  the name, a folder when there are images), then the export to the path chosen, written through
  the `ExportFiles` port; a section per list, notes between `---`, done ones under `### Done`;
  refused inside a project's repository (`export_in_repository`, `Machines::holds_host_path`: the
  machine whose path it is resolves it, `ProjectList::holds` and `holds_in_wsl` compare), checked
  for the Markdown file and `images/`, not only the path chosen: an `images/` there may link into
  a repository. It fails rather than leave less than asked: an image gone from the notes' folder,
  or a file already where a file's copy beside goes (`<name>.tmp`, never written over).
  Removing a project deletes its notes first; if they cannot go, the project stays
  (`RemoveProjectDialog`); a list that cannot be stored then fails the removal, the project left
  without notes.
- Measured (release, ~470-character notes): 1,000 notes read 26 ms, a change 5 ms (mostly
  `sync_all`); every book kept (2026-10-24, 1,000 / 9,000 / 30,000 notes): 0.65 / 6.2 / 18.6 MB,
  every book read (once a session: the palette's first search at all projects) 23 / 280 /
  1,030 ms, a project switch 0.01-0.05 ms (2.2-11.3 ms reading the book from disk).

## Decisions

- One file per note: a change writes one file, a sync conflict is one note.
- Removing a project never leaves its notes on disk.
- Every book kept in memory once read (the maintainer: memory over disk reads): about
  0.6 MB per 1,000 notes; no eviction and no index until a measure asks.
