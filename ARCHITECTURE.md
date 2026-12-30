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
   `.task/handoff-archive.md` and appends the new one. `classic.MessageDisplay` hides the line on screen while the answer streams, and a `ui.render` hook on `AssistantMessage` hides it when the answer is drawn anew from the stored message.
4. In the next chat, `scripts/handoff-inject.mjs` runs on `SessionStart` and `UserPromptSubmit`. It copies the block, goal and
   open steps of the named plan into the context, word for word.
5. If a commit landed that no block names, `scripts/handoff-check.mjs` writes a plain block at the end of the turn, with no
   model turn.

## Modules

`hooks/register.tsx` only wires events. Each file in `src/` imports only from the ones listed before it.

| Group | Files | Job |
| --- | --- | --- |
| Pure text | `legacy.mjs`, `names.mjs`, `plan-order.mjs`, `text.ts`, `plan.ts`, `gone.ts`, `block.ts`, `title.ts`, `plans.ts`, `waits.ts`, `tree.ts`, `tree-check.ts`, `sweep.ts` | Read plans, blocks, questions and titles; order the open plans; tell what a text waits for; draw and check the plan tree; pick the closed plans that may go. No engine calls |
| Records | `store.ts`, `place.ts`, `bind.ts`, `number.ts`, `handoff.ts` | Stored keys and their bounds, the project's folder, bond and lease, a new plan's number, saving a block |
| Actions | `platform.ts`, `cpu.ts`, `sound.ts`, `settings.ts`, `running.ts`, `own.ts`, `log.ts`, `check.ts`, `send.ts`, `auto.ts` | Windows and VS Code parts, the CPU of each chat, running jobs, this chat's own files, the plan check, Auto |
| Screen | `context.ts`, `icons.ts`, `plans-pane.tsx`, `ui.tsx`, `corner.tsx`, `command.ts` | The row, the panes, the corner of a terminal's status row and the words of `/taskpass` |
| Drawn apart | `corner-view.tsx` | Runs where the terminal draws, with no `$`: the corner's line and which part a click fell on |

`legacy.mjs` holds the Turkish words of the format used before the rename, so old plan files stay readable. No other shipped
file has them.

| Script | Started by | Job |
| --- | --- | --- |
| `handoff-write.mjs` | module, model | The only writer of handoff blocks |
| `handoff-inject.mjs` | `SessionStart`, `UserPromptSubmit` | Puts the block into the new chat |
| `handoff-check.mjs` | `Stop` | The plain block; the running count for the status line |
| `statusline.mjs` | your `statusLine` setting | One line of figures |
| `open-plans.mjs` | module, on a press | Lists, reads and orders the open plans of one `.task` folder. It loads `plans.ts`, so it needs Node.js 22.18 or newer |
| `blocked-by.mjs` | module, at each reading of a bound plan that has a `Blocked-by:` line and a free step | Which of the plans that line names still have an open step or are not there. It needs Node.js 22.18 or newer too |
| `plan-tree.mjs` | you, by hand | Prints the plan tree of one `.task` folder: the main plan (`s0·shop.md`, its `Goal:` line) and the goals of `goals.md`, the plans whose `Parent:` line hangs them under one, their computed state, what is open below each and what a `Blocked-by:` line waits for, and the open plans outside the tree. `--write` puts it in `plan-tree.md`; `--check` prints what is wrong instead: IDs and links, a plan whose name or link line is not read, waits for closed work or for a box that is not there, waits in a ring, findings with no owner, a written page older than the plans |
| `top-code.mjs` | module, at the first plan of a project | The plan codes a `.task` folder holds, when the store has no counter for it |
| `top-number.mjs` | module, at each new plan that asks for a number or has one | Git's common folder, the highest number of each branch and the plan that already has a number, from the file names and the list of closed plans in the `.task` folder of every worktree |
| `sweep-plans.mjs` | you, by hand | Lists the plans closed for 30 days whose text git has; `--delete <n>` deletes them and keeps a line of each in `closed-archive.md`. `--notes` adds old files with no box that nothing names. Never a main plan or open work. A closed plan that a file of the project names, or that has an open question, is listed apart with the reason and stays |
| `guard.mjs`, `store-dir.mjs` | the scripts above | Input checks; where the store is |

`docs/` is the project's site, plain HTML with no build. `tests/site.node.mjs` checks its links, titles and sitemap. A new page
goes into `sitemap.xml` and the guide lists by hand; `social.png` is `brand/social.html` drawn at 1280 by 640. Its
pictures are screenshots of VS Code, taken anew when the row changes.

## Words used in the code

- **Bond**: the one plan file a chat works on, kept by session id. A prompt that names one plan makes it, or the chat's own
  write of a plan file. A plan the chat wrote in another project's `.task` is only remembered; a press of Auto makes the bond
  (`other` in `Bond`), and then the Auto switch, the lease and the hand-over go by that project.
- **Lease**: which chat drives a plan. It is written by compare-and-set only, has a token that never goes back, and expires
  after 30 idle minutes. Auto checks it again right before it sends.
- **Hand-over** requires a pending clear in the same worker. The first clear event reserves the successor before any lookup.
  A second session event invalidates that request and its retries. The sender-specific record in the shared store must match
  and be consumed by version. The prompt and settings come from the worker. New tabs open empty.
  A queued Auto clear may wait up to 30 minutes. After 5 minutes it also checks that the plan has not changed.
  A turn that runs before it, as for the report of a background job, hands over its own answer at its Stop (`freshenClear`) and the time starts
  anew. An answer that ends on a question or on wait is put in the next chat's prompt box, not sent.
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
