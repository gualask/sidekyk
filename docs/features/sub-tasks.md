# Sub-tasks

The parts of a card: what they are, how a card shows them, how a card becomes one and back. The board
and its drag: `notes-board.md`; the box they are written in: `note-box.md`; their files:
`note-storage.md`; what agents do with them: `agents-tools.md`.

## Behaviour

- A sub-task is a card inside a card, for a part done or checked by itself: one text (its first line
  the title), images, a status. One level: it has none of its own.
- To do, In progress or Done. It waits for nobody, so it has no Review, nor a time or a number. Its
  status never moves its card, nor the reverse: with five done of five the card stays where it is.
- The same in the Inbox, where sub-tasks have a status and cards have none (a shopping list).
- A card without any shows nothing of them, and takes its first from its ⋯ ("Add a sub-task") or its
  box: who writes plain notes never meets them.
- With some, a card at rest says "2 of 5" under its text, with a small mark each, filled once done, in
  the accent while in progress; past ten, one bar filled by the share done. The count is a button that
  opens the rows in place and folds them. What is open stays so while the app runs.
- A row: a dot, which gives Done, or To do to a done one; the title, plain text, which opens the
  sub-task in the box; ⋯ under the pointer or the focus (the three statuses, Turn into a note,
  Delete). `⌥↑` and `⌥↓` with the focus in it move it in its card.
- The last row adds: `↵` adds and stays for the next, `⇧↵` breaks the line, `Esc` or `↵` on nothing
  ends. Left with something written, it adds it too.
- From one to the other, text, images and id kept:

  | | Status | Place |
  | --- | --- | --- |
  | A card into a card | In progress and Done stay, any other is To do | Last |
  | A sub-task made a card | The column's it is dropped on, to confirm in Review; from ⋯ its own; in the Inbox To do | Where dropped; from ⋯, and in Done, right below its card |

- A card with sub-tasks goes into no other. One without goes into the card it is held over while
  dragged, or from its ⋯ into the card above it in its column ("Move into the note above"); neither in
  Done, whose order is not the user's.
- Dragged by its row, a sub-task goes to another place in its card, into another card, or to a column,
  where it is a card.
- Into a card, out of it, deleted: a toast with Undo, which puts it back where it was with what was
  written in it since, and leaves the rest as it is by then. A status shows none.
- What changes in a sub-task changes its card: its time, and its revision for agents. What counts
  cards (a project's row, a removal) counts cards alone.
- At most so many in a card (`MAX_SUBTASKS`): opened, it renders them all.

## How it is built

- An ordered list in the card (`Note::subtasks`), so in its file: never on disk one without the
  other. `SubtaskStatus` is a type of its own, so nothing can hold a sub-task in Review, or one
  inside another.
- The rules are the core's (`notes/domain/book/subtasks.rs`), for the page and the agents alike. Text
  and images have one code for cards and sub-tasks (`book/content.rs`), told apart by a `NotePart`:
  the card's id and, for a part of it, the sub-task's. So every command names the card, which is what
  an open box keeps from agents.
- `domain/subtasks.ts` is the page's copy, to show a change before the backend answers; the browser
  fixtures use it too.
- `interfaces/subtasks/`: the rows, the field and the count, for the card (`CardSubtasks`) and the box
  (`BoxSubtasks`). Which cards are open is session state, one a card (`cards/open-cards.ts`), so that
  opening one renders it alone.
- Built page, Chromium, from the click to the end of its frame: 5 rows opened 6-9 ms, 12 rows 12, 100
  rows 26-30; a dot pressed 8 ms, among 100 rows 14.

## Decisions

- Inside the card, not columns of its own nor a board in the board (the maintainer): the board stays
  the whole picture, and the parts are a count until looked for.
- No status decides another: five of five may still wait for the user, and a card may be closed with
  some left.
- A dot on a row, none on a card (`notes-board.md`): a card's column says its status, nothing else
  says a row's.
- A ⋯ on each row: one for them all would save 3 ms of the 12 that 12 rows take.
- Called sub-tasks in every text, a card still a note or a todo: "task" alone would name both.
