# Notes

Cards in lists, per project and in the Inbox, at level 0 beside the projects' column
(`overview.md`), stored in the app's data (`note-storage.md`). Images
in notes: `note-images.md`; files and addresses in their text: `note-references.md`. Sync:
`../../.cflow/plans/notes-sync.md`.

Control [local agent access](agents-mcp.md) to project notes in Settings. The Inbox stays private.

## Behaviour

- Cards, not documents: plain text and images below it (`note-images.md`), the user's order (new
  on top), marked done when used; done cards fold into "Done (n)". Actions on the card, never in
  its text: done circle left; copy and ⋯ at the end of the line with its time, shown under the
  pointer or the focus, so the text takes the card's width (move to top, reorder, Move…, delete;
  move and delete undoable).
- A card is filled (`--ui-surface-raised`, a step off the panel) with a soft shadow, no border;
  under the pointer a step further (`--ui-surface-raised-hover`) and its shadow deeper, since a
  click edits it. Edited, or with an image dragged over it, it has an accent border. The same
  card in a project's notes and in the Inbox.
- Edit in place: four lines shown, all when clicked; `Esc`, `⌘↵`, a click outside or the field on
  top taking the focus closes, the card scrolled out of sight too; an empty card goes (Undo). Long
  lines wrap or scroll (setting `noteLines`, `⌥Z` in a note).
- The field on top ("Write or paste a note…", the same in the Inbox) adds to the open list: `↵`
  adds, `⇧↵` a new line, a paste into the empty field adds at once; `⌘N` focuses it. A note half
  written, its images too, waits in its list for the session; one that fails to be added goes back
  to the field.
- The selected row's notes, beside the projects' column (`workspace.md`): a header, then the
  lists' chips, then the open list's field and cards. A project's header: its avatar and name, Open (`↵`, with a folder) and
  ⋯ (Edit, Export, Remove; `projects.md`); the Inbox's, its icon, name and what it is for.
- Lists by topic, as chips on one row, each with its open notes counted: a click opens one, a
  double click renames it in place; the open one's ⋯: Rename, Move to project…, Delete (with its
  notes, Undo; the last list only renames). `+` names a new list in place, which opens with its
  field focused. A project opens on the list last open.
- Lists past the row's width, as VS Code's tabs: the row scrolls sideways (trackpad, or the wheel
  turned over it), an end hiding chips fades, and `⌄` (shown only then) lists them all, the open
  one checked, with their counts; the list opened, from a chip, `⌄` or the palette, scrolls into
  view. No second row: the cards keep their height whatever the lists.
- Order without drag and drop: "Move to top", and "Reorder…" (a row per card with ↑, position, ↓;
  a typed position for long jumps; `⌥↑`/`⌥↓`). Done cards stay by when done.
- Export a project's notes to Markdown from the header's ⋯, never inside a repository. Removing a
  project with notes asks: export then remove, or delete; nothing stays on disk.
- Inbox: whatever comes to mind, to sort later; the row fixed on top of the projects'
  column. Not a project: no level 1, folder, removal or rename. The field on top, newest first.
  Its notes are edited, copied, moved or deleted; no lists, done or order.
  From any app: the quick note (`quick-note.md`).
- Move: one dialog from a note's ⋯ (Move…) and a list's ⋯ (Move to project…). A note
  goes between the Inbox and projects, or to another list; a list to another project, whole, into
  its list of the same name if any. Suggestions are the books ranked as the palette ranks names (a
  name two books share shows its folder); `Tab` makes the one chosen a chip, whose lists come
  next; `↵` moves, with a project's chip and nothing chosen into the list it opens on; `Tab` on
  a list makes it a second chip; Backspace on the empty field takes the last chip away; typing
  over the Inbox's chip or a list's chooses again. Among a project's lists, text that is not
  exactly a name gets a last row, never hidden: "New list “…”". No new project: a project is made
  from its own flow. A note's own project starts as the chip. The quick note chooses its place
  with the same field (`quick-note.md`). After a move a toast with Undo, which puts the note or
  list back where it was, what was written in it since kept.
- A project merged into another brings its lists of notes (`project-folders.md`).
- Found by `⌘K`, at level 0 across every book (`search.md`).

## How it is built

- Move dialog (`MoveDialog`, lazy, through `MoveHost`): the destination field (`DestinationField`
  on Base UI's Autocomplete, `useDestination`), shared with the quick note; its logic is pure
  functions (`domain/destination.ts`, unit tested). The projects and the ranking (`rank_names`)
  come from the app through `MoveTargets`, so notes import neither projects nor search.
- Frontend: `NotesPane` (`interfaces/pane/`, in the first chunk; the app places it at level 0 for
  the row selected): `PaneHead`, then `ProjectNotes` (`ListChips`, the open list's `NoteCards`,
  or `ReorderNotes`) or `InboxNotes`, the same `Composer` and `NoteCard` in both, cards
  virtualized with measured heights (`useCardRows`). A note in the making (`useNoteDraft`) is a
  state its caller holds: the composer's by list, for the session, a note box's its own. The
  project's actions come from the app
  (`ProjectActions`): notes import no projects. What the app asks of a book (a list, a note, the
  field focused) is a target taken once (`use-target.ts`, `../architecture.md`, Frontend).
  `useNotes` caches a book under `['notes', book]`. A change from a [local agent](agents-mcp.md#consistency-and-transport)
  invalidates the book and its counts after queued edits finish.
  `useNoteActions` changes the cache at once, then sends the change after those before it
  (`ChangeQueue`, per book); only the last answer is shown, a skipped or failed one rereads the
  notes. A card saves 500 ms after typing stops and on close; a save that failed is tried again
  on close (`use-text-saving.ts`). A book's count (`count_notes`: open and done) is asked by a
  project's row, its open notes shown from the last count while read again, and before a
  removal, never from an earlier count.

## Decisions

- No project made from notes (the maintainer): a project is made on purpose, from its own
  flow; a typo never makes one, nor a failed move leaves one to remove. A new list is made: it is
  inside a project that exists.
