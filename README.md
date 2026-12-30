# taskpass: finish a long plan across Claude Code chats

[![CI](https://github.com/AlimKose/taskpass/actions/workflows/ci.yml/badge.svg)](https://github.com/AlimKose/taskpass/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/AlimKose/taskpass)](https://github.com/AlimKose/taskpass/releases/latest)
[![License: Apache-2.0](https://img.shields.io/github/license/AlimKose/taskpass)](LICENSE)

**Where were we? What happened? What is next?** Every new Claude Code chat starts with these questions, and a long task takes more
than one chat. taskpass is a plugin that keeps the plan in a Markdown file in your repository, sends Claude one step at a time, and
starts the next chat with the answers.

https://github.com/user-attachments/assets/9f1a9eb9-1a43-4f8c-a4df-da14feb029e8

*30 seconds, no sound. The board (Windows) opens on what waits for you in all your projects. The plan map shows one of them: web
panel, backend, seo and stripe, with the plans under each. A plan under seo has 2 of 5 steps done; its line is copied and pasted into
Claude Code in VS Code, and Auto is clicked. Step 3 takes the chat past its limit, 50k here. taskpass clears the chat and sends step 4
with the handoff, then step 5. At 5 of 5 Auto looks back once for work left open and turns itself off. The projects are made up, the
run in VS Code is real, waiting is sped up and a notice about the account's usage is hidden.*

Auto is off until you click it. The film has **Auto** and **Clear** on.

In Claude Code:

```text
/plugin marketplace add AlimKose/taskpass
/plugin install taskpass@taskpass
```

Then try it on [three small steps](https://github.com/AlimKose/taskpass-example) before you use it on your own project, and read the
[first run](#first-run). The film is [on the website](https://alimkose.github.io/taskpass/#film) too.

## What it does

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/app-dark.webp">
  <img src="docs/app-light.webp" width="860" alt="VS Code with a Claude Code chat: taskpass sent step 5 of the plan by itself, Claude works on it, the taskpass row stands above the prompt, and the Tasks window beside the chat shows 4 of 9 steps done">
</picture>

*taskpass 0.5.0 in VS Code. The project is an example and Claude's answers in it are scripted; the plugin and its windows are real, drawn with the option `font_patch` on.*

**1. Plans that outlive a chat.** Each piece of work is a Markdown file in `.task`: steps with the check that proves them, open
defects, and the last handoff. You can read it, correct it and commit it. New plans are numbered and hang under one main plan, so
`s1·login·page.md`, its chats and its place in the project share one name.

**2. A view of all of it.** One row above the prompt shows how full the chat is and how far the plan is. The **Tasks** and
**Open plans** windows stand beside the chat. On Windows a local [board](#the-board) shows the plans of all your projects, with a
map of each.

**3. An automatic handoff.** **Auto** sends the next open step after each answer. Past the size you set the work
moves to a fresh context that starts with what is done, what is next and what went wrong. With **New tab**, the
default, a tab opens and you type the line the old chat shows. With **Clear** it runs by itself, as in the film and in this
scripted example:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/handoff-dark.webp">
  <img src="docs/handoff-light.webp" width="760" alt="A chat right after an automatic handoff: taskpass sent /clear, then the line continue from .task/s1·login·page.md with step 6 and the last answer of the chat before, and Claude goes on with step 6">
</picture>

Auto waits when Claude asks you something or a step touches production, and the row says for what: `HOLD: question`. A step you mark
`[ask]` is never sent. No second model summarises the chat: the handoff is one line Claude writes at the end of its answer. The plugin makes no network calls of its own.

[Website and guides](https://alimkose.github.io/taskpass/) · [Install](#install) · [First run](#first-run) · [How Auto works](#how-auto-works) · [The board](#the-board) · [Limits](#limits)

taskpass is an unofficial community plugin. It is not made by, affiliated with or endorsed by Anthropic.

## Requirements

- Claude Code. The automated tests run on 2.1.353; it was tried by hand on 2.1.357 and 2.1.358. Older versions were not tested.
- `node` and `git` on your PATH, and a project that is a git repository. In a folder with no git only the handoffs are known to be saved. The Open plans window and a plan's `Blocked-by:` line need Node.js 22.18 or newer, the board Node.js 24.
- Windows with the VS Code extension for everything. See [Tested platforms](#tested-platforms) for the rest.

## Install

In Claude Code:

```text
/plugin marketplace add AlimKose/taskpass
/plugin install taskpass@taskpass
```

Or from a shell:

```sh
claude plugin marketplace add AlimKose/taskpass
claude plugin install taskpass@taskpass
```

Then start a new chat. In VS Code, run **Developer: Reload Window** first.

To remove it: `claude plugin uninstall taskpass@taskpass`. Your `.task` files stay.

## First run

1. Open a Claude Code chat in your repository. The row shows `c` (context), `m` (messages) and **Off**. Click **Off**: it
   becomes **On**. Until you do, Claude is not asked for plan files and Auto is not there.
2. Ask for work of more than one step. Claude writes the plan first, for example `.task/s1·login·page.md`:

   ```markdown
   # Login page

   Goal: people can sign in with e-mail and password.
   Parent: s0

   ## Steps
   - [ ] 1. Add the form with validation. Check: the form's test passes
   - [ ] 2. Connect it to the API. Check: a wrong password shows the error
   - [ ] 3. Test the whole sign-in. Check: npm test passes
   ```

   A plan you wrote yourself works too: type `continue from .task/<name>.md`. Either way the chat is now bound to that
   plan, also when Claude wrote the file with a shell command. A plan Claude writes with its Write tool gets the
   next number of the project, and the chat takes the name of the plan with a number of its own, `s1·login·page·1`. A plan with a name
   of your own keeps it; taskpass adds a short `Code:` line to such a file.
3. Read the plan. Then click **Auto** to have its steps sent one after another, or go on by hand.
4. Work as usual. When an answer moved the plan, Claude ends it with a hidden handoff line, and taskpass saves it in the file:

   ```markdown
   ## HANDOFF 2026-01-15T10:42Z · 9e0edb7
   Where: steps 1 to 5 done, the test for a wrong password passes
   Next: 6. Keep the session after a reload, start in src/session.ts
   Pitfall: the API returns 200 with an error body
   Open question: -
   ```

   <picture>
     <source media="(prefers-color-scheme: dark)" srcset="docs/plan-file-dark.webp">
     <img src="docs/plan-file-light.webp" width="728" alt="The plan file s1·login·page.md in VS Code: nine steps with checkboxes, five of them ticked, one finding, and the handoff block taskpass wrote at the end">
   </picture>

5. When `m` turns to the warning colour, click **New chat**. Type the continuation shown in the original chat into the new tab.
   With no button, open a chat yourself and type `continue from .task/s1·login·page.md`.

## The row

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/row-dark.webp">
  <img src="docs/row-light.webp" width="860" alt="The taskpass row above the Claude Code prompt: context 182k, messages 160k, handoff under a minute old, a box with mode On and threshold 300k, a box with Auto 1/10, New tab and a green Accept, then Goal, Tasks 4/9 with 1 open finding, New chat, sound and help">
</picture>

| On the row | What it is |
| --- | --- |
| `c 182k` | Tokens the model reads on each turn. Click to see what fills them. |
| `m 96k` | Conversation tokens, the part a new chat drops. |
| `cpu 2.1%` | Only after `/taskpass cpu on`, Windows only: the CPU this chat and all it started took of the whole machine in about the last 30 seconds. Yellow at 25% in three looks in a row, red at 50%. A dash: not known yet. |
| `h 12m` | Age of this chat's handoff block. |
| **Save handoff** | Stands in place of `h` past the threshold when the block is older than the last commit, or there is none: ask for one now. |
| **On / Off** | This chat's mode, [explained below](#settings). |
| `300k` | The threshold in conversation tokens, 50k to 400k. |
| **Auto 2/10**, **+** | Auto, with its count and the limit you pick for this plan with **+**: 5, 10, 25, 50 or 100. The count is what Auto did for this plan in the last 24 hours: steps sent, chats cleared or opened, questions accepted. A prompt from you does not start it over. **Auto ready** means a click starts at once; without it a click in a chat that has answered first shows [the plan check](#how-auto-works). **Hold: question** and the like: Auto is on and waits, and for what. |
| **New tab / Clear** | How Auto starts the fresh chat. |
| **☐ Accept** | Let Auto take Claude's recommendation on questions that can be undone. Lit while it is ticked. |
| **Goal** | Puts `/goal` in the prompt box; blue while a goal runs. |
| **Tasks 4/9** | The plan's steps, with `⚠n` for open findings. `Tasks -`: no plan file yet. `n boxes gone`: open steps left the file in the last turn, not ticked. Red, with a flash each 3 seconds: taskpass cannot follow the plan, because Auto cannot read its steps, the file cannot be read or steps are gone. Opens [the Tasks window](#tasks-and-open-plans). |
| **New chat** | Opens an empty tab. The original chat shows the line to type there. |
| **✓** | Appears when Claude asked you something: approve what it suggests. Not on a question marked as only yours or one that names prod or a deploy. |
| **Clear & answer** | Appears past the threshold when Claude asked: answer in a fresh context. |
| ♪, **?**, red dots | Sound, help, and the number of running jobs. Red dots fill the digits from top to bottom over two seconds, then hold for one. A ringing alarm clock beside ♪: a turn ended or Claude waits for you; **×** stops it. |

Point at an item for its explanation. This row is the one of VS Code. A terminal has the line below, and above its prompt only
**Save handoff** and **✓** when they are due.

### In a terminal

The same plan and the same Auto, in one line at the right end of the status row. This is a fullscreen terminal with **Open plans**
opened by a click on the step count:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/terminal-dark.webp">
  <img src="docs/terminal-light.webp" width="860" alt="Claude Code in a terminal: taskpass sent step 5 of the plan by itself, the Open plans window beside the chat lists three plans with their next step, and the status row under the prompt reads 4/9 AUTO 1/10 161k/300k">
</picture>

*A real run of Claude Code 2.1.358 with taskpass 0.5.0. The project is an example and Claude's answers in it are scripted.*

[Tested platforms](#tested-platforms) says what each part of the line is and what a terminal does not have.

### By typing

`/taskpass` does the same without a click, at any width and also while Claude works. The answer is a short message on the screen;
nothing of it is sent to Claude.

| Type | It does |
| --- | --- |
| `/taskpass auto on`, `auto off` | Auto for this chat's plan |
| `/taskpass limit 25` | The limit of the plan: 5, 10, 25, 50 or 100 |
| `/taskpass threshold 50` | The threshold of this chat in thousands of tokens: 50, 100, 150, 200, 250, 300 or 400 |
| `/taskpass accept on`, `accept off` | Accept for this plan |
| `/taskpass findings on`, `findings off` | With no step left to send, Auto works the open findings, 3 in a row at most, then waits for a prompt of yours. `findings on` lets all findings of this plan go, for a plan that is a bug scan |
| `/taskpass cpu on`, `cpu off` | The CPU of each chat on its row, for every open chat of this machine at once; the others follow at the end of their next turn. The looking itself took 0.4% of a machine with 12 cores. Off until you type it |
| `/taskpass on`, `off` | The mode of this chat |
| `/taskpass plan`, `sound`, `help` | Opens that window |
| `/taskpass board` | Opens [the board](#the-board) in your default browser. Windows only |

## Tasks and open plans

**Tasks** shows this chat's plan: a progress bar, the current step, what comes after it and what waits. Done steps and
findings open with a click.

**Open plans**, the tab beside it, opens with Tasks and lists the plans of this project that still have an open step or finding. The plans
of chats that are live come first, then the ones that wait for your answer. A click puts `continue from .task/<name>.md` in the prompt box and sends nothing. The list
is read when you click, not in the background. Each plan names the chat that holds it, `live` until that chat has been idle for 30 minutes; in
a fullscreen terminal the window opens by a click on the step count. A plan with a note, and
one nobody changed for 7 days, is put aside: it stands under **Put aside** at the foot, a fold that starts closed, until the day
of its note comes or you take the note out.

A plan you put aside can say why and until when: write one line above the first `##` heading of its file, such as
`Note: 2026-12-27 · wait for the supplier`. Open plans shows the note under the plan; from that day on it reads `due` and the plan
stands with the ones that wait for you. The day is optional.

You need not open the file: **note** beside a plan puts `note .task/<name>.md:` with its note in the prompt box. Change the text,
press Enter, and taskpass writes the line itself. That prompt is not sent to Claude and no turn runs. An empty text takes the note
out.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/plans-dark.webp">
  <img src="docs/plans-light.webp" width="366" alt="The Open plans window: s1·login·page at 4 of 9 steps in this chat, s3·search·page at 1 of 3 and s2·order·emails at 2 of 3, each with its next step">
</picture>

### Many plans, one tree

A new plan is numbered under the first letter of the project: `s1`, `s2`, and `sa1` for work of the branch plan `sa·account.md`. The
main plan, `s0·shop.md`, says in its `Goal:` line what the project is for. A plan names what it is part of in a `Parent:` line. From
the plugin's folder, `node scripts/plan-tree.mjs --dir <project>/.task` prints the tree with the state of each plan, computed from
its boxes, and `--check` names what is wrong: a missing parent, a double number, a wait for work that is closed. The sum and one branch of an
example project:

```text
3 of 15 plans closed. Open: 9 plans, 13 boxes free, 3 on hold, 1 waits for an answer.

- sa · no steps yet · [sa·account.md](sa·account.md)
  - Below: 3 plans open, 5 boxes free, 1 on hold, 1 waits for an answer
  - sa1 · open · 4/7 steps · [sa1·login·page.md](sa1·login·page.md)
    - Next: 5. Show the error for a wrong password
  - sa2 · waits for an answer · 1/3 steps · [sa2·password·reset.md](sa2·password·reset.md)
    - Question: ❓ [person] Should the link live 30 or 60 minutes? Suggestion: 30
    - Next: 2. Link that works once
  - sa3 · on hold: after sa1 7 · 0/1 steps · [sa3·two·factor.md](sa3·two·factor.md)
  - sa4 · closed · 3/3 steps · [sa4·profile.md](sa4·profile.md)
```

The [plan map](#the-board) of the board draws the same tree.

## The board

A page on your own computer that shows the plans of all projects right under your Documents folder. Windows only, with Node.js 24. Type
`/taskpass board`: it opens `http://localhost:4747/` in your default browser. `board/board.cmd` in the plugin's folder does the same. Each browser needs this
once, since it hands the browser the key to your plans. From then on that address is a bookmark: each session of Claude Code sees to it that the board runs.

**Now**, the first page, shows what waits for you and what is due:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/board-now-dark.webp">
  <img src="docs/board-now-light.webp" width="860" alt="The page Now of the board: three decisions that wait for you, one overdue step and one due today, the two chats that write now above them, and beside them the chosen question with its suggestion and the buttons Continue in terminal, Open plan and Copy line">
</picture>

**Plan map** draws one project:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/board-map-dark.webp">
  <img src="docs/board-map-light.webp" width="860" alt="The plan map of the board: at the left the plans as a tree, in the middle the main plan s0 with the branches account, checkout and search around it, and their plans as dots whose colour says open, on hold or waiting for you">
</picture>

**Work** lists the open plans of all projects:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/board-work-dark.webp">
  <img src="docs/board-work-light.webp" width="860" alt="The Work page of the board: 14 open plans of four example projects with the next step of each, two of them marked as a question that waits for you, and a status, a private note and buttons in each row">
</picture>

**Hours** shows where the time went:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/board-home-dark.webp">
  <img src="docs/board-home-light.webp" width="860" alt="The Hours page of the board: you in the middle, four example projects around it, larger the more hours they took, and a heat map of the hours by project and day">
</picture>

- **Now**, the first page, opens on **Focus**: the decisions that wait for you, then the steps that are overdue or due today. **Overview**
  shows you with your projects around. Four rows list all open steps by their mode, and in the card of a step you set it: **Do**, **Tell**
  or **Ask**. The board writes that mark into the plan, and nothing else.
- **Open plan**, from Now, Work and the map: the plan's own text in a wide panel, with the tree of the open plans beside it.
- **Hours**: the hours you and Claude spent on each project, counted from the time stamps of Claude Code's transcripts.
- **Work**: every open plan with its next step, and under **Needs me** the ones that wait for your answer. Pins, statuses and private notes
  stay on your disk.
- **Plan map**: one project as a tree and a graph. A click on a plan shows its next step, with buttons to go on in a terminal, read the plan or copy
  the line that continues it.

It listens on this machine only. The page has no password, so do not run it on a computer you share.
[board/README.md](board/README.md) has the details.

## How Auto works

Auto works through the `- [ ]` steps of the bound plan, in the order of the file, and then through the open boxes under
`## Findings`. It is off until you click it, for each plan file.

**Auto ready** (`auto ready` in a terminal) says that the last answer changed the plan, asked nothing and left a plan taskpass can
read: a click sends the next step at once. Your next prompt takes the word away until the plan follows it.

A mark in a box says how you want that step done:

- `[do]`, or no mark: Auto sends it in its turn.
- `[tell]`: the same, and Claude is told to say in its answer what it did. No code checks that it does.
- `[ask]`: Auto never sends it and goes on with the next free step. Say yes in a chat of the plan to have it done. On a step with
  sub-steps it counts for all of them.

A mark decides what taskpass sends, not what a tool may do: that is up to your permission settings. Claude is told that only you
loosen a mark, but it can write the plan file, so no code stops it.

When you turn Auto on without that word in a chat that has already answered, Claude first compares the plan file with what you agreed in the
chat; a message says so as the check goes out. It also checks the plan itself: whether each open step still fits the code, stands in the right order and has a check that
can fail, and whether a step that needs you is on hold. It corrects the file and tells you what it changed. The first step goes out after that.

Auto goes on only when Claude's answer says so. Claude ends each answer on a sign you do not see: `Auto: go`, `Auto: stop` when
you said stop or close the chat, or `Auto: wait` when it needs your answer. The row then says `HOLD: your stop` or `HOLD: Claude's wait`
(`Hold:` in VS Code). An answer without the sign goes back to Claude once, which costs one
short turn; if it is still missing, Auto waits and says so. A question holds Auto also with `Auto: go`, save one that **Accept** may take.
A turn you interrupt, or one that ends on an error, sends nothing.

In a chat bound to no plan file, the click takes the plan Claude's last handoff line named, or the one its last answer names if that
file changed during this chat. A chat that started in one folder and wrote its plan in another project takes that plan; when
it wrote more than one there, Auto starts none and names them. When there is no plan, it asks Claude to write one. **Auto then starts by itself** once Claude's turn ended
with no question and taskpass can read the file as a plan. To read the plan before anything runs, ask for it first and click
Auto after.

While the plan is checked, the row shows how far it is in place of the button: red, then yellow while Claude works on it, then three
green flashes when it is ready. The **×** beside it turns Auto off.

After each answer it does one thing:

- **Under the threshold** it sends the next step: the `Next` of Claude's handoff line, or the first open box when `Next` is missing or
  jumps ahead in the plan.
- **Past the threshold**, **Clear** can continue automatically in the session that follows the clear in the same worker.
  **New tab** opens an empty tab. The original chat shows the continuation to type in the tab you choose.
  A refused clear stops the renewal. It never redirects the prompt to another chat.

It **stops** and turns itself off when:

- every step is closed; before that it asks Claude once for defects it met and never wrote down, and works what is added (it asks
  the same, and stays on, when every step left is on hold),
- no step was closed in 3 turns,
- the last step it sent changed nothing,
- a `/clear` is refused, or the fresh chat does not open or does not take the work. A message says which.

It **waits** and says why on the row when:

- Claude asked you something. `❗ [reversible]` marks a question whose answer can be undone: with **Accept** on it goes
  through with Claude's suggestion. `❓` marks one only you can answer, such as prod, money or a delete: it always waits,
- the next step mentions production or a deploy; the name of a `.md` file it only reads does not count,
- something still runs, or a `/loop` or wake-up is set,
- another chat drives the same plan,
- the chat is past the threshold and its handoff block is old,
- an `Order:` line in the plan disagrees with the order of its boxes,
- the chat is past the threshold and there are uncommitted files it cannot tell apart from another chat's,
- no step is left to send and it worked 3 findings in a row: your next prompt lets 3 more go, `/taskpass findings on` all of them,
- every open step and finding ends in `(on hold: <reason>)` or is marked `[ask]`,
- the plan has a line `Blocked-by: s4` above its first `##` heading and `s4` still has an open step, or no plan has that ID. Several IDs
  stand with commas between them. It looks again at the end of the chat's next turn. This needs Node.js 22.18 or newer; where the
  look fails, the plan waits,
- the plan file lists its work with no `- [ ]` box; Claude is told the form once, right after it writes such a file,
- the last fresh chat started less than 10 minutes ago,
- the plan reached the limit you picked with **+** (10 by default, 100 at most) in the last 24 hours. Raise the number and the chat goes on a few
  seconds later. Else it goes on by itself as older acts pass 24 hours, as long as VS Code or the terminal stays open and you send nothing
  in that chat meanwhile. Each plan has its own limit; there is none over
  all projects.

When the handoff lists pending decisions by step ID, renewal can continue with the first runnable box if
the answer and the file agree on it and the listed IDs are all on hold. A visible question still stops the run.
The next chat gets only that box and a reminder that no approval was given.

These checks lower the risk; they do not replace your permission settings. The tags come from the model, which can tag a
question wrongly. Auto runs with whatever permissions your chat has, so set those as you would for work you are not
watching. [AUTHORITY.md](AUTHORITY.md) lists what may trigger each action.

## Settings

Set on the row, for each chat; the next chat in the same folder starts from your last click:

- **Mode.** `Off`, the default: no plan rule, no notes, no Auto, and none of the buttons that act. taskpass still keeps the
  chat's record: its plan file, its title and the handoff block. `On`: Claude is told to plan work of more than one step in a
  file, and the buttons are there.
- **Threshold.** 300k by default. When Claude Code compacts the chat by itself before that, Auto starts a fresh one at the end of that turn.
- **New tab / Clear.** New tab by default.

Set with `/plugin configure taskpass@taskpass`:

| Option | Default | What it does |
| --- | --- | --- |
| `question_mark` | `❗` | What starts a question line at the end of an answer, 1 to 16 characters. Auto stops on it. `Question:` is always read too. |
| `person_mark` | `❓` | What starts a question only you can answer, 1 to 16 characters. Accept never takes it, whatever its tag. |
| `font_patch` | `false` | Draws the row in VS Code as in the pictures: smaller, coloured text in place of filled buttons, Accept in green, no line with the plugin's name above it. It does so by **editing the Claude Code extension's own files**, and again after each extension update; a toast says when to reload the window. To undo it, turn the option off and run `node patch-font.mjs --undo` in the plugin's folder. |

### Optional status line

A plugin cannot set your status line for you. To show context, handoff age and running jobs there, add this to
`~/.claude/settings.json`:

```json
{
  "statusLine": {
    "type": "command",
    "command": "node ~/.claude/plugins/marketplaces/taskpass/scripts/statusline.mjs"
  }
}
```

It prints, for example, `ctx 42% · handoff 2m`. If your shell does not expand `~`, write the full path.

## Tested platforms

| | Status |
| --- | --- |
| Windows 11, VS Code extension | The author's own setup. All automated tests pass here, and an installed copy ran with the real `claude` |
| Terminal | taskpass is one line at the right end of the status row: `106/125 AUTO 7/100 164k/250k 3█`, the step count, Auto with its count and its limit, the conversation against the threshold and what runs: the number of commands, subagents and workflows in red with a block cursor that blinks. With less motion asked or the window out of focus it stands still. AUTO is green while on. While it waits it reads `HOLD: question`, `HOLD: draft` and the like, yellow where it waits for you. `auto off` is red. In fullscreen each part takes a click (the count opens Open plans); not in fullscreen a terminal gives a plugin no click there, so type [`/taskpass`](#by-typing). In a narrow window parts drop out from the right, AUTO or HOLD last. No Goal, New chat or New tab: Auto renews a chat there by a clear, and holds while the prompt box has a draft, a `/loop` is set or a command left a process running |
| macOS, Linux, WSL | **Not tested on a real system.** By design there is no sound and no automatic new tab; Clear is the way to renew |

Reports from other platforms are welcome: [open an issue](https://github.com/AlimKose/taskpass/issues).

## Limits

- taskpass adds up to 4,500 characters to the system prompt of every chat, in Off mode too. It is the same text each time,
  so it can be cached.
- A new chat gets at most 9,000 characters of handoff and plan text from the hook.
- Whether taskpass saves tokens overall has not been measured, so this page makes no such claim.
- A process a command detaches (`&`, also behind `nohup`, in PowerShell `Start-Process` without `-Wait`) is not counted as running. After one, Auto opens a new tab instead of clearing. A terminal
  has no tab: there the clear waits until no process that started while the command ran is alive, 30 minutes at most. Jobs the
  same shell waits for (`wait`, or `a & p=$!; wait $p`) are over with the command and do not count as detached. A draft in the prompt
  box, a `/loop` or a file with no steps also means a new tab instead of a clear. A message and the
  hover row of **Auto** say which. In a terminal, Auto looks at the draft six times over ten minutes,
  then each 5 minutes for 12 hours. Empty the box and it goes on. While Auto waits, the row says `HOLD` and for what in place of `AUTO`.
  With every open step on hold that is the day the first one waits for (`HOLD: until 4 Jan`, then `HOLD: due 4 Jan`), or `HOLD: plan` when it names none.
- A clear empties the chat on the screen. Its record stays on disk: `/resume` opens it again. An automatic clear queued behind work can take up to 30 minutes. Only the session that follows that clear can take the step. After 5 minutes it also checks that the plan is unchanged and Auto remains on. If delivery times out, a message names the line to type; the work then waits for you.
- A handoff is as good as the line Claude writes. Read it before you rely on it.
- A plan file is at most 2 MB. Names use letters, digits, `.`, `_`, `-` and `·`.

## FAQ

### How do I continue a Claude Code session in a new chat?

Click **New chat**, then type `continue from .task/<name>.md` in any new chat of the same repository. A hook adds that file's
newest handoff block, its goal and its first ten open steps to the prompt.

### How is this different from `/compact`?

`/compact` replaces the conversation with a summary inside the same chat. taskpass leaves the conversation alone, writes a few
lines to a file you can read, and starts a new chat from that file. You can use both.

### How is this different from `claude --resume`?

Resuming brings the whole conversation back, with its context. taskpass starts with an empty conversation and the handoff.

### Can Claude Code work through a task list by itself?

Yes, with Auto: one step at a time, with the stops above. It never runs until you click it.

### Can two chats work on the same plan?

One chat drives a plan at a time. The others can read it, but taskpass sends nothing and saves no handoff from them. A chat
that has been idle for 30 minutes gives up its place.

### Should I commit the `.task` folder?

That is up to you. taskpass never commits it on its own. If your repository is public, your plans would be too.

### What does it store?

Plan files in your repository, and its settings and counters in Claude Code's plugin store on your computer. The store also
holds the last answer of up to 40 chats, at most 6,000 characters each, for the next chat, and the names of the files a chat changed. See [SECURITY.md](SECURITY.md).

## More

- Guides: [context window full](https://alimkose.github.io/taskpass/context-window-full.html), [/compact vs /clear vs a new session](https://alimkose.github.io/taskpass/compact-vs-clear.html),
  [hand off to a new session](https://alimkose.github.io/taskpass/handoff-to-new-session.html), [long running tasks](https://alimkose.github.io/taskpass/long-running-tasks.html)
- [ARCHITECTURE.md](ARCHITECTURE.md): how the code is laid out
- [AUTHORITY.md](AUTHORITY.md): which signal may trigger which action
- [CONTRIBUTING.md](CONTRIBUTING.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md), [CHANGELOG.md](CHANGELOG.md)

If taskpass helps you, a star on GitHub helps others find it. Problems and ideas: [issues](https://github.com/AlimKose/taskpass/issues).

Written by [AlimKose](https://github.com/AlimKose) with Claude as co-author. Licensed under [Apache-2.0](LICENSE).
