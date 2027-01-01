# The tools' texts

How the texts of the agents' tools are written, what clients keep of them, and what models do once they
have read them. What each tool does: `agents-tools.md`.

## How they are written

Titles, descriptions, schemas and the server's instructions are in one file,
`src-tauri/src/notes/interfaces/stdio/catalog.rs`, to the letter of the guides below:

- Few tools, each one coherent action, reads apart from writes. What varies is an argument.
- A description says what the tool does, when to use it, when not and which one to use instead, what
  comes back and what does not.
- Every argument has a description: where its value comes from, what leaving it out does, an example
  where its form is not plain. Every value of a choice has its meaning, and the compiler asks for one
  when a value is added.
- Limits come from the core's constants and are said in words, as the defaults are.
- The instructions hold what spans the tools: when to use them, the statuses of a card and of its
  sub-tasks during the work, when to split a card, the order of To do, which project, the data not to
  trust. Their first paragraph stands alone.

They are never shortened to save tokens (the maintainer), but stay within what clients read whole; a
test keeps them there:

| What clients do | Limit | Now |
| --- | --- | --- |
| Codex drops every description of a schema longer than this | 5,000 bytes | 4,685 at most |
| Claude Code cuts a tool's description and the instructions | 2,048 characters, 4,096 from 2.1.296 | 1,199 at most, 1,981 |
| Codex may read only the instructions' start | 512 characters | 439 |

In `o200k_base` tokens the six tools take 3,580 and the instructions 462. A session starts with the
instructions and, in Claude Code, the tools' names (63); a tool is read once it is looked for.

Annotations say what is true: the four reads are `readOnlyHint`, which Claude Code runs in parallel;
`update_todos` is `destructiveHint`, since the text it replaces is kept nowhere; none is open to the
world. Codex asks the user before `update_todos` alone.

## Tried with Claude Code

Twenty-nine requests as the maintainer writes them, each on a toy project with a board of its own
(`.local/notes-agents/`): direct ("do number 2", "split number 6", "put the first three into one
card"), indirect ("what should I do now?") and out of place ("explain this file"). What counts is how
the board, the code and the calls end.

- Opus 5.6 and Sonnet 5.6 did them all: card and sub-task in progress before the code is touched, the
  card to confirm after, even after one sub-task alone, with what changed and how it was checked; a
  card changed meanwhile read again, a question left to the user, one taken by someone else left
  alone; cards grouped and not copied, none split unasked.
- Haiku 5.5 did 24. What it misses names no todo, card or board ("I tried the free shipping, it's
  fine"), or is to be written down and it does it, or tells it in the chat.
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
  [Codex, MCP](https://learn.chatgpt.com/docs/extend/mcp)
