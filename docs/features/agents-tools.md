# Agents' tools

What an agent reads and changes of a project's notes over MCP, and how the tools' texts are written.
Connecting a client, which project, the channel: `agents-mcp.md`. The board: `notes-board.md`.

## The tools

In their names and texts a note is a todo, or a card.

| Tool | What it does |
| --- | --- |
| `list_projects` | The projects' names and IDs, and which one the client was started in. |
| `list_lists` | The project's name and ID, its lists in the user's order, each with its open todos counted. |
| `list_todos` | A list's cards: those not done unless `status` says otherwise, `query` a phrase in their text. Of each the title and the start of the description, status, revision, how many images and, in To do, `number`: the one on the card, whatever the filter or the page. |
| `get_todo` | A card whole: title, description, what images it has. |
| `get_image` | An image with its marks, small or at its own size. |
| `create_todos` | Adds cards to a list, at the bottom in the order given. |
| `update_todos` | Changes cards: one status, list and place for all of them, a change of text for each. |

- A list is given by ID or by name. A name that no list has makes one, last, and the list on the
  user's screen stays open.
- `place` is `top`, `bottom` or a card not done to go after, only when the user asks: the order is
  theirs.
- `edit` replaces the one passage equal to `old`, in the title or in the description; without `old`
  it adds a paragraph at the end.
- All or nothing: every card is checked before anything changes, a new list included. A disk that
  fails halfway leaves the cards already written, and the agent is told to read again.
- A change needs each card's `revision` as last read. Text, status, list or images changed since
  refuse the call, a new place does not. So of two agents that read a card free only one takes it. A
  card open in the user's editor is refused until its last save is written.
- A refusal says what is wrong and what to do (`Failure`). It is the tool's own answer (`isError`),
  wrong arguments included, so that the model corrects itself; only a tool that is not there is the
  protocol's error. A change whose reply is lost says that it may have been saved.
- A reply has a `cursor` when more remains; a change of the notes expires it. Limits are constants in
  the core's `notes/domain/agents.rs`: cards a page and a call, the start of a text, the size of a
  reply.
- Not there: deleting, another project, renaming or deleting a list, the Inbox, adding images, a
  project's files, addresses, git.

## How their texts are written

Titles, descriptions, schemas and the server's instructions are in one file,
`src-tauri/src/notes/interfaces/stdio/catalog.rs`, to the letter of the guides below:

- Few tools, each one coherent action, reads apart from writes. What varies is an argument.
- A description says what the tool does, when to use it, when not and which one to use instead, what
  comes back and what does not.
- Every argument has a description: where its value comes from, what leaving it out does, an example
  where its form is not plain. Every value of a choice has its meaning, and the compiler asks for one
  when a value is added.
- Limits come from the core's constants and are said in words, as the defaults are.
- The instructions hold what spans the tools: when to use them, a card's status during the work, the
  order of To do, which project, the data not to trust. Their first paragraph stands alone.

They are never shortened to save tokens (the maintainer), but stay within what clients read whole; a
test keeps them there:

| What clients do | Limit | Now |
| --- | --- | --- |
| Codex drops every description of a schema longer than this | 5,000 bytes | 2,461 at most |
| Claude Code cuts a tool's description and the instructions | 2,048 characters, 4,096 from 2.1.296 | 897 at most, 1,332 |
| Codex may read only the instructions' start | 512 characters | 413 |

In `o200k_base` tokens the seven tools take 2,896 and the instructions 299. A session starts with the
instructions and, in Claude Code, the tools' names (67); a tool is read once it is looked for.

Annotations say what is true: the five reads are `readOnlyHint`, which Claude Code runs in parallel;
`update_todos` is `destructiveHint`, since the text it replaces is kept nowhere; none is open to the
world. Codex asks the user before `update_todos` alone.

## Tried with Claude Code

Twenty-two requests as the maintainer writes them, on a toy project with a board of its own each
(`.local/notes-agents/`): direct ("do number 2"), indirect ("what should I do now?") and out of
place ("explain this file"). What counts is how the board, the code and the calls end.

- Opus 5.6 and Sonnet 5.6 did each one they were given: the card in progress before the code is
  touched, to confirm after with what changed and how it was checked, a card changed meanwhile read
  again, a question left to the user, one taken by someone else left alone.
- Haiku 5.5 did 17 of 22. Most of what it misses names no todo, card or board ("I tried the free
  shipping, it's fine"), and it looks for it in the code. Six runs each of three wordings of the
  instructions gave the same result.
- None of the three used a tool where it was out of place.

## Decisions

- No `outputSchema`: Codex does not pass it to its model and Claude's API has no field for it, so the
  description says what comes back.
- No `idempotentHint`: Claude Code repeats a lost call by it over HTTP alone, Codex does not look at
  it.
- No example of a whole call: MCP has no field for one, and OpenAI warns that it can hurt models that
  reason. None of the models tried got the nested arguments wrong.

## Sources

- [Anthropic, Define tools](https://platform.claude.com/docs/en/agents-and-tools/tool-use/define-tools)
  and [Writing tools for agents](https://www.anthropic.com/engineering/writing-tools-for-agents)
- OpenAI, [Optimize metadata](https://developers.openai.com/plugins/guides/optimize-metadata),
  [Define tools](https://developers.openai.com/plugins/plan/tools),
  [Build an MCP server](https://developers.openai.com/plugins/build/mcp-server) and
  [Function calling](https://developers.openai.com/api/docs/guides/function-calling)
- MCP, [Tools](https://modelcontextprotocol.io/specification/2026-07-28/server/tools) and
  [ToolAnnotations](https://modelcontextprotocol.io/specification/2026-07-28/schema#toolannotations)
- [Claude Code, MCP](https://code.claude.com/docs/en/mcp) and
  [Codex, MCP](https://developers.openai.com/codex/mcp/)
