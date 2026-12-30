# Security

## Report a vulnerability

Please do not open a public issue. Use **Report a vulnerability** on the repository's
[Security tab](https://github.com/AlimKose/taskpass/security/advisories/new). Include the version, your platform and the steps
that show the problem.

One person maintains this project, so there is no guaranteed response time. Fixes go into the latest version only.

## What taskpass can do on your computer

Like every Claude Code plugin with hooks, it runs code with your user's permissions. It:

- reads and writes `.md` files in your project's `.task` folder,
- runs `git` to read status and history. It commits only when `handoff-write.mjs` is called with `--commit`,
- runs `node` for its own scripts, and on Windows `powershell` (sound, finding the VS Code window, the CPU figure) and `cmd` (opening a tab),
- reads the list of running processes and the small `sessions/<pid>.json` files in your Claude Code config folder **only while you have
  `/taskpass cpu on`**, to tell which process belongs to which chat,
- sends prompts and `/clear` by itself **only when you turned Auto on** for that plan,
- edits the VS Code extension's files **only when you turned `font_patch` on**.

It makes no network request of its own and has no telemetry. What Claude Code sends to the model is Claude Code's part: that
includes the handoff text taskpass adds to a chat.

## What it stores

- Plans and handoff blocks: `.task/` in your project.
- Settings, counters, chat-to-plan links, the names of the files a chat changed and the last answer of up to 40 chats (at most 6,000
  characters each):
  `plugins/store/` in your Claude Code config folder, as plain JSON.
- Small state files: `taskpass-state` in the temp folder. On Linux and macOS the name carries your user id, and a folder that
  other users can open is not used.

Do not put secrets in a plan file. It is plain text, it is sent to the model, and you may commit it.

## Repositories you did not write

A cloned repository can carry its own `.task` files. Their text reaches the model, as a `CLAUDE.md` file does, and Auto sends
their steps once you turn it on. **Read the `.task` folder of an unfamiliar repository before you name a plan or turn on Auto.**

taskpass defends against these cases, each with a test:

- a link in place of the `.task` folder or a plan file: refused,
- a `git.exe` in the project folder, or a program named in the repository's git config: not started by the hooks' own reads,
- a plan file or answer built to hang a pattern match: reading time grows linearly, and sizes are capped,
- control characters or shell characters in names and paths: refused, and never put into a shell string.

These stay open by design:

- `handoff-write.mjs --commit` runs the repository's own git hooks, as any `git commit` does.
- Claude tags its own questions. With **Accept** on, a wrong `[reversible]` tag lets Auto go on.
- A question written without the question sign is not seen as a question, so Auto may go on.

[AUTHORITY.md](AUTHORITY.md) has the full table of actions and triggers.
