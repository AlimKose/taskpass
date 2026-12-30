# Changelog

All notable changes to this project are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- `/taskpass cpu on` shows on each chat's row how much of the machine's CPU that chat and all it started takes, `cpu off` hides it. Point at it for
  its memory and its processes. One look at the process list each 30 seconds serves all open chats. It is off until you type it, and works on
  Windows only.
- A mark in a plan's box says how you want that step done. `[ask]`: Auto never sends it and goes on with the next free step. `[tell]`: Auto sends it
  and Claude is told to say what it did. `[do]`, or no mark, is as before. The board's first page lists the `[ask]` steps under Decisions.
- The board's first page has four rows, Do, Tell, Ask and On hold, that count all open steps by their mode and list them. In the card of a
  step you set its mode with a press, and the board writes the mark into the plan. A step that changed meanwhile is left alone.
- The board has a page **Plans**: what is due and what waits for you over a tree of all open plans, the chosen plan as its own text, and beside it the
  chosen step.
- A chat that was writing when the board read it has a mark of nine blue squares that twinkle: on the first page, on Work and in the plan window.
  **Pause motion** in the bar below stops them, and they stand still where the system asks for less motion.

### Changed

- The number beside Auto counts all Auto did for the plan in the last 24 hours: steps sent, chats cleared or opened, questions accepted. The limit
  reads the same number, also for steps: at the limit Auto stays on and waits, and goes on as older acts pass 24 hours or once you raise the
  number. Until now the row showed the larger of two counts, one of which began again at each prompt of yours and the other at the new UTC day, and
  a run that sent as many steps as the limit turned Auto off. A plan may now reach its limit sooner than before.
- With every step closed or on hold, Auto works at most 3 findings in a row, then waits: `HOLD: findings`. Your next prompt lets 3 more go,
  `/taskpass findings on` lets all findings of that plan go. taskpass counts what it sends, also across a `/clear`; a step sent between starts the
  count over. Until now one finding brought the next with no end: in one plan 15 of 19 closed in a day did not serve its goal. That 3 is the right
  number was not measured.
- Claude is told to put a finding that does not serve the plan's `Goal:` line on hold as `off goal`, and, when Auto asks for unwritten defects, to give
  agreed work that has no box a step. How often Claude does so was not measured.
- While Auto is on but waits, the row says **HOLD** and for what in a word or two, such as `HOLD: question` or `HOLD: draft`, where it said AUTO.
  In VS Code the button says the same. AUTO is back as soon as it goes on. Where every open step is on hold and the first one waits for a day, the
  row names it: `HOLD: until 4 Jan`, and `HOLD: due 4 Jan` from that day on, since you lift a hold yourself. With no day it says `HOLD: plan`.
- On the Work page what the plan says of itself stands as a badge beside **Open**: **Done**, **Waiting prod**, **Next 10 Jan**, **Due today**. It was red text
  at the start of the next step, and a closed plan said only "No open steps".
- **Status** on the Work page has five words where it had fourteen: In progress, In review, Blocked, On hold, Done. A mark set before stays on disk and
  reads as one of them. An older version of the board cannot read a file that holds In review.
- The pop-up of a day on the first page no longer stays at the top left of another page after the browser's Back.
- The whole board has one quiet look, light or dark: white panels on a gray ground, black and gray text, colour only where it says a state. One menu bar at the top of every page leads to Now, Plans, Hours, Work and the
  plan map, with Export, Import and the look beside them, and a status bar below says what is due, what waits for you and whether your edits are
  saved. The plan map is a page between the two bars too, no longer a window over all of it. The first page opens on
  you with your projects around, a press on one lists its steps, and on Hours that circle stands at the left of the heat map. The pictures behind the pages and the radar of the Work page are gone; the project list there filters the same rows.
- One meaning has one colour on every page of the board: amber waits for you, green goes on without you, blue is a chat that writes, gray is on hold,
  red is late, blocked or ships. On the plan map a dot that waits for you has a question mark too, one on hold is hollow, and a dot you select keeps its colour. The status
  on the Work page is a coloured word on a light tint, and the hours go through one blue.
- The first page lists its steps in one panel, a step on one line with its plan beside it. A long title is cut there and whole in the card.
- Buttons, lists, tabs and search fields have the same sizes on every page. **Continue in terminal** is the main button in the details and on the
  map, as on the first page. The details show the open question and the next step first.
- On the Work page the head of the table stays in sight while you scroll, and a long next step has two lines.

### Fixed

- The row says `HOLD: your stop` only when you said stop. When Claude itself ended its answer to you on wait, it says `HOLD: Claude's wait`; until
  now both read as your stop. Claude is also told that a full context is no reason to wait, since Auto goes on in a fresh one by itself. How often
  it still waits was not measured.
- A chat that waits out the ten minutes between two renewals renews also when another chat commits in the same repository meanwhile. Until now
  that commit made its handoff look old, and Auto stood still.
- Auto stood still when an answer named its next step and then, in a later clause, a step on hold together with the word prod ("step 16: the red
  test first; with the prod go step 15"). The plan's own box of the next step is sent now. Prod in any other clause still waits for you.
- Auto goes on after a `/clear` that a background job's report got in front of. That turn's own answer and next step are handed over. Until now
  the new chat got the older answer, stood empty with nothing on record, or Auto went off. If that turn ends on a question or on wait, the new
  chat has it in its prompt box, not sent.
- A draft in the prompt box of a terminal no longer holds Auto past its own end: after ten minutes it is looked at each 5 minutes for 12 hours. Until
  now Auto gave up after ten minutes and needed `/reload-plugins`.
- A hand-over that a cleared chat could not take is on record as well as in a toast.
- A plan that waits for another one by its `Blocked-by:` line shows no next step any more, but what it waits for: in the Open plans window, in
  the Tasks pane, where it has no red dot, and on the board. Auto sent none of its steps before either.
- When no step of a plan is free, the board says what the plan waits for. Until now it showed the reason of the hold, such as `a key`, as the next
  step, on the Work page, in the details and in the CSV.
- The board reads a day with no year, such as `from 30 December`, where the plan waits for it. Its year is the one nearest to the last change
  of the plan. A day that is only named, such as `asked 3 May`, still gives nothing.
- Auto obeys the `Blocked-by:` line of a plan: it sends no step while a plan named there has an open step, and says which one. Until now only
  the plan tree showed the line. An ID no plan has, or a line that cannot be read, holds the plan too. The look needs Node.js 22.18 or newer.
- A step stays on hold also when its reason breaks the form: over 80 characters, with brackets in it, or empty. Until now such a marker was read
  as no hold, and Auto sent a step you had put off. A long reason is shown cut.
- A chat that waits because its plan opened as many new chats today as its number allows goes on a few seconds after you raise the number,
  with **+**, in the corner of a terminal or with `/taskpass limit`. Until now it stood still until the UTC day changed. Raised in another
  window, it goes on within about 30 minutes.
- A pasted answer that names a handoff archive (`.task/handoff-archive.md`) beside its one plan binds the new chat to that plan. Until now the
  archive counted as a second plan, the chat stayed unbound, and its handoff ended in "not saved: this chat is not bound".
- After `/clear` on a busy machine the next chat can drive the same plan at once. Claude Code gives a chat 1.5 seconds to end; when that was
  too short, the plan counted as driven by the cleared chat for up to 30 minutes. A chat told to continue a plan its folder does not hold, or
  one whose plan file is gone, no longer keeps that plan either.

## [0.4.3] - 2026-12-28

### Fixed

- In a folder with no git repository the handoff is saved, under the title `no-commit`. Until now each turn ended with "handoff not saved" and the
  first lines of a Node.js error. Only `--commit` needs a repository, and says so in one line.
- A new plan whose name has letters such as `ı`, `ş` or `é` gets its number like any other: `se_·farkı.md` is made as `se2·farki.md`, and the chat
  hears the name. Until now it kept its `_`, with no word, and no part of taskpass read the file. Files that are there keep their names.

## [0.4.2] - 2026-12-28

### Added

- The README opens with a film of 30 seconds, from the board to the last step of a plan in VS Code.

### Fixed

- The board's bookmark no longer goes dead. Its helper ended after eight idle hours and with a restart of Windows, and the browser then said only
  that it cannot connect. Now it stays until Windows ends, and a new session of Claude Code starts it again, without opening a browser and
  only if you have opened the board before. `board/README.md` says how to turn that off.

## [0.4.1] - 2026-12-28

### Security

- The board gives its page only to a browser that shows its key. Until now any program on the computer, also one of another user, that asked for
  the address as a browser does got the page, with your plans and the key to open a terminal in it. After the update run `board.cmd` once: it
  hands the key to your browser, and a bookmark works again from then on.
- `board.cmd` and an open tab send the key only to a helper that proved it has it. Until now another program that held the port got it. The helper also holds
  the port on `::1`, where a browser may look for `localhost`.
- In the board's CSV a text such as `a;=1+1` no longer becomes a formula where Excel splits at semicolons, as it does in many regions.

## [0.4.0] - 2026-12-28

### Added

- A film of the example on the website: a real run in VS Code with Auto and Clear, in 29 seconds.
- `/taskpass threshold 50` sets the threshold by typing: 50, 100, 150, 200, 250, 300 or 400, in thousands of tokens. A terminal outside
  fullscreen had no way to set it.

### Fixed

- A finished plan no longer counts one step too many, as in `Tasks 3/4`, when the last handoff says in words that nothing is left. Claude is
  told to write `-` there, and the plain sentences for it are read as that. A Next that names more work still counts as one open step.
- A finished plan no longer reads `Tasks 3/4` for the seconds between the tick of its last box and the end of that answer: the handoff on
  disk still named the step just ticked.
- The plan map of the board finds a plan by the name of any of its chats too, the name the Work list shows. Until now it read only the
  names of plans and their files.
- A search on the plan map with no hit says so. It left an empty tree before.
- The plan map says how many plans with open work it does not show because they have no `Parent:` line, in a project with no branches named.
- `plan-tree.mjs --check` reads a number in a hold's reason as a step only beside the word, as in `step 5`. `until the repo has 5 stars` was noted as
  a wait for closed work, and `step 5 plus 7 days` was not when a step 7 was open.

## [0.3.0] - 2026-12-27

### Added

- A board for Windows, in `board/`: a local page at `http://localhost:4747/` with the open plans of all projects under Documents, the ones that
  wait for you, a map of each project's plans, and the hours each project took. Pins, statuses and private notes are kept on your disk.
- The rules Claude gets for plans say three things more: a plan has the fewest steps that meet the goal, a step that waits for a box of
  another plan says so as `(on hold: after <plan> <id>)`, and work for another plan is put there as a box in the same turn. The other
  rules got shorter, the whole stays within 4,500 characters.
- `scripts/plan-tree.mjs` prints the plans of a `.task` folder as a tree: goals from `goals.md`, plans under them by a `Parent:` line,
  and for each its computed state, open findings, next step and what a `Blocked-by:` line waits for. A plan whose parent is missing
  or loops is listed with the reason. `--write` keeps the page in `plan-tree.md`.
  Under each branch it says what is open below it, over all levels: plans, boxes that can go on, boxes on hold and plans that wait for an
  answer. The main plan and each goal have the sum. Open plans outside the tree have a list of their own at the end, which in a project with
  neither a main plan nor goals holds every open plan.
  `--check` lists what is wrong with the plans and ends with exit 3: a double ID, a missing parent, a loop, a wait for closed work, open
  findings nobody owns, a page older than the plans. A plan with no `Parent:` line is only noted. It also names a plan whose file name
  no part of taskpass reads, a link line below the first `##` section, and plans that wait for each other.
  A box that waits for one box of another plan says so as `(on hold: after s4 F-149)`; `--check` names such a wait when that plan or box is
  not there, is there twice or is closed, and boxes that wait for each other. A hold in other words that seems to name closed work is a note.
- A plan's file name may have a middle dot (U+00B7), as in `s36·local·sweep.md`. It is also read as git escapes it, `\302\267`.
- New plans are numbered. A chat writes `.task/s_·local.md`, or `sr_·local.md` under the branch plan `sr·repricer.md`, and the file is made as
  `s37·local.md` or `sr12·local.md`: the first letter of the project's folder, the letters of the branch and its next number, 1 to 999. All
  worktrees of a repo on one machine share the count, and the names in their `.task` folders are read each time. With no number known the
  file keeps its `_` and the chat is told. The plan taskpass makes from the handoff line of a chat with no plan
  is numbered too. Two machines do not know of each other until their plans meet in git.
- One number is one plan. A chat that writes `s12·two.md` itself with the Write tool, while `s12·one.md` is in a `.task` folder of the repo, gets
  the next free number and hears both names. A second plan of a branch, or a second main plan, keeps its name and the chat is told.
- `scripts/sweep-plans.mjs --dir <project>/.task` lists the plans that closed 30 days ago; `--delete <n>`, with the count it showed, deletes them.
  Main plans, open work and what open work needs stay, and so does every text git does not have. A closed plan that a file of the
  project names, or that has an open question, stays too and is listed apart with the reason. `--notes` adds old files with no box. A line of
  each deleted file stays in `.task/closed-archive.md`, with a commit that has its text; its number is not given again. It commits nothing.
- A numbered plan and its chats have one name: the chats of `s37·local.md` are `s37·local·1`, `s37·local·2`. The name is 4 to 20 characters
  before `.md`, its number in them; a longer one is cut at a word when the number is given. Such a plan gets no `Code:` line. Plans
  with an old name keep their code and their title form.
- The plan tree has a root: the main plan, `s0.md` or `s0·shop.md`, whose `Goal:` line is the aim. A new plan is known in the tree by the
  front of its name, `s36`, `sr12`, a branch plan by `sr`, with no `ID:` line, and one with no `Parent:` line is said. `goals.md` is still read.
- In a terminal taskpass stands at the right end of the status row, under the prompt, in one line:
  `106/125 AUTO 7/100 164k/250k 3█`. The plan's step count, Auto and its limit, the conversation against the threshold,
  and what runs: the number of commands, subagents and workflows with a block cursor that blinks once a second, so a glance says the
  chat works and you wait. It stands still with less motion asked or the window out of focus. AUTO is green while on, yellow while
  it waits for you, and `auto off` is red. In fullscreen a click acts: on the count it opens Open plans, on AUTO it turns Auto on and
  off, on a number it steps the limit or the threshold. In a narrow window parts drop out from the right, AUTO last. Your own status
  line stays at the left and is cut where the two would meet. Above the prompt there is only ✓ or Save handoff, when one is due.
- `/taskpass` does by typing what the buttons do, at any width, also outside fullscreen and while Claude works: `auto on`, `auto off`,
  `limit 5` to `100`, `accept on`, `accept off`, `on`, `off`, `plan`, `sound`, `help`. The answer is a short message on the screen;
  nothing of it is sent to Claude.
- Auto goes on past the threshold in a terminal: it clears the chat and goes on with the next step. A terminal has no tab to open, so
  a draft, a `/loop` or a process left running holds it, with the reason on the screen.
- The limit and Accept of a plan are on top of the help pane in a terminal.
- A click on the step count opens Open plans in a terminal under 144 columns too: Claude Code does not place the window there, so its
  content stands above the prompt until × or a second click.
- Open plans names the chat that holds each plan, by the title taskpass gave it, and marks it `live` while that chat renewed its hold
  in the last 30 minutes. A plan nobody holds now still names the chat that worked it last.
- A plan can carry a note of its own: a line `Note: 2026-12-27 · wait for the supplier` above the first `##` heading of its file. Open
  plans shows it under the plan, and from that day on the plan says `due` and stands with the ones that wait for you. The day is
  optional, and it is the day of your own clock.
- Auto works a plan of another project. A chat that started in one folder and wrote its plan in the `.task` folder of another could not
  turn Auto on. Now a click on Auto takes that plan, and the new chats it starts find it too. With more than one such plan a message
  names them and where to open Claude Code.
- **note** on each plan in Open plans puts `note .task/<name>.md: …` in the prompt box. Send that line and taskpass writes the note
  into the plan file itself: the prompt is blocked, Claude is not asked and no turn runs. An empty text takes the note out. You can
  type the line yourself as well.

- **Auto ready**: the button says before the click that the plan needs no check. The last answer changed the plan, asked nothing and left
  one Auto can read, so a click sends the next step at once. Without the word a click has Claude check the plan first, as before.

### Changed

- Auto goes on only when the answer says so. Claude ends each answer in a chat with a plan on a hidden `Auto: go` or `Auto: wait`; before,
  an answer with no sign at all let the next step go. An answer without it goes back to Claude once, and with none after that Auto
  waits and says why.
- In a terminal the row says `clear waits 30m` while a command that may have left a process running holds the clear, and a message says
  what you can do.
- In a terminal a command left running with `nohup` or `&` holds the clear only while a process of it lives, 30 minutes at most as
  before. taskpass lists the start times of the running processes when it wants to clear, and each 5 minutes while it waits.
- `time wait` counts as the `wait` it is: jobs it waits for no longer hold a clear.
- The message that asks Claude to check the plan is a third shorter.
- The limit of a plan's Auto is 10 by default, 20 before, and a click steps it through 5, 10, 25, 50 and 100. A number a plan already has stays until
  you click it. In a fullscreen terminal the number beside **AUTO** takes that click.
- Open plans puts a plan aside when it has a note, until the day of that note comes, and when nobody changed it for 7 days: such
  plans stand under **Put aside**, a fold at the foot that starts closed. The plan of a chat that is at work stands first. Your
  own chat's plan and a plan a live chat holds are never put aside.
- In VS Code, **Open plans** is a tab beside Tasks: a press of Tasks on the row opens both, Tasks in front, and reads the plans. The
  button at the foot of Tasks is gone.
- A terminal shows no hint when the pointer is over the row: the text moved the screen. **?** has the same texts.
- The terminal row is quieter: its buttons have no brackets and its labels are lower case (`on`, not `[ On ]`), and the message
  count is dim until it passes the threshold. The focus still marks the button it is on. VS Code is unchanged.

### Fixed

- A new plan is no longer hung under a main plan that is not there. The chat is told to take that `Parent:` line out and, once per repo, to ask
  the person whether the project gets a main plan. `plan-tree.mjs --check` says one time, as a note, that there is no main plan and no goals,
  where it named each new plan as a fault.
- After a `/clear` the chat's title follows the plan the new chat binds. taskpass took its own title from before the clear for the person's
  and kept it, so the chat went on under the name of another plan. A title taskpass did not give stays, and so does one of the same plan.
- What runs is counted while a turn goes on, not only at its end. An event of a monitor took the monitor off the count, an agent that waits
  for a command of its own counted as ended, and an agent woken by a message was not counted. A process a command leaves behind by itself
  (`&`, `nohup`) is still not counted: Claude Code does not list it.
- With the plans in a git repo of their own inside `.task`, a handoff block carried that repo's commit and not the project's, so a plain block could
  be written over the one the chat had just made.
- An `Open question:` that says there is none and adds a note, as in `- (answered on Monday)` or `none; the release waits`, no longer shows the
  plan as waiting for you. Auto still goes on at a bare `-` alone.
- A prompt that names its plan at the end of a sentence, `continue from .task/work.md.`, now brings the plan's handoff block.
- A command run with `nohup` and no `&` no longer holds a clear or turns it into a new tab: the shell waits for it, so nothing is left
  behind. `nohup … &` and `nohup sh -c '…'` still count.
- A click on Auto in a chat with no plan file named a missing file whatever held it. It now says the real reason, such as Claude at
  work, a question that waits or a chat past its threshold, and what to do.
- Auto went on over a question that had a command, a link or a line of text under it. Such a question now holds Auto as any other does,
  and a sign inside a code block is no question.
- Auto sent the next step after you had said stop, wait or that you close the chat. Claude now ends its answer to such a prompt on
  `Auto: wait`, and Auto sends nothing and renews nothing until you write again or press Auto off and on.
- After an update and `/reload-plugins`, an idle chat with Auto on could stand still until your next prompt. It now goes on by itself, or
  says again what holds it: a question, a stop or a wait still does. A chat you open anew sends nothing by itself, as before.
- In a terminal a clear waited its full 30 minutes for a command whose end taskpass did not know. taskpass now looks there too whether a
  process of it still lives.
- Auto could hold past the threshold and leave no record of why. Each turn end there with Auto on now does: a stop, a wait or a missing
  word, a read that failed, a size it could not read, a prompt that came first.
- The request for an answer's missing `Auto: go` or `Auto: wait` stood in a terminal as "Stop hook reported a problem". It is no longer sent
  as one, and with Auto on each prompt of yours tells Claude the rule, also in a chat opened before an update.
- A step Auto had already sent ran after your next prompt even when you had said to stop there. Your prompt now takes it back, and the
  end of your turn decides from the plan as it is then.
- A plan named by its full path in another folder, as in `continue from C:/other/.task/plan.md`, now binds the chat to it, and Auto
  works it there. So does the form taskpass itself writes, `.task/plan.md (in C:/other)`. Before, the plan was looked for in the
  chat's own folder and Auto stayed silent.
- After a press of Auto the row said `checking` for as long as the plan check could not go out. It now says what the check waits for:
  `check after turn`, `check after work` or `check after loop`.
- A chat that Claude Code compacts by itself is renewed at its next turn end, also under the threshold. A compaction in the middle
  of a turn took the chat back under the threshold before its turn end was read, so a long chat was compacted again and again and
  never renewed. Your own `/compact` and a subagent's compaction change nothing.
- A chat that has touched more than 200 files renews again once it has committed them. The list was full for good and held every
  renewal as "changes taskpass cannot tell apart".
- In a terminal a command left running with `nohup` or `&` holds the clear for 30 minutes, not for the rest of the chat; the next
  chat's first prompt names it.
- Auto says so, with a sound and a notice, when it has waited 30 minutes for work of the chat that still runs. It clears nothing
  by itself.
- The number beside Auto read 0 each morning after a night's run: it counted the chats renewed in the UTC day alone. It now
  shows the larger of the two numbers the limit counts, the steps sent with no prompt of yours and the chats of the day.

- A step Auto sent that ends on a question for you rings the alarm clock and plays the sound at once. Before, both waited for Claude
  Code's idle notice, a minute later. A question **Accept** takes by itself stays silent.
- Open plans said "Could not read the plans. It needs Node.js 22.18 or newer" with a Node.js that was new enough, when a folder
  above the installed plugin had a `package.json` with `"type": "commonjs"` (seen with one in `~/.claude`). The plugin's `src` folder
  now says itself that its files are ES modules.
- Open plans said "It needs Node.js 22.18 or newer" for every failed read, whatever the cause. It now gives the reader's own error
  line, and names Node.js only when Node.js did not start or is too old to run the reader.
- The handoff line is taken off the screen also when another display hook beneath taskpass fails. Before, taskpass's own hook
  failed with it and Claude Code showed the answer as it came, the line with it.
- The handoff line came back on the screen when a chat was drawn anew: after a window reload, a resume or a reopened chat, every
  answer showed its line as plain text (seen in VS Code). taskpass hid the line only while the answer streamed; it now hides it
  whenever the answer is drawn.
- A prompt that names a chat by its taskpass title (`w7-login-page-95`, `s36·local·2`) and no file now binds that plan, so the new chat gets its name
  and its place in the plan. Before, only `.task/<name>.md` did, and such a chat stayed with no name on its tab or prompt line.
- An answer drawn anew after a window reload or a resume said `saved:` also for a handoff line that was not saved. It now says
  `handoff: .task/<name>.md`.
- The screen said `saved: .task/<name>.md` when a chat with no plan ended on a handoff line for an existing plan, which is not saved.
  It now says `not saved` and what to do.
- A chat whose plan file has a `Code:` or `ID:` line taskpass cannot read (a code of three letters, say) got no title and kept the
  app's name. It is now titled by the file name and its number, and the message says how to mend the line: delete it and taskpass
  writes a code.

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
- The limit of 50 new chats a day over all projects is gone: a busy project stopped Auto in every other one. Each plan has its own limit,
  the number on its Auto button. A plan that reaches it stays on and goes on by itself when the UTC day changes; before, Auto went off.
- The site and the README show VS Code itself in place of drawings; the start page and the four guides are written anew.

### Fixed

- A chat that waited for a renewal while you raised its threshold stood still when the wait was over. It now sends the next step.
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

[0.4.3]: https://github.com/AlimKose/taskpass/releases/tag/v0.4.3
[0.4.2]: https://github.com/AlimKose/taskpass/releases/tag/v0.4.2
[0.4.1]: https://github.com/AlimKose/taskpass/releases/tag/v0.4.1
[0.4.0]: https://github.com/AlimKose/taskpass/releases/tag/v0.4.0
[0.3.0]: https://github.com/AlimKose/taskpass/releases/tag/v0.3.0
[0.2.1]: https://github.com/AlimKose/taskpass/releases/tag/v0.2.1
[0.2.0]: https://github.com/AlimKose/taskpass/releases/tag/v0.2.0
[0.1.0]: https://github.com/AlimKose/taskpass/releases/tag/v0.1.0
