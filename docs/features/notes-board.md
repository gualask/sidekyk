# The board

A project's notes as one board, a column for each stage of the work, for the user and for their
agents alike (`agents-tools.md`). The cards, the Inbox, moving and exporting: `notes.md`; a card's
parts: `sub-tasks.md`; the box a card is written in: `note-box.md`.

## Behaviour

- A card's life: an idea waits in the Inbox, and is work once moved to a project, in To do. An agent
  sets it In progress as it starts, and leaves it in Review as it stops, to confirm or with a
  question; the user closes it, by hand or by telling the agent that it is fine. Without an agent
  the user drags it across.
- Four columns, the same in every project, so that an agent knows what they mean: To do, In progress,
  Review, Done, each its name and count over its cards, with no box. A note has one status (`todo`,
  `in_progress`, `question`, `to_confirm`, `done`), which says its column; in Review a tag says what
  the user is wanted for, Question or To confirm. Everywhere else a note is open until done: counts,
  the palette, the projects' rows.
- The first three show empty too: a card that changes status never resizes the others. Done is folded
  to its name and count when a project opens. Each column scrolls on its own; when they are too narrow
  the board scrolls sideways.
- One board a project and one order for all of it, the user's: a card keeps its place whatever its
  status, so one sent back to To do is where it was. Done alone sorts by the last done.
- The higher a card in To do, the more it matters, to the user and to their agents. There, and in no
  other column, it shows its place before its title, in a small gray tag, so that "do number 2" finds
  it. It is a place in the queue, not the card's name: once 1 is in progress, 2 is 1. The user's new
  cards go on top; agents add at the bottom, since what comes first is the user's to say. A board
  without cards says in To do which key adds one.
- By hand a card is dragged with the mouse, from any point, its images and links included, once it
  has moved 5 px: less is a click, which opens what it is on. A copy a little tilted follows the
  pointer and a line shows where the card would land, above or below the one it is over, none where
  the drop changes nothing. Over Done, folded too, the whole column lights up, since its order is its
  own. The board's sides and a column's ends scroll as the pointer nears them. `Esc` gives up; a touch
  scrolls.
- Brought to Review a card is to confirm, and dragged within it keeps its tag: that it is a question
  is told from its ⋯.
- From the keyboard, a card's ⋯ gives the five statuses, then Move to top; `⌥↑` and `⌥↓`, with the
  focus in a card, move it a place in its column. A card that changes column keeps the focus.
- Done, however given, shows a toast with Undo, which takes that status back unless another came
  since. The other changes show none: the card is seen moving.

## How it is built

- `domain/status.ts` is the twin of the core's `notes/domain/status.rs`: which notes are open, their
  order, their columns. The page shows a change before the backend answers, so it needs the same
  rules. The status a card takes brought to a column by hand is the page's alone (`statusIn`).
- `ProjectNotes` puts `Board` (`interfaces/board/`) under the header: a `BoardColumn` a stage,
  `CardDrag` over them. The cards of a column are a `CardColumn` (`interfaces/cards/`), the Inbox's
  one column too: a component by itself, since a virtualizer renders its owner at each step of the
  scroll, and the other columns stay still. What a board's cards share is `useNoteCards`: the files
  dragged, the card open in its box, the one open whole, the one with the focus.
- A drag (`interfaces/board/card-drag/`), of a card or of a sub-task's row, keeps its state in
  `CardDrag`, not in the board, which would render every card at each frame. `use-card-drag.ts`
  follows the pointer, listening on the board and not on each card; `landing.ts` says what is under
  it: where it lands and what scrolls, the board's sides for a card alone, since a row stays in its
  card; `edge-scroll.ts` scrolls it, `drop.ts` makes the change. `trackPress`
  (`shared/ui/pointer-drag.ts`) keeps a press a click until it moves. Pointer events, not the
  browser's drag and drop: on Windows that one needs Tauri's native file drop off
  (`dragDropEnabled`), which images dropped on cards use (`note-images.md`).
- A card's drop, a status from its ⋯ and an agent's change end in the same two rules of the core: a
  status with its start, a place in the order (`note-storage.md`). A row's drop ends in the order
  inside its card (`sub-tasks.md`).
- Measured on a built page with 1,000 cards, in Chromium (WebKit, to the next frame): the board opened
  46 ms (38), a card done 33 (29), sixty steps of the wheel 430, a frame of a drag 1, 2.5 while an edge
  scrolls, none while the pointer is still, a drop 23. The same with five sub-tasks and ten statuses a
  card, folded. A third of a card's cost is its ⋯.

## Decisions

- No lists of cards in a project (the maintainer): each would be a board with an order and a number 1
  of its own, hiding what goes on in the others. What makes a board long is work split into many
  cards, which sub-tasks keep as one; a topic that needs a board of its own is a project, which needs
  no folder.
- No circle to tick on a card: the column says the status, a circle would say Done a second time. No
  buttons either (the maintainer: on every card they are a weight to read): a card is text.
- A drag gives a place and a column, nothing else (the maintainer): a drop that made a card a sub-task,
  or the reverse, would happen by mistake. Each has that in its ⋯ (`sub-tasks.md`).
- No priority and no free labels: the order says what matters, a column the stage.
- No Backlog and no Cancelled: what is not work yet is in the Inbox, what will not be done is deleted.
  Nothing clears Done by itself.
- When a card in progress began, never for how long: a duration needs a timer to stay true.
- The drag is ours, under 550 lines. `@atlaskit/pragmatic-drag-and-drop` (4.0.2) is the browser's own
  drag; `@hello-pangea/dnd` (18.0.1) scrolls one parent, and a column has the board too;
  `@dnd-kit/core` (6.3.1) has no more releases and `@dnd-kit/react` (0.5.4) is before 1.0. Sixty steps
  of a drag over 33 cards: 23 ms ours, 75-107 theirs, for 2.2 kB compressed against 16-38.
