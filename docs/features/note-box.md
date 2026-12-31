# A card's box

Where the user writes a card, a new one or one already there: one box, everywhere in the app. What a
card is and its lists: `notes.md`; its column: `notes-board.md`. A note written from another app is
one text for the Inbox: `quick-note.md`.

## Behaviour

- The title, the only part asked for, and the description; then the card's images; at the foot its
  column (none in the Inbox), a capture for it (`capture-window.md`) and the button that ends. The
  column's button says it short, in Review the reason as the card's tag does (Question, To confirm);
  its menu and its tooltip say it in full.
- Opened by "New todo" (`⌘N`) in the top bar, at both levels and over any dialog, and by `↵` on the
  row of a project without folder; for a card already there by a click on it, or `↵` on its text.
- `↵` in the title ends, `⇧↵` or `Tab` goes to the description, where `↵` breaks the line; `⌘↵` ends
  from anywhere; `Esc` or a click outside closes. Several lines pasted in the title go on in the
  description. Files after `@`: `note-references.md`; images pasted or dropped: `note-images.md`.
- A new card:
  - It also says where it goes, in Move's field (`notes.md`). At each opening that is the book of the
    row selected, the list it opens on and To do; any column but Done can be chosen.
  - What it misses takes the focus: a place, or the title of a description. Images make a card
    alone, for a title to come.
  - Added to the list on screen it comes into view on top, lit up for a moment; elsewhere a toast
    says where, its Undo deleting it.
  - Closed without adding, what was written and its images wait for the next `⌘N`, for the session.
  - A capture adds the card first, then goes into it; with nothing written it makes one of its own.
- A card already there:
  - The caret is at the end of its text. It is saved as typing stops and as the box closes, whatever
    closes it. Emptied, without images, it goes, with Undo.
  - Its column, Done included, and its images change at once.
  - No agent changes it meanwhile (`agents-tools.md`). With agents let in it takes text once the
    backend has it down as open; when that fails it says so and takes none.
- The palette, the settings and a new card's box open over a card's, and `Esc` comes back to it. A
  new card's box gives them its place, what was written kept. A card brought into view (found in the
  palette) closes the one open.
- As tall as what it holds, up to a part of the window. Past that the images scroll by themselves, in
  a quarter of the window at most, the title from its fifth line, the description in the room left.

## How it is built

- `notes/interfaces/note-box/`: `BoxDialog` is the box, Base UI's Dialog, mounted while it is open;
  `NoteFields` its two fields, `useFields` which of them has the focus. `NewNoteBox`, opened by the
  app (`app-shell/dialogs/`), and `NoteBox`, by a list's cards (`useNoteCards`), give them the text,
  the images and the foot.
- A note is one text: `noteParts` takes it apart for the fields, `joinedText` joins it again with the
  blanks it had between title and description (`domain/notes.ts`, unit tested).
- `useCardDraft` keeps the new card in the session's state: its text, its images waiting, whether it
  is being added, so that a second `↵` adds nothing. `addNote` makes the note of its text, gives it
  its status, then its images; what failed stays in the draft.
- `useTextSaving` saves a card there 500 ms after typing stops, as it closes and as it leaves the page
  (another project shown); a save that failed is tried again on close. `useNoteEdit` registers it
  before it takes text, and lets it go once its last save is written.
- The caret is put at the end by what gives the Dialog its first focus (`useFields().start`): when
  a layout effect runs the popup is not in the page yet.
- To the next frame, built page, WebKit: a new card's box 30 ms, one there 21-25 ms, the same with
  1,000 cards in the project; a letter typed 2 ms.

## Decisions

- One box to write and to change a card (the maintainer): it has a title, a description, a column and
  images, and a field over the board asks for one text. Changed on the board, it would push down the
  cards below at each line.
- A button in the top bar, not a `+` in the columns (the maintainer): adding a card is among the
  first things the app is for, and a `+` hides it. In the bar it is at hand over a project's files
  too.
- The title alone asked for: `⌘N`, a line, `↵` is as quick as a field.
- The Inbox keeps its field, and the quick note its one text: what comes to mind has no title yet.
- Nothing to confirm in a card already there: closing never loses what was written.
