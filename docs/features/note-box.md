# A card's box

Where the user writes a card or a sub-task, a new one or one already there: one box, everywhere in the
app. What a card is: `notes.md`; its column: `notes-board.md`; its parts: `sub-tasks.md`. A note
written from another app is one text for the Inbox: `quick-note.md`.

## Behaviour

- The title, the only part asked for, and the description; then the card's sub-tasks, their rows and
  the field that adds one always open; its images; at the foot its column (none in the Inbox), a
  capture for it (`capture-window.md`) and the button that ends. The column's button says it short, in
  Review the reason as the card's tag does (Question, To confirm); its menu and its tooltip say it in
  full.
- Opened by "New todo" (`⌘N`) in the top bar, at both levels and over any dialog, and by `↵` on the
  row of a project without folder; for a card already there by a click on it, or `↵` on its text, for
  a sub-task on its title.
- `↵` in the title ends, `⇧↵` or `Tab` goes to the description, where `↵` breaks the line; `⌘↵` ends
  from anywhere; `Esc` or a click outside closes. Several lines pasted in the title go on in the
  description. Files after `@`: `note-references.md`; images pasted or dropped: `note-images.md`.
- A new card:
  - It also says where it goes, in Move's field (`notes.md`). At each opening that is the book of the
    row selected, and To do; any column but Done can be chosen.
  - What it misses takes the focus: a place, or the title of a description. Images or sub-tasks make a
    card alone, for a title to come.
  - Added to the notes on screen it comes into view on top, lit up for a moment; elsewhere a toast
    says where, its Undo deleting it.
  - Closed without adding, all that was written waits for the next `⌘N`, for the session.
  - A capture adds the card first, then goes into it; with nothing written it makes one of its own.
- A card already there:
  - The caret is at the end of its text. It is saved as typing stops and as the box closes, whatever
    closes it. Emptied, with no images nor sub-tasks, it goes, with Undo.
  - Its column, Done included, its sub-tasks and its images change at once.
  - No agent changes it meanwhile (`agents-tools.md`). With agents let in it takes text once the
    backend has it down as open; when that fails it says so and takes none.
- A sub-task opens in the same box, one being written with a new card too: its title, description and
  images, a capture, its three statuses at the foot and, on top, its card's title, which goes to the
  card. Leaving it goes back to where it was opened from, the card's box or the board. Emptied,
  without images, it goes, with Undo.
- The palette, the settings and a new card's box open over a card's, and `Esc` comes back to it. A
  new card's box gives them its place, what was written kept. A card brought into view (found in the
  palette) closes the one open.
- As tall as what it holds, up to a part of the window. Past that the images scroll by themselves, in
  a quarter of the window at most, the sub-tasks in two fifths, the title from its fifth line, the
  description in the room left.

## How it is built

- `notes/interfaces/note-box/`, what every box is made of: `BoxDialog` is the box, Base UI's Dialog,
  mounted while it is open, `BoxBody` what is in it: `NoteFields`, its two fields (`useFields` says
  which has the focus), the sub-tasks, the images, the foot. Which part shows, the card or a sub-task,
  is `useShownPart`'s. In `new-card/` `NewNoteBox`, opened by the app (`app-shell/dialogs/`), in
  `card/` `NoteBox`, by a book's cards (`useNoteCards`).
- A part of a card there is a `PartBody`, the card or a sub-task alike (`NotePart`); one of a new
  card, `DraftSubtaskBody`.
- A text is one: `splitText` takes it apart for the fields, `joinedText` joins it again with the
  blanks it had between title and description (`domain/notes.ts`, unit tested).
- `useCardDraft` keeps the new card in the session's state: its text, its sub-tasks, the images
  waiting for each, whether it is being added, so that a second `↵` adds nothing. `addNote` makes the
  note of its text, status and sub-tasks in one write, then adds the images; what failed stays in the
  draft.
- `useTextSaving` saves a part there 500 ms after typing stops, as it closes and as it leaves the page
  (another project shown); a save that failed is tried again on close. `useNoteEdit` registers the
  card, whichever part shows, before it takes text, and lets it go once its last save is written. What
  is on its way into it, an image or a sub-task, keeps it from being taken for empty (`useComing`).
- What the box shows takes the focus by itself as it comes (`useStartFocus`), the caret at the text's
  end, or the row of the sub-task just left: the Dialog's own first focus is off, since the card and
  its sub-tasks take turns in it while it stays open.
- To the next frame, built page, WebKit: a new card's box 30 ms, one there 21-25 ms, the same with
  1,000 cards in the project; a letter typed 2 ms.

## Decisions

- One box to write and to change a card (the maintainer): it has a title, a description, a column and
  images, and a field over the board asks for one text. Changed on the board, it would push down the
  cards below at each line. The same box for a sub-task, which has all of it too.
- A button in the top bar, not a `+` in the columns (the maintainer): adding a card is among the
  first things the app is for, and a `+` hides it. In the bar it is at hand over a project's files
  too.
- The title alone asked for: `⌘N`, a line, `↵` is as quick as a field.
- The Inbox keeps its field, and the quick note its one text: what comes to mind has no title yet.
- Nothing to confirm in a card already there: closing never loses what was written.
