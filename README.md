# taskpass: finish a long plan across Claude Code chats

**A Claude Code plugin that works through a long plan step by step, across as many chats as it takes.**

A big task fills a chat long before it is done. taskpass keeps the plan in a Markdown file in your repository, sends Claude one
step at a time, and carries the work into a fresh chat before the old one gets too full.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/app-dark.webp">
  <img src="docs/app-light.webp" width="860" alt="VS Code with a Claude Code chat: taskpass sent step 5 of the plan by itself, Claude works on it, the taskpass row stands above the prompt, and the Tasks window beside the chat shows 4 of 9 steps done">
</picture>

*taskpass 0.2.1 in VS Code. The project is an example and Claude's answers in it are scripted; the plugin and its windows are real, drawn with the option `font_patch` on.*

- **A plan you can read.** Steps, checks, open defects and the last handoff stand in `.task/<name>.md`. Edit it, commit it, share it.
- **Auto, when you want it.** One click sends the next open step after each answer. It is off by default, and it waits when Claude
  asks you something or a step touches production.
- **A fresh chat that knows where you are.** Past your limit the next chat starts with what is done, what is next and what went wrong.
- **No summariser.** The handoff is one line Claude writes at the end of its answer. It takes no extra model turn.
- **Local.** The plugin makes no network calls of its own.

[Website and guides](https://alimkose.github.io/taskpass/) · [Install](#install) · [First run](#first-run) · [How Auto works](#how-auto-works) · [Limits](#limits)

taskpass is an unofficial community plugin. It is not made by, affiliated with or endorsed by Anthropic.

## Requirements

- Claude Code. Tested with 2.1.353; older versions were not tested.
- `node` and `git` on your PATH, and a project that is a git repository. The Open plans window needs Node.js 22.18 or newer.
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
2. Ask for work of more than one step. Claude writes the plan first, for example `.task/login-page.md`:

   ```markdown
   # Login page

   Goal: people can sign in with e-mail and password.

   ## Steps
   - [ ] 1. Add the form with validation. Check: the form's test passes
   - [ ] 2. Connect it to the API. Check: a wrong password shows the error
   - [ ] 3. Test the whole sign-in. Check: npm test passes
   ```

   A plan you wrote yourself works too: type `continue from .task/login-page.md`. Either way the chat is now bound to that
   plan, also when Claude wrote the file with a shell command. taskpass adds a short `Code:` line to the file and names the chat after it, for example `p7-login-page-1`.
3. Read the plan. Then click **Auto** to have its steps sent one after another, or go on by hand.
4. Work as usual. When an answer moved the plan, Claude ends it with a hidden handoff line, and taskpass saves it in the file:

   ```markdown
   ## HANDOFF 2026-01-15T10:42Z · 9e0edb7
   Where: step 1 done, form validates e-mail and password
   Next: 2. connect the form to the API, start in src/api.ts
   Pitfall: the API returns 200 with an error body
   Open question: -
   ```

   <picture>
     <source media="(prefers-color-scheme: dark)" srcset="docs/plan-file-dark.webp">
     <img src="docs/plan-file-light.webp" width="510" alt="The plan file login-page.md in VS Code: nine steps with checkboxes, four of them ticked, one finding, and the handoff block taskpass wrote at the end">
   </picture>

5. When `m` turns to the warning colour, click **New chat**. The new chat gets the last answer and the handoff block.
   With no button, open a chat yourself and type `continue from .task/login-page.md`.

## The row

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/row-dark.webp">
  <img src="docs/row-light.webp" width="860" alt="The taskpass row above the Claude Code prompt: context 182k, messages 160k, handoff under a minute old, a box with mode On and threshold 300k, a box with Auto 0/20, New tab and a green Accept, then Goal, Tasks 4/9 with 1 open finding, New chat, sound and help">
</picture>

| On the row | What it is |
| --- | --- |
| `c 182k` | Tokens the model reads on each turn. Click to see what fills them. |
| `m 96k` | Conversation tokens, the part a new chat drops. |
| `h 12m` | Age of this chat's handoff block. |
| **Save handoff** | Stands in place of `h` past the threshold when the block is older than the last commit, or there is none: ask for one now. |
| **On / Off** | This chat's mode, [explained below](#settings). |
| `300k` | The threshold in conversation tokens, 50k to 400k. |
| **Auto 2/20**, **+** | Auto, with the chats it opened today and the limit you pick for this plan with **+**, 5 to 50. The limit also counts the steps sent with no prompt from you. After a click it first shows [the plan check](#how-auto-works). |
| **New tab / Clear** | How Auto starts the fresh chat. |
| **☐ Accept** | Let Auto take Claude's recommendation on questions that can be undone. Lit while it is ticked. |
| **Goal** | Puts `/goal` in the prompt box; blue while a goal runs. |
| **Tasks 4/9** | The plan's steps, with `⚠n` for open findings. `Tasks -`: no plan file yet. `n boxes gone`: open steps left the file in the last turn, not ticked. Red, with a flash each 3 seconds: taskpass cannot follow the plan, because Auto cannot read its steps, the file cannot be read or steps are gone. Opens [the Tasks window](#tasks-and-open-plans). |
| **New chat** | Opens a chat that continues this one. This chat stays open. |
| **✓** | Appears when Claude asked with a recommendation: approve it. |
| **Clear & answer** | Appears past the threshold when Claude asked: answer in a fresh context. |
| ♪, **?**, gear | Sound, help, and the number of running jobs. A ringing alarm clock beside ♪: a turn ended or Claude waits for you; **×** stops it. |

Point at an item for its explanation. Auto and what is in its box, Goal, Tasks, New chat and Clear & answer are drawn in VS
Code only.

## Tasks and open plans

**Tasks** shows this chat's plan: a progress bar, the current step, what comes after it and what waits. Done steps and
findings open with a click.

**Open plans**, a button in that window, lists the plans of this project that still have an open step or finding. The ones that
wait for your answer come first. A click puts `continue from .task/<name>.md` in the prompt box and sends nothing. The list
is read when you click, not in the background.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/plans-dark.webp">
  <img src="docs/plans-light.webp" width="366" alt="The Open plans window: login-page at 4 of 9 steps in this chat, order-emails at 2 of 3 and search-page at 1 of 3, each with its next step">
</picture>

## How Auto works

Auto works through the `- [ ]` steps of the bound plan, in the order of the file, and then through the open boxes under
`## Findings`. It is off until you click it, for each plan file.

When you turn it on in a chat that has already answered, Claude first compares the plan file with what you agreed in the
chat; a message says so as the check goes out. It also checks the plan itself: whether each open step still fits the code, stands in the right order and has a check that
can fail, and whether a step that needs you is on hold. It corrects the file and tells you what it changed and what the steps on
hold need from you. The first step goes out after that.

In a chat bound to no plan file, the click takes the plan Claude's last handoff line named, or the one its last answer names if that
file changed during this chat. When there is none, it asks Claude to write one. **Auto then starts by itself** once Claude's turn ended
with no question and taskpass can read the file as a plan. To read the plan before anything runs, ask for it first and click
Auto after.

While the plan is checked, the row shows how far it is in place of the button: red, then yellow while Claude works on it, then three
green flashes when it is ready. The **×** beside it turns Auto off.

After each answer it does one thing:

- **Under the threshold** it sends the next step: the `Next` of Claude's handoff line, or the first open box when `Next` is missing or
  jumps ahead in the plan.
- **Past the threshold** it starts a fresh chat that goes on with that step. **New tab** opens a new chat and leaves this one
  open for you to read; its button then says **Auto: next chat**. **Clear** clears this chat.

It **stops** and turns itself off when:

- every step is closed; before that it asks Claude once for defects it met and never wrote down, and works what is added (it asks
  the same, and stays on, when every step left is on hold),
- no step was closed in 3 turns,
- it sent as many steps with no prompt from you as the limit you picked with **+** (20 by default, 50 at most),
- the last step it sent changed nothing,
- the plan opened that many new chats in a day.

It **waits** and says why on the row when:

- Claude asked you something. `❗ [reversible]` marks a question whose answer can be undone: with **Accept** on it goes
  through with Claude's suggestion. `❓` marks one only you can answer, such as prod, money or a delete: it always waits,
- the next step mentions production or a deploy; the name of a `.md` file it only reads does not count,
- something still runs, or a `/loop` or wake-up is set,
- the handoff block is old, or another chat drives the same plan,
- an `Order:` line in the plan disagrees with the order of its boxes,
- there are uncommitted files it cannot tell apart from another chat's,
- every open step and finding ends in `(on hold: <reason>)`,
- the plan file lists its work with no `- [ ]` box; Claude is told the form once, right after it writes such a file,
- the last fresh chat started less than 10 minutes ago,
- 50 new chats were opened in a day over all projects. It goes on by itself when the UTC day changes, as long as VS Code stays open and
  you send nothing in that chat meanwhile.

These checks lower the risk; they do not replace your permission settings. The tags come from the model, which can tag a
question wrongly. Auto runs with whatever permissions your chat has, so set those as you would for work you are not
watching. [AUTHORITY.md](AUTHORITY.md) lists what may trigger each action.

## Settings

Set on the row, for each chat; the next chat in the same folder starts from your last click:

- **Mode.** `Off`, the default: no plan rule, no notes, no Auto, and none of the buttons that act. taskpass still keeps the
  chat's record: its plan file, its title and the handoff block. `On`: Claude is told to plan work of more than one step in a
  file, and the buttons are there.
- **Threshold.** 300k by default.
- **New tab / Clear.** New tab by default.

Set with `/plugin configure taskpass@taskpass`:

| Option | Default | What it does |
| --- | --- | --- |
| `question_mark` | `❗` | What starts a question line at the end of an answer, 1 to 16 characters. Auto stops on it. `Question:` is always read too. |
| `person_mark` | `❓` | What starts a question only you can answer, 1 to 16 characters. Accept never takes it, whatever its tag. |
| `font_patch` | `false` | Draws the row in VS Code as in the pictures: smaller, coloured text in place of filled buttons, Accept in green, no line with the plugin's name above it. It does so by **editing the Claude Code extension's own files**, and again after each extension update; a toast says when to reload the window. Undo with `node patch-font.mjs --undo`. |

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
| Terminal | Automated tests only. The row has no Auto, Tasks, Goal or New chat buttons |
| macOS, Linux, WSL | **Not tested on a real system.** By design there is no sound and no automatic new tab; Clear is the way to renew |

Reports from other platforms are welcome: [open an issue](https://github.com/AlimKose/taskpass/issues).

## Limits

- taskpass adds about 3,800 characters to the system prompt of every chat, in Off mode too. It is the same text each time,
  so it can be cached.
- A new chat gets at most 9,000 characters of handoff and plan text from the hook.
- Whether taskpass saves tokens overall has not been measured, so this page makes no such claim.
- A process a command detaches (`&`, `nohup`, in PowerShell `Start-Process` without `-Wait`) is not counted as running. After one, Auto opens a new tab instead of clearing. Jobs the
  same shell waits for (`wait`, or `a & p=$!; wait $p`) are over with the command and do not count as detached. A draft in the prompt
  box, a `/loop` or a file with no steps also means a new tab instead of a clear. A message and the
  hover row of **Auto** say which.
- A clear empties the chat on the screen. Its record stays on disk: `/resume` opens it again. When the fresh chat did not take the
  hand-over within 5 minutes, a message names the line to type; the work then waits for you. A new tab is opened once more before
  that.
- A handoff is as good as the line Claude writes. Read it before you rely on it.
- A plan file is at most 2 MB. Names use letters, digits, `.`, `_` and `-`.

## FAQ

### How do I continue a Claude Code session in a new chat?

Click **New chat**, or type `continue from .task/<name>.md` in any new chat of the same repository. A hook adds that file's
newest handoff block, its goal and its open steps to the prompt.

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
holds the last answer of up to 40 chats, at most 6,000 characters each, for the next chat. See [SECURITY.md](SECURITY.md).

## More

- Guides: [context window full](https://alimkose.github.io/taskpass/context-window-full.html), [/compact vs /clear vs a new session](https://alimkose.github.io/taskpass/compact-vs-clear.html),
  [hand off to a new session](https://alimkose.github.io/taskpass/handoff-to-new-session.html), [long running tasks](https://alimkose.github.io/taskpass/long-running-tasks.html)
- [ARCHITECTURE.md](ARCHITECTURE.md): how the code is laid out
- [AUTHORITY.md](AUTHORITY.md): which signal may trigger which action
- [CONTRIBUTING.md](CONTRIBUTING.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md), [CHANGELOG.md](CHANGELOG.md)

Written by [AlimKose](https://github.com/AlimKose) with Claude as co-author. Licensed under [Apache-2.0](LICENSE).
