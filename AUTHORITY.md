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
| Start the board's helper | `board/board.mjs` | the person starts the launcher; it starts one helper on 127.0.0.1 and ::1, or replaces one that runs an older code, and opens its address with a ticket for the key, good for one use within two minutes | P | opt-in, runs until Windows ends |
| Start the board's helper again | `wakeBoard`, `board/board.mjs --again` | a session starts on Windows and the person has opened the board before (`board/key` is there); nothing starts without that file, no browser opens; a helper that runs is replaced only when it names a lower version | H | opt-in by the first start of the launcher |
| Make the board's page | `board/local.mjs`, `board/door.mjs`, `board/page.mjs` | a browser tab that holds the key, or the launcher's ticket for it, opens the address, never a site that embeds or reads it; it reads plans, chats and the time stamps of the transcripts and writes the cache and the hours under the user's config directory | P | no plan edits |
| Store pins, status and private notes | `board/local.mjs`, `board/personal.mjs` | personal edits, import, or recovery of those saved edits on page load, revision checked | P + T | no plan edits |
| Warn about lost connections or unsaved edits | `board/state.mjs`, `board/personal.mjs` | local helper checks and save results update the board and tab title, pending edits request a browser warning before leaving | P | no external notifications |
| Open a terminal or run a preset | `runTool`, board/local.mjs | a button press with a local page capability and a project from the launcher's directory list | P | fixed PowerShell commands only |
| Open a plan in VS Code | `runTool`, board/local.mjs | the same press, and a plain plan file that is in that project's `.task` | P | opens a file, sends nothing |
| Set the mode of a step | `setMode`, board/mode.mjs; `withMode`, plan.ts | the person's press of Do, Tell or Ask in the card of a step, with a local page capability, a project of the scan and a plain plan file in its `.task` (P); written only while exactly one open step or finding has the lines the page showed, no open sub-step has a mark of its own, and the file is the same just before the write as when it was read (T) | P + T | one mark in one box changes, nothing is sent and no key of the keyboard does it; Do or Tell on an `[ask]` step is the yes to it, Auto may send it from then on; no lease is asked, the mark is the person's; a write of another chat in the few ms between that look and the write would be lost |
| Start a chat on a plan | `runTool`, board/local.mjs | the same press on Continue in terminal; not offered while the board knows an open chat of the plan | P | one fixed sentence that names the file |
| Export JSON or CSV | `board/personal.mjs` | choose JSON in the Export menu for personal state or CSV for the filtered rows including private notes | P | local download only |
| Navigate or copy | `board/personal.mjs` | click a file, editor, session or clipboard control | P | nothing sent to a chat |
| Write the plan tree page | `writePage`, scripts/plan-tree.mjs | the program started with `--write`; it writes `plan-tree.md` in the named `.task` and replaces only a page it wrote itself | P + T | no plan edits |
| Delete closed plans | `sweep`, scripts/sweep-plans.mjs | the program started with `--delete <n>`, n the count its list just showed; only files of the named `.task` whose last text is committed, closed for 30 days, never a main plan or open work, never one a file of the project names or one with an open question; `--notes` adds old files with no box | P | one line of each goes to `closed-archive.md` first; commits nothing |
| Bind a chat to a plan file | `bindNamed`, bind.ts | a prompt naming one `.task` file, or a `/goal` text | P | ok |
| | `titledFile` (from `bindNamed`), bind.ts | a prompt with no `.task` file in it that names one chat by the title taskpass gave it: the count, the code and the stem (T) all fit one plan of this folder | P + T | ok |
| | `bindEdited`, bind.ts | the chat's own Edit/Write of an existing file in this folder's `.task` | T | ok |
| | `bindShell`, bind.ts | a Bash or PowerShell call of an unbound chat names `.task` plans and exactly one of them changed on disk while it ran; not one another chat drives | T | ok |
| | `pressFree`, auto.ts | the person's press of grey Auto; the plan is the one the chat's last handoff line named, or the one its last answer names if it changed since the chat started; not one another chat drives | P (whether) + M (which) + T | ok |
| | `pressFree` + `farPlans`, auto.ts, check.ts | the person's press of grey Auto, and the disk says this chat's own calls wrote exactly one plan with boxes in another project's `.task` (`watchFar`, bind.ts: it only keeps which); not one another chat drives, no link, no path to another machine. The write alone binds nothing | P (whether) + T (which) | ok |
| | `bindAsked`, check.ts | the person's press asked for a plan, and the answer names a file written after that press, or this chat wrote exactly one plan in another project after it | P (whether) + M (which) + T | ok |
| | `bindWritten`, bind.ts | the chat's own `handoff-write.mjs` call, for a file of its project's `.task` (not of the folder it stands in) | T | ok |
| | `takeHandover` (session start), auto.ts | a fresh hand-over taskpass stored for this folder | H + T | ok |
| | `saveBlock`, handoff.ts | the turn-end handoff line of an unbound chat, existing file | M | ok: neither bound nor saved, one toast |
| | `saveBlock` + `isOver`, handoff.ts | the line names a new file taskpass asked for past the threshold (`OVER_NEW_TEXT`) | H + M | ok: taskpass asked, the file is new |
| Put the number into a new plan's name | `numbered`, number.ts | the chat's own Write of a file that is not there yet, in this project's `.task`, whose name has a `_` in the number's place or a number another plan of the repo has, or whose plan name has letters with accents, which are written plain; the path of that one Write changes, no file is renamed and none that is there is written over | T | ok: one compare-and-set per number; none known, none given; a second plan of a branch keeps its name, the chat is told; with no main plan in the repo the note says so and offers one, once per repo, and makes none |
| | `saveBlock`, handoff.ts | the new file taskpass asked for past the threshold, named with a `_` in the turn-end line | H + M | ok: the same count; no file is renamed |
| Rename the chat | `putTitle`, bind.ts | follows a bind; never over a title taskpass did not set | as the bind | inherits the bind's row |
| Save a HANDOFF block | `saveBlock`, handoff.ts | turn-end handoff line of the bound file | M (content) + T (bond) | ok: the lease is checked |
| | | turn-end line naming another file than the bond | M (content) + T (bond) | archive-append there, bond kept; not saved when another chat holds that file's live lease |
| Supersede (replace) a block | `saveBlock --supersede`, handoff.ts | line names the chat's own bound file | T | ok: the lease token is checked |
| Send an answer back once for its word, `Auto: go` or `Auto: wait` | `wordAsk`, auto.ts | Auto on for the plan, or a press that waits for one (P); the answer has no word and no question for the person (M absence); not on a stop that already came from a hook (H) | P + H | ok: one short turn, nothing is sent as a prompt |
| Send the next step (Auto) | `carryOn`, auto.ts | Auto on for the file (P), open box on disk that is neither on hold nor marked `[ask]`, in a plan whose `Blocked-by:` line names no plan with an open step (T), idle, under threshold, no cron (H), the answer ends on `Auto: go` (M) and has no question line (M absence); the answer's Next (M) gives the words, the file's box order (T) the step: a Next that starts with a later, held or `[ask]` step, or carries that mark itself, is not sent; one send per turn end, and none while the prompt it sent before is still queued behind one of the person (H); that queued prompt is blocked when the answer to the person ended on a question (M, which only stops it); none after the answer to a prompt of the person (P) ends on `Auto: wait` (M, which only stops it), until they write again or press Auto (P); a press on an idle chat stands for go (P). The renewal, the plan check and the ask at the plan's end wait there too | P + T + H | ok: the lease is checked; an answer with no word sends nothing (M fail-closed); a question with no question sign that still says go is not seen |
| Ask for the plan check | `sendCheck` (from `carryOn`), auto.ts | the person's press of Auto on (P) in a chat that has answered (H), once until their next prompt, and not where the turn after that prompt changed the plan and left one the code reads (T): the step goes at once; then the guards of a step: under threshold, idle, no cron (H), no question line (M absence) | P + H | ok: the lease is checked; the prompt asks for edits of the plan file alone, and no step is in it |
| Ask for unwritten defects at the plan's end, or where every open step is on hold | `askEnd` (from `carryOn`), auto.ts | Auto on (P), at least one step closed and every other closed or on hold on disk (T), idle, no cron (H), no question line (M absence), once per chat: at the end until the person's next prompt, on hold until another step closes | P + T + H | ok: the lease is checked; the prompt asks for edits of the plan file alone, and what it adds goes out as a finding by the guards of a step |
| Ask for a plan file | `askPlan`, auto.ts | the person's press of Auto in a chat with no plan file that has answered, same guards | P + H | ok |
| Change a setting or open a pane from the terminal's corner | `pressCorner`, corner.tsx | a click in the corner, posted by its own module: one word of a fixed list (steps, Auto, its limit, threshold, mode). ✓ and Save handoff speak for the person and stay Buttons on the row | P | ok |
| Change a setting or open a pane by `/taskpass` | `runWords`, command.ts | the command typed by the person (`command.run` with a person's origin; one a plugin runs does nothing): one of a fixed list of words, `auto on`, `auto off`, `limit <n>`, `threshold <n>`, `accept on`, `accept off`, `on`, `off`, `plan`, `sound`, `help`. Each does what its button does, under the guards of that button's row; ✓ and Save handoff have no word | P | ok: no text goes to Claude, the answer is a toast |
| Turn Auto on for the plan that ask brought | `judgeCheck`, check.ts | that same press (P), the turn ended with no question, and the code reads a bound plan file (T); one it cannot read holds and sends nothing | P + T | ok: the steps go by the guards of a step |
| Accept a question (Auto) | `carryOn`, auto.ts | every question tagged `[reversible]` and none under the person's sign (M) and the person's Accept opt-in per file (P); no prod word | P + M | ok while opt-in; a mis-tag by the model is accepted; the lease is checked |
| Accept a question (button) | `approve`, send.ts | the person's press of [✓] | P | ok |
| Renew: `/clear` or new tab (in a terminal a `/clear` alone) | `handOver`, `actAuto`, auto.ts | Auto on (P), past threshold, idle, no cron or detached process (H), fresh block (T) | P + T + H | ok: the lease is checked |
| Renew with a box from the file alone | `handOver`, auto.ts | All renewal guards, a fresh plain Stop block missing Next with a runnable finding, or a Next matching both the answer and the first runnable step while the block names only step IDs that are explicitly held or marked `[ask]`. No visible question or prod step. The held decisions remain unanswered | P + T + H + M | ok |
| Retry after a terminal draft | `waitDraft`, auto.ts | Same idle session, unchanged plan, no intervening prompt, empty input. Recheck the renewal guards before clearing | P + H + T | ok |
| Look again when the plan's number is raised | `setLimit`, `waitNewDay`, auto.ts | the person's press or word that picks the number (P), in a chat with Auto on that the day limit holds (H), no prompt since; one raised in another window is read at the next look at the clock (T). It only looks: the guards of a renewal follow | P + H + T | ok |
| Decide once more after a reload | `rearm`, auto.ts | Auto on (P); this plugin starts again in a chat it was at work in (H), that chat is idle, its last turn ended with an answer and its plan did not go on in a tab (H). Never in a chat opened anew | P + H | ok: the guards of a step or a renewal follow, and a question, a stop or a wait still holds |
| Open an empty chat tab | openChat, platform.ts | a renewal or the person’s New chat press | P + H | No seed, plan or settings in the URL or store. The person names the file. |
| Take a delayed automatic clear | `takeHandover`, auto.ts | Only the immediate successor of the sending session, same folder and unspent record, up to 30 minutes. After five minutes the original worker must still remember the same send, the plan and Auto must match, and no prompt or draft may intervene. No renewed expiry for tabs or answers. | P + H + T | ok |
| Send the hand-over seed | takeOver, auto.ts | local pending clear, same sender, pinned successor ID, exact versioned record, no intervening prompt and a final identity check before each send, fill or goal | H + T | Never on startup, reload, tab or refused clear. |
| Ask for the handoff block | [Save handoff], ui.tsx | the person's press | P | ok |
| Put `/goal` in the prompt box | `fillGoal`, send.ts | the person's press of the grey [Goal] or of an open step in the Tasks window | P | ok: nothing is sent |
| Put `continue from .task/<name>.md` in the prompt box | `fillPlan`, plans-pane.tsx | the person's press of a plan in the Open plans window, with an empty prompt box; the name passes the plan file check | P | ok: nothing is sent |
| Put `note .task/<name>.md: …` in the prompt box | `fillNote`, plans-pane.tsx | the person's press of **note** on a plan in the Open plans window, with an empty prompt box; the name passes the plan file check | P | ok: nothing is sent |
| Write or take out a plan's `Note:` line | `writeNote`, note.ts | the person's own prompt, one line `note .task/<name>.md: …` (P); the name passes the plan file check, the file is a plain file under 2 MB in this project's `.task` and is the same just before the write as when it was read (T) | P + T | ok: the prompt is blocked, Claude sees nothing; no lease is asked, the line is the person's and the handoff block is not touched; a write of another chat in the few ms between that look and the write would be lost |
| `/goal clear` | `clearGoal`, send.ts | the person's press of the blue [Goal] | P | ok |
| `/clear` for [Clear & answer] | `answerFresh`, auto.ts | the person's press, idle, no cron, empty prompt box | P + H | ok |
| Delete the stored records of a chat that is gone | `sweepChats` (session start), store.ts | no record of that chat has a time of the last 14 days, never this chat's; each delete only if the record is as it was read; 40 chats an hour at most | H | ok: taskpass's own store, no file of the project |

Modes of a step: `[do]`, `[tell]` and `[ask]` in a box. They only hold back, none is a trigger.
- `[ask]` is read as a hold, whatever else the box says: Auto skips the step and all that is in it. `[do]`, `[tell]` and no mark
  go by the guards above; `[tell]` is a word to Claude, no code checks that it told.
- A mark says what taskpass sends, not what a tool of the chat may do: that is up to the permission settings.

`Blocked-by:` in the head of a plan only holds back too. While a plan it names has an open step, is not found, or cannot be checked, or the
line cannot be read, every open step and finding of the plan is on hold: Auto sends none and renews no chat for it.

Open points:
- The chat that works on a plan can write its file, so it can take an `[ask]`, a hold or a `Blocked-by:` line out. Its rules forbid it, no code stops it.
- A question about an `[ask]` step that the model tags `[reversible]` is accepted like any other when Accept is on.
- A model that asks without the question sign, or answers a stop, and still writes `Auto: go` lets Auto go on. An answer with no word does not.
- An accepted question is written into the plan as a decision by the chat that asked it, even a chat that should not drive the
  plan. The lease closes this.
