# Agents' tools

What an agent reads and changes of a project's notes over MCP. Connecting a client, which project, the
channel: `agents-mcp.md`. How the tools' texts are written, and what models do with them:
`agents-texts.md`. The board: `notes-board.md`; a card's parts: `sub-tasks.md`.

## The tools

In their names and texts a note is a todo, or a card; a part of it a sub-task.

| Tool | What it does |
| --- | --- |
| `list_projects` | The projects' names and IDs, and which one the client was started in. |
| `list_todos` | The board's cards, those not done unless `status` says otherwise, `query` a phrase in their text or their sub-tasks'; with the project's name and ID and how many are open. Of each the title and the start of the description, status, revision, how many images, how many sub-tasks and how many of them done and, in To do, `number`: the one on the card, whatever the filter or the page. |
| `get_todo` | A card whole: title, description, what images it has, then each sub-task the same way. |
| `get_image` | An image with its marks, small or at its own size. |
| `create_todos` | Adds cards, with their sub-tasks, at the bottom in the order given. |
| `update_todos` | Changes cards: one status and place for all of them, or one card they all go into; of each its text and its sub-tasks, added, changed or taken out. |

- An agent learns how cards and sub-tasks are made, never how they are shown.
- Only when the user asks, since the order is theirs: `place` (`top`, `bottom` or a card not done to go
  after), `into` (the cards become another's last sub-tasks), `takeOut` (a sub-task becomes a card
  right below its own). Without the last two an agent asked to group cards would leave copies: it
  deletes nothing.
- `into` goes without `status` and `place`, for cards without sub-tasks. The card it names needs no
  revision: nothing of it is replaced.
- `edit` replaces the one passage equal to `old`, in the title or in the description; without `old`
  it adds a paragraph at the end.
- Done is the agent's to give to a sub-task, the user's to a card. `question` and `to_confirm` are not
  in a sub-task's schema, but are read, to answer that they are its card's.
- All or nothing: every card is checked before anything changes. A disk that fails halfway leaves
  the cards already written (`note-storage.md`), and the agent is told to read again.
- A change needs each card's `revision` as last read, which covers its sub-tasks. Text, status, images
  or sub-tasks changed since refuse the call, a new place does not. So of two agents that read a card
  free only one takes it. A card open in the user's editor, on any part of it, is refused until its
  last save is written.
- A change answers with every card it changed, the one of `into` and those taken out too: ID, status,
  revision, and its sub-tasks' IDs and statuses, for the next call.
- A refusal says what is wrong and what to do (`Failure`). It is the tool's own answer (`isError`),
  wrong arguments included, so that the model corrects itself; only a tool that is not there is the
  protocol's error. A change whose reply is lost says that it may have been saved.
- A reply has a `cursor` when more remains; a change of the notes expires it. It runs over a card's
  text and images, then its sub-tasks': one cut between two replies is in both, by its ID. Limits are
  constants in the core's `notes/domain/agents.rs`: cards a page and a call, the start of a text, the
  size of a reply, which no change is let past.
- Not there: deleting, another project, the Inbox, adding images, a project's files, addresses, git.

## Decisions

- No tools for sub-tasks: starting or ending one changes its card too, in one call this way.
- An agent splits a card by itself only into parts that the user would name and check together (macOS,
  Linux, Windows), never into the steps of its work (the maintainer): the board is the whole picture.
