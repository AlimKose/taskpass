# Taskpass board for Windows

Run `board.cmd` in this folder with Node.js 24. It scans projects directly under your Documents folder that have a real `.task` directory. It starts a small helper, or finds the one that runs, and opens the board at `http://localhost:4747/`. Reload the page (F5) to read sessions, files and VS Code window numbers again. The address stays the same, so it can be a bookmark in the browser that `board.cmd` opened. For another browser run `node board.mjs`: it prints an address that opens the board once, within two minutes, and from then on the bookmark works there too. The board answers while the helper runs, and that is until Windows ends. After a restart it comes back when you start a session of Claude Code with taskpass on, or with `board.cmd`. A session starts it only if you have opened the board before, and opens no browser. To stop that, delete `board/key` under the Claude configuration directory; the next `board.cmd` makes a new one. **Light** or **Dark** at the top changes the look of the board and the map. Until you press it the board follows the system.

**Home** shows where the time went: you in the middle, the projects around, larger, warmer and nearer the more time they took, and a heat map of projects by day. Point at a project in one of them and it lights up in both. A dot that you drag glides back when you let go. **You** counts the quarters of an hour in which you wrote to a chat. When you wrote to several projects in one quarter they share it. **Claude** counts the quarters in which a chat of the project was at work, so prompts that Auto sent count there only. A quarter counts whole, and reading without writing is not seen. Folders under Documents with no plans are in it too, all others are **elsewhere**. Select a project to see its rows on the **Work** page.

Click **Private note** in any row and type. Edits save automatically. Check the connection indicator for the save result. Select the session name to edit the same note in a larger field or view the last handoff, earlier sessions and the PowerShell panel.

**Needs me** lists the open plans whose last handoff leaves a question for you. A row you set to Snoozed, On hold, Done or Deployed is not in it. In every tab a row shows that question, or else the plan's next step. Point at it for the whole text, or select the session name.

**Open** says how many steps and findings of the plan are open, of all: `34/67`. A red **Prod** at the start of the line says that the plan's own words wait for your yes to go to prod, a red day such as **30 Dec 26** that they wait for that day. Point at one to see which text said it: the open question, the next step, or a step on hold when nothing else can go on. A day needs its year. One that is only named, as in "put off on 2026-12-24", is left out once it has passed. The words are matched, not understood, so a mark can be wrong. It changes no status and starts nothing.

Rows go by the date of their last activity, newest first. Select **Date** in the table head for oldest first. Pinned rows stay on top in both orders.

A search and the two filters work inside the tab you are in. The number on each tab says how many hits it holds, and an empty tab offers the hits of **All**.

**Copy line** copies the one-line continue instruction for the linked plan. **Copy full prompt**, in the details, copies a longer one. The plan's name opens that plan in VS Code, in the window of its project. **Code** opens the project in VS Code. **Term** starts Windows PowerShell in the project folder. **Continue in terminal**, in the details, starts Claude there with the continue instruction. It is not offered while the plan is open in a chat the board knows of. Both use the classic console window: all Windows Terminal windows are one process, so a crash there would close the chats already open in it. The embedded panel only runs three read-only presets. Use the separate terminal for interactive work.

The radar shows the last activity of each project with visible records. Select a dot to filter. The outer ring includes activity older than 30 days.
A title-only match is an estimate. Check the binding before resuming if a title suggests another plan.

Choose **Pin project** under the search field. With a project selected it pins that project directly. Otherwise a picker opens. The buttons switch between projects. Removing a shortcut leaves individual session pins intact. Project shortcuts are included in the JSON backup.

Choose **Plan map** to see one project at a time: its goals or branches, the plans under them and what each waits for. On the left they are a tree that folds, in the middle a graph that moves, on the right is what you selected. A dot is larger the more hangs on it, and its colour says who acts next. Point at a dot to see what it is tied to. Select a branch to come near, the middle dot to see all of it. Near by, plans show their names and a ring with the share of their steps that is done. A name with no room is left out until you point at its dot. With a branch or a plan selected only the names that belong to it are shown. **Find a plan** reads the names of plans, their files and their chats, and says so when nothing matches. **Fit all** brings the whole map into view and keeps what you selected. Drag a dot and the others follow. Finished plans are folded away until **Show done** is ticked. A reload opens the map again on the same project. The state comes from the plans' own boxes at the time of the scan. The button is hidden when no project has a map. See `scripts/plan-tree.mjs` for the tree as text.

A plan stands where its `Parent:` line puts it, under the main plan (`s0·shop.md`), a goal of `.task/goals.md` or another plan. The main plan is the middle of the map. A branch plan under it (`sr·prices.md`) is a branch, one inside another (`srw·europe.md`) a part of that branch, and other plans right under the main plan stand under **no branch**. For a project whose plans have no such line, name its branches in `board/branches.json` under the Claude configuration directory:

```json
{ "my-shop": [
  { "id": "mp", "name": "prices", "words": ["price", "^fee-"] },
  { "id": "mpe", "name": "europe", "words": ["europe"] }
] }
```

Two letters are a branch, a third one a branch inside it. A plan touched in the last 30 days goes to the first branch with a word of its file name, `^` for its start only. The map says that this is a guess, and how many older plans it leaves out. With no branches named it says how many plans with open work have no `Parent:` line and are not shown. No plan file is changed. A file that does not hold this form is not used, and the board says so.

## Status

**Continue** is green. **Prod** and deployment approvals are red. Orange **Code freeze** means changes have stopped to prepare the release. Orange **Deployment freeze** means deployments have paused. See [GitLab's deploy freeze](https://docs.gitlab.com/user/project/releases/#prevent-unintentional-releases-by-setting-a-deploy-freeze).

Use **Ready for deployment** when the work is ready to ship, **Awaiting prod approval** when someone must approve it, and **Release hold** for an intentional pause. **Snoozed** is a manual label. Status changes never deploy, approve, schedule or change Auto.

## Storage and recovery

The page holds local paths, plan excerpts and session names, and it can open a terminal. The helper listens on this machine only (127.0.0.1 and ::1) and answers only to the names localhost and 127.0.0.1. No other site can embed or read the page. To read it or to change anything takes a random key, which is stored in `board/key` under the Claude configuration directory. The address alone gives an empty page with no key and no plan in it. `board.cmd` hands your browser a ticket, good for one use within two minutes, and the browser trades it for the key and keeps that in its storage for this address. A program that runs as you can read the key, as it can read the plans themselves. `board.cmd` and an open tab send the key only to a helper that proved it has it. A new load of the address cannot check that: while the helper does not run, another program can take its port, and a tab that you open or reload then would show it the key. So do not use the board on a machine you share. Each load of the page is a scan in a process of its own. When it fails the page says why. The helper stays until Windows ends, or until a newer version of taskpass takes its place. The active page checks the local connection every 15 seconds and when you return to the tab. The indicator is part of the board. If **Disconnected** persists, reopen **board.cmd**. **Retry** checks the same helper.

A red strip stays at the top of the board during a connection or save problem. The tab title shows the warning too. A disconnected board with no pending edits can be closed. **Not saved to disk** or **Save failed** means the board is retrying. Keep the tab open. If the helper has ended, export JSON and run `board.cmd`. The open tab connects again by itself. Check it for the saved changes. If another copy changed, export the draft before choosing **Use disk copy**.

The board requests a browser warning when leaving with edits still pending, including offline drafts. Chrome showed it after editing in a test tab. A tab or system crash can bypass this warning. See [beforeunload limitations](https://developer.mozilla.org/en-US/docs/Web/API/Window/beforeunload_event). Alerts stay in the page and tab title. There are no desktop notifications.

**Connected · saved to disk** means the helper acknowledged the save. Changes marked **browser only** are pending. They can be lost if the browser profile or site data is cleared before a successful sync. Export JSON before switching browsers or resolving conflicts. The mirrors are on the same drive and cannot protect against losing that drive.

Versions before this address wrote the page to `taskpass.html` next to the launcher. That file is no longer made or read and can be deleted. Its pins, notes and statuses are on disk, unless its tab said **browser only**: then export JSON there and import it here. Under the Claude configuration directory, `board/personal.json` stores the current snapshot, `personal.backup.json` mirrors it, and `personal.previous.json` keeps the previous revision. A missing plan stays in the list as Unavailable if it has personal data.

The hours come from the time stamps in Claude Code's transcripts. `board/hours.json` keeps which quarters of which day, per folder, and no text. A day is dropped after 400 days. Claude Code deletes old transcripts, the hours stay. Delete the file to forget them: the next load counts again what the transcripts still hold. The first load reads all transcripts and takes longer, later ones read only what was added.

Use **Export**, **JSON** for an independent copy of all personal state on another drive. **Export**, **CSV** downloads all rows the Work page shows now, across its pages, in the current sort order. Use the Pinned tab for pinned items or All for the full list. CSV includes private notes, flattens line breaks and tabs, and puts a `'` before text that a spreadsheet would read as a formula, also after a semicolon. It is UTF-8 with a comma between the fields. **Import** keeps existing pins and replaces matching notes and statuses after confirmation. On a conflict, export your edits before reloading. Keep private snapshots and backups out of version control.

