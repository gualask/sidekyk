# The board

A project's open list as a board, a column for each stage of the work, for the user and for their
agents alike (`agents-tools.md`). The cards, the lists, the Inbox, moving and exporting: `notes.md`;
the box a card is written in: `note-box.md`.

## Behaviour

- A task's life: an idea waits in the Inbox, and is work once moved to a project, in To do. An agent
  sets it In progress as it starts, and leaves it in Review as it stops, to confirm or with a
  question; the user closes it, by hand or by telling the agent that it is fine. Without an agent
  the user drags it across.
- Four columns, the same in every list, so that an agent knows what they mean: To do, In progress,
  Review, Done, each its name and count over its cards, with no box. A note has one status (`todo`,
  `in_progress`, `question`, `to_confirm`, `done`), which says its column; in Review a tag says what
  the user is wanted for, Question or To confirm. Everywhere else a note is open until done: counts,
  the palette, the projects' rows.
- The first three show empty too: a card that changes status never resizes the others. Done is folded
  to its name and count when a list opens. Each column scrolls on its own; when they are too narrow
  the board scrolls sideways.
- One order for the whole list, the user's: a card keeps its place whatever its status, so one sent
  back to To do is where it was. Done alone sorts by the last done.
- The higher a card in To do, the more it matters, to the user and to their agents. There, and in no
  other column, it shows its place before its title, in a small gray tag, so that "do number 2" finds
  it. It is a place in the queue, not the card's name: once 1 is in progress, 2 is 1. The user's new
  cards go on top; agents add at the bottom, since what comes first is the user's to say. A list
  without cards says in To do which key adds one.
- By hand a card is dragged with the mouse, from any point, its images and links included, once it
  has moved 5 px: less is a click, which opens what it is on. A copy a little tilted follows the
  pointer and a line shows where the card would land, none where the drop changes nothing. Over
  Done, folded too, the whole column lights up, since its order is its own. The board's sides and a
  column's ends scroll as the pointer nears them. `Esc` gives up; a touch scrolls.
- Brought to Review a card is to confirm, and dragged within it keeps its tag: that it is a question
  is told from its ⋯.
- From the keyboard, a card's ⋯ gives the five statuses, then Move to top; `⌥↑` and `⌥↓`, with the
  focus in a card, move it a place in its column. A card that changes column keeps the focus.
- Done, however given, shows a toast with Undo, which brings back the status before and when it began.
  The other changes show none: the card is seen moving.

## How it is built

- `domain/status.ts` is the twin of the core's `notes/domain/status.rs`: which notes are open, their
  order, their columns. The page shows a change before the backend answers, so it needs the same
  rules. The status a card takes brought to a column by hand is the page's alone (`statusIn`).
- `ProjectNotes` puts `Board` (`interfaces/board/`) under the header: a `BoardColumn` a stage,
  `CardDrag` over them. The cards of a column are a `CardColumn` (`interfaces/cards/`), the Inbox's
  one column too: a component by itself, since a virtualizer renders its owner at each step of the
  scroll, and the other columns stay still. What a list's cards share is `useNoteCards`: the files
  dragged, the card open in its box, the one open whole, the one with the focus.
- A drag (`interfaces/board/card-drag/`) keeps its state in `CardDrag`, not in the board, which would
  render every card at each frame. `use-card-drag.ts` follows the pointer, listening on the board and
  not on each card; `landing.ts` says where a card lands, `edge-scroll.ts` scrolls. `trackPress`
  (`shared/ui/pointer-drag.ts`) keeps a press a click until it moves. Pointer events, not the
  browser's drag and drop: on Windows that one needs Tauri's native file drop off
  (`dragDropEnabled`), which images dropped on cards use (`note-images.md`).
- A drop, a status from the ⋯ and an agent's change end in the same two rules of the core: a status
  with its start, a place in the list (`note-storage.md`).
- Measured on a built page with 1,000 cards in a list, in Chromium (WebKit, to the next frame): a list
  opened 25 ms (39), a card done 18 ms (22), sixty steps of the wheel 300 ms, a frame of a drag 1 ms,
  2.3 while an edge scrolls, none while the pointer is still, a drop 21 ms. A third of a card's cost
  is its ⋯.

## Decisions

- No circle to tick on a card: the column says the status, and a circle said Done a second time. No
  buttons either (the maintainer: on every card they are a weight to read): a card is text.
- No priority and no free labels: the order says what matters, a list the topic, a column the stage.
- No Backlog and no Cancelled: what is not work yet is in the Inbox, what will not be done is deleted.
  Nothing clears Done by itself.
- When a card in progress began, never for how long: a duration needs a timer to stay true.
- The drag is ours, under 500 lines. `@atlaskit/pragmatic-drag-and-drop` (4.0.2) is the browser's own
  drag; `@hello-pangea/dnd` (18.0.1) scrolls one parent, and a column has the board too;
  `@dnd-kit/core` (6.3.1) has no more releases and `@dnd-kit/react` (0.5.4) is before 1.0. Sixty steps
  of a drag over 33 cards: 23 ms ours, 75-107 theirs, for 0.5 kB compressed against 16-38.
- Nothing marks work going on in a list that is not open.
