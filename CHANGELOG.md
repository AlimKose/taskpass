# Changelog

All notable changes to this project are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.2.1] - 2026-12-23

### Changed

- A ticked Accept is one button again, not a tick with the word beside it. With `font_patch` its text is green.
- `font_patch` runs again at a turn end, at most once each 10 minutes: an extension update is patched before the restart that loads it.
  A toast says when to reload the window.
- A new tab that did not take its hand-over within five minutes is opened once more by the chat that sent it; only if the second one
  takes nothing either are you told.
- With **Clear** picked, a renewal that opens a new tab says why, in a message and on the hover row of **Auto**: a command that may have
  left a process running and how long ago it ran, a `/loop` or wake-up, a draft in the prompt box, or a file with no steps.
- When a press of Auto sends the plan check, a message says that Claude compares the plan first and that Auto then works its open steps
  and findings, those the check adds too.
- At the limit of 50 new chats a day over all projects Auto stays on and waits: the chat renews by itself when the UTC day changes. Before,
  Auto went off in each chat that met the limit. A plan's own limit still turns it off.
- The site and the README show VS Code itself in place of drawings; the start page and the four guides are written anew.

### Fixed

- `font_patch` did nothing on Claude Code 2.1.357: a chat does not know its window yet when it starts. taskpass now asks again.
- `font_patch` on 2.1.357: lit buttons kept their fill, dim ones their grey text, the row's frame lost its upper corners, and a prompt
  taskpass sent showed Claude Code's own words around it.
- A new tab that never took its hand-over went unnoticed when the chat that sent it was closed or VS Code was reloaded in those five
  minutes. The next chat that ends a turn or starts now says so, with the line to type.
- Auto stood still when the answer's Next named its step with no comma or colon after the number and carried prod only in a name, as in
  "14b through the prod-ops agent". The same for a step with no number, known by its title or a code name. The step goes
  out in the words of the plan's box. A bare prod or a deploy still waits.
- Files a chat changes with the PowerShell tool are its own now, as those of a Bash call are: a renewal names them to the next chat.
  A `Start-Process` nobody waits for counts as a detached process there, so Auto opens a new tab instead of clearing.
- taskpass's store kept three records of every chat for good, and each read of the store takes longer with its size. Those of a chat that
  left no trace for 14 days now go, a few at each start of a chat.
- Chats that start at the same time could read an extension file while another was writing it. Files are now swapped in whole.

## [0.2.0] - 2026-12-23

### Added

- Option `person_mark`, by default `❓`: the sign of a question only the person can answer. Accept never takes it, whatever its tag.
- With taskpass on, a chat with no plan is told once to write work of more than one step as a plan file Auto can run. The rules for
  the plan's form and order, both question signs, a suggestion with each question and the next-step line are in the system prompt.
- A chat's plan file that lists its work with no `- [ ]` box: Claude is told the form once per file, right after writing it, and with Auto on
  the row says that this is why nothing is sent.
- Turning Auto on in a chat that has answered first has the chat compare its plan file with the conversation: work agreed and never
  written, order, checks and defects. It changes only that file; the first step goes out after it.
- A press of Auto in a chat bound to no plan takes the plan its last handoff line named, or the one its last answer names if that file
  changed during the chat. With none, Claude is asked to write one, and Auto starts by itself once taskpass can read it as a plan.
- The row shows that check in place of the Auto button: red, yellow while Claude works on the plan, three green flashes when it is ready.
  The × beside it turns Auto off.
- An open box that leaves the plan file during a turn with no `[x]`, no hold and no move: the row says so and Claude is told its text on
  the next prompt, also in the chat that renews this one. A reworded, split or merged box is matched by its number or words.
- Past the threshold Claude is asked to bring the plan file up to date in the same answer as the handoff. When files or HEAD changed and
  the plan did not, the first prompt of the next chat says so and asks it to compare the boxes with `git log`.
- When the last step closes, Auto asks the chat once for defects it met and never wrote down; what it adds under `## Findings` is worked
  like any finding, then Auto stops. It asks the same once when every step left is on hold, and again only after another step
  closed. When only findings on hold are left, the row and one toast give their count and first reason. With Auto off, closing the last step says how many findings are open.
- **Open plans**, a button in the Tasks window: the plans of this project with an open step or finding, those that wait for your answer
  first. A click names the plan in the prompt box and sends nothing. The list is read on the click. It needs Node.js 22.18 or newer.

### Changed

- The mode is **On** or **Off**. A chat or project set to Always or Over before reads as On.
- A new logo, the letters TP with a check mark: on the row, the plugin icon, the site and the preview image.
- The row stands in groups: the figures, a box with the mode and the threshold, a box with Auto and all its settings, then the buttons.
  In VS Code the boxes have a thin grey frame, 3 px off what they hold.
- **Tasks** is always on the row while taskpass is on: `Tasks -` in a chat with no plan file, red when Auto cannot read the plan.
- The threshold is 300k conversation tokens by default, 250k before. A value you clicked stays.
- `h` is a plain figure. **Save handoff** takes its place past the threshold when the saved block is older than the last commit.
- The Tasks window shows the plan's heading, a progress bar, the current step, what comes next and what waits. Done steps and findings are
  closed until you click them.
- The descriptions of the plugin lead with what it is for: working through a long plan, across as many chats as it takes.
- `question_mark` is `❗` by default. `Question:` is still read as a question, whatever the options say.
- A `➡️ Next step:` line is read like `➡️ Next:`.
- The number on the Auto button limits both the new chats of a day and the steps sent with no prompt of yours. The steps had a limit of 20
  of their own that no button showed. The number is 20 by default, 5 before; one you picked stays. The hover row counts the steps.
- A ticked **Accept** is green. The mark of a turn's end is a ringing alarm clock, a striped ring before.
- The text of the plan check flashes once each 3 s, and its three green flashes take twice as long.
- **Tasks** is also red, with a flash each 3 s, when open boxes left the plan in the last turn or the plan file cannot be read.
- The plan check after a press of Auto also looks at the plan itself: does each open step still fit the code, stand in the right order
  and have a check that can fail, and is a step that needs you on hold. Before, it only compared the file with the chat.
- After a renewal with **New tab**, the Auto button of the chat left behind says **Auto: next chat**. It kept showing the switch as it was
  when the next chat opened, also after that chat had turned Auto off.

### Fixed

- Auto and a renewal keep the plan's order: when an answer's Next starts with a later step or one on hold, the first open step goes out.
- A step that only reads or edits a `.md` file whose name says prod or deploy, the plan itself included, no longer waits as a production step.
- A prompt you send right after an answer, while Auto is about to send the next step, no longer makes Auto send that step and every
  later one twice.
- When the answer to such a prompt ends on a question, the step Auto had already sent no longer runs before you answered.
- In a git worktree, a submodule, or with the plan in a subfolder of the repo, **New chat** never showed, **Save handoff** stayed after
  a save and Auto never moved to a fresh chat: the last commit was looked for only in a `.git` folder next to `.task`. With no git at
  all both buttons now go by this chat's last file change.
- The first plan bound in a project takes its code from every plan file of the `.task` folder, not from the 20 changed last, so no code
  is given twice there. The folder is read by a program of its own that is stopped after 10 s; without an answer the chat's title
  carries the file name alone and the next chat asks again.
- After a press of Auto while a turn was ending, the row could show Auto off while it was on, and the next press then turned it off.
- With **Clear** picked, a chat that ran commands side by side and waited for them no longer opens a new tab at its renewal:
  such jobs are over with the command. That holds for a bare `wait`, also under `set -e` when no other command ran in between, and for
  `wait $p` with the pid each job left in `p=$!`. A job nobody waits for, `nohup`, `setsid` and `disown` still open one.
- A renewal that broke off half way could leave a blank chat that said nothing. Now the fresh chat looks again up to three times when its
  store failed at the start; a hand-over it could not send waits in its prompt box; a cleared chat that took nothing is reported with the
  line to type, as a new tab was; when the store refuses the hand-over nothing is cleared and Auto tries once more after 30 s.
- A cleared chat that never took its hand-over no longer stops Auto for one answer in a chat of another plan, and the notice shown
  there names the folder and the line to type. A store that refuses the lease or the step count once or twice no longer stops a run.
- A step no longer waits as a production step when only the name of a folder or a role in Claude's Next starts with prod, as in
  `tools/prod-pending/list.mjs`: the same step goes out in the words of the plan. A bare prod, a deploy, a restart and the like still wait.
- A plan file that cannot be read for a moment, as when a script writes it anew, no longer unbinds its chat and stops Auto without a word.
  **Tasks** turns red; the chat lets go of the file once it is gone for more than a minute.
- A long finding cut to a line or two is no longer told as gone.
- Auto no longer clears a chat with a draft in the prompt box, it opens a new tab. A prompt you send while Auto writes the hand-over stops
  that renewal.
- A chat that wrote its plan file with a shell command or a script was not bound to it: no Tasks, no Auto, and its handoff was not saved.
  Now it is, when its command names the file and only that plan changed.
- With several subagents at work, each one that reported back played the turn-end sound and raised the ring. Now only the last one does, or
  one after which Claude asks you something.
- A plan named at the end of a sentence (`.task/login-page.md.`) is read as named.
- A next-step line under a question no longer hides the question from Auto.
- The plain block after a commit no longer looks at a setting that is not stored any more. A chat set to Off gets the block, as
  the README says: Off hides buttons and notes, and keeps the record.
- On Linux, two folders whose names differ in letter case only no longer share one lease, Auto switch and settings. A Linux folder
  with a capital letter in its path starts once with the default settings. Keys on Windows stay as they were.

## [0.1.0] - 2026-12-22

First public version.

### Added

- A row above the prompt: context and conversation tokens, handoff age, mode, threshold and running jobs.
- Handoff blocks in `.task/<name>.md`, written from one hidden line at the end of an answer, and given to the next chat.
- Auto, off by default: sends the plan's next step, and goes on in a new tab or a cleared chat past the threshold.
- Accept, off by default: lets Auto take the recommendation on questions tagged `[reversible]`.
- One driver chat per plan, so parallel chats do not write over each other.
- Panes for context use, tasks, sound and help.
- Options `question_mark` and `font_patch`, and an optional status line.

[0.2.1]: https://github.com/AlimKose/taskpass/releases/tag/v0.2.1
[0.2.0]: https://github.com/AlimKose/taskpass/releases/tag/v0.2.0
[0.1.0]: https://github.com/AlimKose/taskpass/releases/tag/v0.1.0
