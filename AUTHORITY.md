# Authority table

Which signal may trigger which side effect of taskpass. Every new path that acts must add its row here first; code review
checks the path against this table. The code column names the function and its file in `src/`.

Signal kinds:
- **P** person: a prompt the person typed, a press of a button, the person's own `/rename`.
- **T** tool effect: what the chat's own tools did to disk or git (an Edit/Write of a `.task` file, a `handoff-write.mjs`
  call, HEAD, the file's boxes as read from disk).
- **H** host state: engine or VS Code events and values (turn end, session start, context size, running tasks, crons).
- **M** model text: words of the answer (the handoff line, the ➡️ line, question lines and their tags).

Rule (OWASP Top 10 for LLM Applications 2025, LLM05 and LLM06): **M alone never triggers a side
effect.** M may choose the content of an act that P, T or H already allowed (which step text to send), never whether
to act. A path that breaks the rule is a bug.

| Side effect | Code | Allowed triggers today | Kind | Status |
|---|---|---|---|---|
| Bind a chat to a plan file | `bindNamed`, bind.ts | a prompt naming one `.task` file, or a `/goal` text | P | ok |
| | `bindEdited`, bind.ts | the chat's own Edit/Write of an existing file in this folder's `.task` | T | ok |
| | `bindShell`, bind.ts | a Bash or PowerShell call of an unbound chat names `.task` plans and exactly one of them changed on disk while it ran; not one another chat drives | T | ok |
| | `pressFree`, auto.ts | the person's press of grey Auto; the plan is the one the chat's last handoff line named, or the one its last answer names if it changed since the chat started; not one another chat drives | P (whether) + M (which) + T | ok |
| | `bindAsked`, check.ts | the person's press asked for a plan, and the answer names a file written after that press | P (whether) + M (which) + T | ok |
| | `bindWritten`, bind.ts | the chat's own `handoff-write.mjs` call, for a file of its project's `.task` (not of the folder it stands in) | T | ok |
| | `takeHandover` (session start), auto.ts | a fresh hand-over taskpass stored for this folder | H + T | ok |
| | `saveBlock`, handoff.ts | the turn-end handoff line of an unbound chat, existing file | M | ok: neither bound nor saved, one toast |
| | `saveBlock` + `isOver`, handoff.ts | the line names a new file taskpass asked for past the threshold (`OVER_NEW_TEXT`) | H + M | ok: taskpass asked, the file is new |
| Rename the chat | `putTitle`, bind.ts | follows a bind; never over a title taskpass did not set | as the bind | inherits the bind's row |
| Save a HANDOFF block | `saveBlock`, handoff.ts | turn-end handoff line of the bound file | M (content) + T (bond) | ok: the lease is checked |
| | | turn-end line naming another file than the bond | M (content) + T (bond) | archive-append there, bond kept; not saved when another chat holds that file's live lease |
| Supersede (replace) a block | `saveBlock --supersede`, handoff.ts | line names the chat's own bound file | T | ok: the lease token is checked |
| Send the next step (Auto) | `carryOn`, auto.ts | Auto on for the file (P), open box on disk (T), idle, under threshold, no cron (H), no question line (M absence); the answer's Next (M) gives the words, the file's box order (T) the step: a Next that starts with a later or held step is not sent; one send per turn end, and none while the prompt it sent before is still queued behind one of the person (H); that queued prompt is blocked when the answer to the person ended on a question (M, which only stops it) | P + T + H | ok: the lease is checked; a question with no question is not seen (M fail-open) |
| Ask for the plan check | `sendCheck` (from `carryOn`), auto.ts | the person's press of Auto on (P) in a chat that has answered (H), once until their next prompt; then the guards of a step: under threshold, idle, no cron (H), no question line (M absence) | P + H | ok: the lease is checked; the prompt asks for edits of the plan file alone, and no step is in it |
| Ask for unwritten defects at the plan's end, or where every open step is on hold | `askEnd` (from `carryOn`), auto.ts | Auto on (P), at least one step closed and every other closed or on hold on disk (T), idle, no cron (H), no question line (M absence), once per chat: at the end until the person's next prompt, on hold until another step closes | P + T + H | ok: the lease is checked; the prompt asks for edits of the plan file alone, and what it adds goes out as a finding by the guards of a step |
| Ask for a plan file | `askPlan`, auto.ts | the person's press of Auto in a chat with no plan file that has answered, same guards | P + H | ok |
| Turn Auto on for the plan that ask brought | `judgeCheck`, check.ts | that same press (P), the turn ended with no question, and the code reads a bound plan file (T); one it cannot read holds and sends nothing | P + T | ok: the steps go by the guards of a step |
| Accept a question (Auto) | `carryOn`, auto.ts | every question tagged `[reversible]` and none under the person's sign (M) and the person's Accept opt-in per file (P); no prod word | P + M | ok while opt-in; a mis-tag by the model is accepted; the lease is checked |
| Accept a question (button) | `approve`, send.ts | the person's press of [✓] | P | ok |
| Renew: `/clear` or new tab | `handOver`, `actAuto`, auto.ts | Auto on (P), past threshold, idle, no cron or detached process (H), fresh block (T) | P + T + H | ok: the lease is checked |
| Open a chat tab | `openChat`, platform.ts | a renewal above, or the person's [New chat] | P + H | ok: the lease is checked when Auto opened it |
| Send the hand-over seed | `takeHandover` (session start), auto.ts | a fresh hand-over for this folder and a chat that started after it | H + T | ok |
| Ask for the handoff block | [Save handoff], ui.tsx | the person's press | P | ok |
| Put `/goal` in the prompt box | `fillGoal`, send.ts | the person's press of the grey [Goal] or of an open step in the Tasks window | P | ok: nothing is sent |
| Put `continue from .task/<name>.md` in the prompt box | `fillPlan`, plans-pane.tsx | the person's press of a plan in the Open plans window, with an empty prompt box; the name passes the plan file check | P | ok: nothing is sent |
| `/goal clear` | `clearGoal`, send.ts | the person's press of the blue [Goal] | P | ok |
| `/clear` for [Clear & answer] | `answerFresh`, auto.ts | the person's press, idle, no cron, empty prompt box | P + H | ok |
| Delete the stored records of a chat that is gone | `sweepChats` (session start), store.ts | no record of that chat has a time of the last 14 days, never this chat's; each delete only if the record is as it was read; 40 chats an hour at most | H | ok: taskpass's own store, no file of the project |

Open points:
- `carryOn` treats "no question line" as "no question": a model that asks without the question sign lets Auto go on (fail-open on M).
- An accepted question is written into the plan as a decision by the chat that asked it, even a chat that should not drive the
  plan. The lease closes this.
