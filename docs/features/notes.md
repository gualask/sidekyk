# Notes

Cards in lists, per project and in the Inbox, at level 0 beside the projects' column
(`overview.md`), stored in the app's data (`note-storage.md`). A project's list shows as a board:
`notes-board.md`. The box a card is written in: `note-box.md`. Images in notes: `note-images.md`;
files and addresses in their text: `note-references.md`. Agents reach a project's notes, never the
Inbox, when Settings lets them (`agents-mcp.md`). Sync: `../../.cflow/plans/notes-sync.md`.

## Behaviour

- Cards, not documents: plain text and images below it (`note-images.md`). The first line not blank
  is the title, the rest the description: one text, for a copy, an export and an agent. At rest a
  card shows at most two lines of each, its images, then its time: when it was last changed, when it
  started for one in progress, when it was done for a done one. Copy and ⋯ (Move…, delete, the
  board's) come over the end of that line under the pointer or the focus, so the text takes the
  card's width.
- A card is filled (`--ui-surface-raised`, a step off the panel) with a soft shadow, no border;
  under the pointer a step further (`--ui-surface-raised-hover`) and its shadow deeper, since a
  click opens it in its box. With an image dragged over it, it has an accent border. The same
  card in a project's notes and in the Inbox.
- A card whose title or description is cut opens whole over itself and the cards below: half a
  second after the pointer comes to its text, at once when `Tab` does; not when the focus is given
  back to it, by its box closed or the window in front again. Never cut by its column; its text
  scrolls when taller than the window. One that comes under a still pointer, dropped or scrolled
  there, waits for it to move. It closes as the pointer or the focus leaves it, but for its ⋯; on
  `Esc`, which then does nothing else; as what it is in scrolls, by the wheel over it too unless its
  own text scrolls.
- Long lines wrap or scroll in the fields that write a note (setting `noteLines`, `⌥Z` in them); a
  title always wraps.
- The selected row's notes, beside the projects' column (`workspace.md`): a header, then the open
  list's board. A project's header, on one row: its avatar and name, its lists, Open (`↵`, with a
  folder) and ⋯ (Edit, Export, Remove; `projects.md`); a long name is cut before the lists. In a pane
  under 640 px the lists have a row of their own. The Inbox's: its icon, name and what it is for.
- Lists by topic, as chips on one row, each with its open notes counted: a click opens one, a
  double click renames it in place; the open one's ⋯: Rename, Move to project…, Delete (with its
  notes, Undo; the last list only renames). `+` names a new list in place, which opens. A project
  opens on the list last open.
- Lists past the row's width, as VS Code's tabs: the row scrolls sideways (trackpad, or the wheel
  turned over it), an end hiding chips fades, and `⌄` (shown only then) lists them all, the open
  one checked, with their counts; the list opened, from a chip, `⌄` or the palette, scrolls into
  view. Never on two rows: the cards keep their height whatever the lists.
- Export a project's notes to Markdown from the header's ⋯, never inside a project's folder: a
  section a list, in it a heading a column with cards, none over To do; why a card is in Review in
  italics over it. Removing a project with notes asks: export then remove, or delete; nothing stays
  on disk.
- Inbox: whatever comes to mind, to sort later; the row fixed on top of the projects'
  column. Not a project: no level 1, folder, removal or rename. Its notes, newest first, are
  changed, copied, moved or deleted; no lists, statuses or order.
  - A field on top ("Write or paste a note…"), one text: `↵` adds, `⇧↵` a new line, a paste into the
    empty field adds at once. A note half written, its images too, waits there for the session; one
    that fails to be added goes back to the field. `↵` on the Inbox's row focuses it.
  - From any app: the quick note (`quick-note.md`).
- Move: one dialog from a note's ⋯ (Move…) and a list's ⋯ (Move to project…). A note goes between
  the Inbox and projects, or to another list; a list to another project, whole, into its list of the
  same name if any. Suggestions are the books ranked as the palette ranks names (a name two books
  share shows its folder); `Tab` makes the one chosen a chip, whose lists come next; `↵` moves, with
  a project's chip and nothing chosen into the list it opens on; `Tab` on a list makes it a second
  chip; Backspace on the empty field takes the last chip away; typing over the Inbox's chip or a
  list's chooses again. Among a project's lists, text that is not exactly a name gets a last row,
  never hidden: "New list “…”". No new project: a project is made from its own flow. A note keeps
  its status, which one moved to the Inbox loses; Undo gives it back. A note's own project starts as
  the chip. A new card (`note-box.md`), the quick note and the capture window choose their place
  with the same field. After a move a toast with Undo, which puts the note or list back where it
  was, what was written in it since kept.
- Found by `⌘K`, at level 0 across every book (`search.md`).

## How it is built

- Move dialog (`MoveDialog`, lazy, through `MoveHost`): the destination field (`DestinationField` on
  Base UI's Autocomplete, `useDestination`), the one every place is chosen with; its logic is pure
  functions (`domain/destination.ts`, unit tested). The projects and the ranking (`rank_names`) come
  from the app through `MoveTargets`, so notes import neither projects nor search.
- Frontend: `NotesPane` (`interfaces/pane/`, in the first chunk; the app places it at level 0 for
  the row selected): `ProjectNotes` (`ProjectHead` with `ListChips`, the open list's `Board`) or
  `InboxNotes` (`InboxHead`, `Composer`), the same `CardColumn` and `NoteCard` in both, cards
  virtualized with measured heights. A note written as one text (`useNoteDraft`: the Inbox's field,
  the quick note) is a state its caller holds. The project's actions come from the app
  (`ProjectActions`): notes import no projects. What the app asks of a book (a list, a note, the
  Inbox's field) is a target taken once (`use-target.ts`, `../architecture.md`, Frontend).
  `useNotes` caches a book under `['notes', book]`. A change from a
  [local agent](agents-mcp.md#consistency-and-transport) invalidates the book and its counts after
  queued edits finish. `useNoteActions` changes the cache at once, then sends the change after those
  before it (`ChangeQueue`, per book); only the last answer is shown, a skipped or failed one
  rereads the notes. A card open whole (`use-whole-card.ts`) leaves its column with
  `position: fixed`, its room there kept, so the rows are placed by `top`: a transform would hold it
  in. Whether it is cut is measured only as it would open. A book's count (`count_notes`: open and
  done) is asked by a project's row, its open notes shown from the last count while read again, and
  before a removal, never from an earlier count.

## Decisions

- No project made from notes (the maintainer): a project is made on purpose, from its own
  flow; a typo never makes one, nor a failed move leaves one to remove. A new list is made: it is
  inside a project that exists.
