# Architecture

taskpass has two halves that share files, not memory:

- **The hooks module** (`hooks/register.tsx` and `src/`) runs inside Claude Code. It draws the row, reads the context size,
  binds chats to plans and runs Auto.
- **The scripts** (`scripts/`) are separate `node` processes. Claude Code starts them as command hooks, and the module or the
  model starts the writer.

## One handoff, start to end

1. The module adds one section to the system prompt: the plan file, the question signs, the next-step line and the handoff line.
2. Claude ends an answer with `<!-- handoff .task/<name>.md Where: … Next: … -->`.
3. `classic.Stop` reads the line and pipes it to `scripts/handoff-write.mjs`. The writer moves the old block to
   `.task/handoff-archive.md` and appends the new one. `classic.MessageDisplay` hides the line on screen.
4. In the next chat, `scripts/handoff-inject.mjs` runs on `SessionStart` and `UserPromptSubmit`. It copies the block, goal and
   open steps of the named plan into the context, word for word.
5. If a commit landed that no block names, `scripts/handoff-check.mjs` writes a plain block at the end of the turn, with no
   model turn.

## Modules

`hooks/register.tsx` only wires events. Each file in `src/` imports only from the ones listed before it.

| Group | Files | Job |
| --- | --- | --- |
| Pure text | `legacy.mjs`, `names.mjs`, `plan-order.mjs`, `text.ts`, `plan.ts`, `gone.ts`, `block.ts`, `title.ts`, `plans.ts` | Read plans, blocks, questions and titles; order the open plans. No engine calls |
| Records | `store.ts`, `place.ts`, `bind.ts`, `handoff.ts` | Stored keys and their bounds, the project's folder, bond and lease, saving a block |
| Actions | `platform.ts`, `sound.ts`, `settings.ts`, `running.ts`, `own.ts`, `log.ts`, `check.ts`, `send.ts`, `auto.ts` | Windows and VS Code parts, running jobs, this chat's own files, the plan check, Auto |
| Screen | `context.ts`, `icons.ts`, `plans-pane.tsx`, `ui.tsx` | The row and the panes |

`legacy.mjs` holds the Turkish words of the format used before the rename, so old plan files stay readable. No other shipped
file has them.

| Script | Started by | Job |
| --- | --- | --- |
| `handoff-write.mjs` | module, model | The only writer of handoff blocks |
| `handoff-inject.mjs` | `SessionStart`, `UserPromptSubmit` | Puts the block into the new chat |
| `handoff-check.mjs` | `Stop` | The plain block; the running count for the status line |
| `statusline.mjs` | your `statusLine` setting | One line of figures |
| `open-plans.mjs` | module, on a press | Lists, reads and orders the open plans of one `.task` folder. It loads `plans.ts`, so it needs Node.js 22.18 or newer |
| `top-code.mjs` | module, at the first plan of a project | The plan codes a `.task` folder holds, when the store has no counter for it |
| `guard.mjs`, `store-dir.mjs` | the scripts above | Input checks; where the store is |

`docs/` is the project's site, plain HTML with no build. `tests/site.node.mjs` checks its links, titles and sitemap. A new page
goes into `sitemap.xml` and the guide lists by hand; `social.png` is `brand/social.html` drawn at 1280 by 640. Its
pictures are screenshots of VS Code, taken anew when the row changes.

## Words used in the code

- **Bond**: the one plan file a chat works on, kept by session id. A prompt that names one plan makes it, or the chat's own
  write of a plan file.
- **Lease**: which chat drives a plan. It is written by compare-and-set only, has a token that never goes back, and expires
  after 30 idle minutes. Auto checks it again right before it sends.
- **Hand-over**: a record one chat leaves for the chat it starts. It is taken once, by a chat of the same folder that started
  after it, within 5 minutes.
- **Hold**: why Auto waits. Each has a text in `log.ts` that the row shows.

## Rules that keep it safe

- Model text alone never triggers an action. [AUTHORITY.md](AUTHORITY.md) lists every action and its trigger.
- Every value read back from the store, a hook or a file is checked against bounds. A bad value counts as none.
- Links are never followed for a `.task` folder or a plan file.
- No shell string is built from text: programs get argument lists, text goes through stdin or an environment variable.

## Constraints of the host

`claude plugin validate` reads the source without running it, which shapes the code:

- A helper in another file that takes `$` is a `function` declaration, not a const arrow.
- An atom that `read` or `update` names is a const of that same file. A shared value is declared again with the same key and
  the same initial value.
- A pane id in a `ui.render` matcher is written out, not imported.
