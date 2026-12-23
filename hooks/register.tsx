// taskpass: one row above the prompt, on every surface (VS Code included):
//   c 85k · m 35k · h 12m  ( [On] · [150k] )  ( [Auto 0/5][+] │ [New tab] │ [☐ Accept] )  [Goal] [Tasks 2/5] [New chat]  [♪] [?]
//
// Row. What is, when taskpass acts, what it then does by itself, what the person does by hand, tools. ( ) is a Box with a frame,
// in VS Code only; no group wraps inside. The Auto one is there while Auto is off, dim, and its frame is blue while it is on. h is
// a number; past the threshold with no fresh block [Save handoff] stands in its place.
// Pointing at an item shows its line of HELP above the row; [?] lists them all in a pane. c opens the Context pane:
// what fills the chat item by item and what could be cut, read on that press only. A click on the mode or the threshold changes
// what that button shows. Auto stays on the row with no file, grey: a press says what is missing. Text size: see
// patch-font.mjs. A green moving mark and n show only while something runs and open the list on top of the Tasks pane:
// tool.call adds and ends a row, a background task ends with its task-notification, classic.Stop's background_tasks is the
// truth at each turn's end. [✓] shows when the answer ended on a question: one click approves the recommendation. A prod
// question is typed, never clicked.
//
// Numbers. ctx = status line's total_input_tokens; msg = the /context "Messages" row (local estimate, no API call), the part
// /clear removes. The warning colour and the handoff button follow msg against a threshold in tokens.
//
// Modes, per chat (kept in $.store under the session id; a chat that never clicked reads the store's default, a hand-over
// passes them on): On, stored as all or over, or Off, where taskpass keeps its records and says nothing:
// bind, title, saved block and touched list stay; no note, button, hand-over or Auto; the row keeps c, m and the mode button.
//
// Turn-end block. The system prompt asks for one last line of the answer, classic.Stop saves it through handoff-write.mjs and
// classic.MessageDisplay takes it off the screen. No tool call and no prompt of its own, so no extra turn: each one re-reads
// the whole chat. From the threshold on, every prompt carries a note that the line is due on that answer, moved or not: the
// note rides in the prompt's additionalContext, so the cached system prompt stays the same.
//
// Bond. A chat is bound to one .task file: the one file its prompt names (`continue from .task/x.md`), the file a hand-over
// carries, the file its own handoff-write.mjs call wrote, or the first .task file its own Edit or Write names. A turn-end line
// that names another file is saved there and the bond stays, the label names both; the chat's own handoff-write call moves the
// bond, and a title taskpass made follows it. Each prompt a person sends in a bound chat carries one focus line: the file, its
// first open step, and a new chat suggested before work outside it. Past the threshold an unbound chat is asked to name a new
// file in the turn-end line, and taskpass creates it. Tasks, handoff age, goal, New chat and Auto read that file alone. The
// bond sits in $.store under the session id: VS Code restarts the engine mid-chat and $.state goes with the process.
//
// Panes. [Tasks d/t · ⚠n] opens the checklist of that file: plan steps done/total, open findings apart. [Goal], or an open task
// in that pane, puts /goal in the prompt box to finish and send; the pane shows the chat's goal on top.
//
// New chat, VS Code only: opens a tab with "continue" typed in (the person presses Enter; the old chat stays). A "Goal:
// <condition>" line in the file, with an open checkbox left, makes the new chat run /goal instead. A goal's whole loop is one
// turn.complete, so Auto cannot fire while a goal runs.
//
// Auto, off by default, acts under the guards in handOver(). On a plan file (one with "- [ ]" steps) it is the runner: under
// the threshold carryOn() sends the next open step after each answer; past it handOver() renews the chat as the project's [New
// tab]/[Clear] says: a new tab seeded with that step (default), or a /clear of the same chat (a new tab still when a cron or a
// detached process could outlive the clear). The run stops at the last step or a cap. What holds a run with a step left (a question,
// an unwritten block, a cooldown) shows in the Auto hover row and one toast; a press of Auto on an idle chat acts as
// its turn end. Files the chat left uncommitted ride in the seed, named, and pass to the next chat as its own; only changes
// that cannot be told apart hold a renewal. Past the threshold a question gets [Clear & answer]: the chat clears and the
// question waits in the prompt box for the person's answer. The switch, limit and count belong to the bound file
// (autoChat:<folder>#<file>).
//
// Title: <code>-<stem>-<n>: the plan's 2-character code (its "Code: p7" line, written once if missing, or the T number of an
// old "ID: T234-..." line), the file name without .md and a trailing date, and which chat of that file this is. Made where the
// chat binds: a named prompt returns it as sessionTitle; every other bind runs /rename, from an event that holds no turn: the
// host refuses a command from a tool.call hook. Once per chat. A title already on the chat, a person's above all, is kept: an
// automatic title fills no session_title, so a filled one on a prompt or a resume, or a person's /rename, stays.
//
// Nothing is asked, toasted or opened while a subagent or a background call of this chat runs. Gap: a process a command starts
// by itself (&, nohup) is no task.
//
// Files. This one only wires events to src/, where each file imports only from the ones before it: text, plan, gone, block, title,
// plans (pure); store, place, bind, handoff; platform, sound, settings, running, own, log, send, auto; context, icons, plans-pane,
// ui. The host follows $ into another file only through a function declaration, so a helper there that takes $ is never a const.
import { atom, read, update } from 'claude-code'
import type { Atom, Register } from 'claude-code'

import type { AutoChat, BandSettings, GoalNote, Hold, Seen } from '../types'
import { actAuto, backHere, focusNote, judgeQueued, overtake, personFirst, resetRun, sayFindings, sendCount, startQueued, stillQueued, takeOver, untaken } from '../src/auto.ts'
import { bindNamed, bindShell, chatTitle, claimLease, HANDOFF_WRITE, keepTitle, markOwn, namedFile, putTitle, releaseLease, takeDue } from '../src/bind.ts'
import { askLines, askMark, isAsk, personMark, seenOf, setAskMarks, shownWithout, turnBlock, withoutBlock } from '../src/block.ts'
import { bindAsked, checkTool, dropCheck, judgeCheck } from '../src/check.ts'
import { blockSection, goneNote, isOver, keepSeen, midNote, modeNote, overNote, planAfter, planBefore, planNote, saveBlock } from '../src/handoff.ts'
import { bashTouched, editTouched, handedOver } from '../src/own.ts'
import { boundFile, homeDir, measure, setHome } from '../src/place.ts'
import { patchFont } from '../src/platform.ts'
import { detaches, detachesPs, NOTE_ID, MAX_RUNNING, setRunning, taskRow, trackRun } from '../src/running.ts'
import { loadSettings } from '../src/settings.ts'
import { owe, turnSound } from '../src/sound.ts'
import { AUTO_DEFAULTS, DEFAULTS, markDetached, MAX_GOAL_ARGS, sweepChats, takeCarry } from '../src/store.ts'
import { drawPlans } from '../src/plans-pane.tsx'
import { drawContext, drawHelp, drawRow, drawSound, drawTasks } from '../src/ui.tsx'

// one value under one key: the plugin scan wants each file that reads or writes a state value to name it in a const of its own
const asked: Atom<boolean> = atom({ plugin: 'taskpass', key: 'asked' } as const, false)
const asks: Atom<string[]> = atom({ plugin: 'taskpass', key: 'asks' } as const, [])
const holding: Atom<Hold | null> = atom({ plugin: 'taskpass', key: 'holding' } as const, null)
const botTurn: Atom<boolean> = atom({ plugin: 'taskpass', key: 'botTurn' } as const, false)
const ringing: Atom<boolean> = atom({ plugin: 'taskpass', key: 'ringing' } as const, false)
const crons: Atom<number> = atom({ plugin: 'taskpass', key: 'crons' } as const, 0)
const goalNote = atom({ plugin: 'taskpass', key: 'goal' } as const, null)

// one value under one key: the plugin scan wants each file that reads or writes a state value to name it in a const of its own
const reading = atom({ plugin: 'taskpass', key: 'reading' } as const, null)
const settings: Atom<BandSettings> = atom({ plugin: 'taskpass', key: 'settings' } as const, DEFAULTS)
const autoChat: Atom<AutoChat> = atom({ plugin: 'taskpass', key: 'autoChat' } as const, AUTO_DEFAULTS)
const lastSeen: Atom<Seen | null> = atom({ plugin: 'taskpass', key: 'lastSeen' } as const, null)
// the text of the prompt a person just sent, taken by its UserPromptSubmit: the focus line rides on a person's prompt alone
// what the screen says in place of the step
const QUEUE_BLOCK = 'taskpass: this step waits, the answer above ended on a question'
const typed: Atom<string | null> = atom({ plugin: 'taskpass', key: 'typed' } as const, null)
// a prompt a person sent; every other origin (taskpass, a notification, a schedule, a peer, a plugin) leaves the counters
const PERSON_ORIGINS = new Set(['composer', 'bridge', 'sdk', 'slack-ping'])
// the words /goal takes for clearing: https://code.claude.com/docs/en/goal
const GOAL_OFF = new Set(['clear', 'stop', 'off', 'reset', 'none', 'cancel'])

export const register: Register = (on, options) => {
  setAskMarks(options?.question_mark, options?.person_mark)
  on('session.start', async ($, e, next) => {
    try {
      await setHome($, e.cwd, 'start')
      await loadSettings($)
      await takeCarry($, await homeDir($))
      if (options?.font_patch === true) void patchFont($).catch(() => {})
    } catch {}
    await measure($).catch(() => {})
    await takeOver($, await homeDir($).catch(() => e.cwd), 'start').catch(() => {})
    void sweepChats($).catch(() => {})
    return next(e)
  })

  // a chat that ends (exit, /clear, resume) frees its plan's lease, within session.end's short bound
  on('session.end', async ($, e, next) => {
    try {
      const file = await boundFile($)
      if (file !== null) await releaseLease($, file)
    } catch {}
    return next(e)
  })

  // a /clear raises no session.start (2.1.333 typings): the cleared session takes its hand-over here
  on('classic.SessionStart', async ($, e, next) => {
    // a resumed chat that carries a title keeps it
    if (e.session_title !== undefined && e.session_title !== '') await keepTitle($, e.session_title).catch(() => {})
    if (e.source === 'clear') {
      // a /clear is a new session id with no session.start: its values are its own key's, or what the clear carried. Each step on
      // its own: one that fails must not keep the seed from the chat
      for (const step of [() => setHome($, e.cwd, 'clear'), () => dropCheck($), () => backHere($), () => loadSettings($), async () => takeCarry($, await homeDir($)), () => measure($)]) {
        try {
          await step()
        } catch {}
      }
      await takeOver($, await homeDir($).catch(() => e.cwd), 'clear').catch(() => {})
    }
    return next(e)
  })

  // fires after each main-thread turn when a unit moved: the context fill is pushed here, not polled
  on('session.measure', async ($, e, next) => {
    await measure($)
    return next(e)
  })

  // the first prompt that names one .task file binds the chat to it; a later mention of another file is a read, not a move
  on('prompt.submit', ($, e, next) => {
    if (e.origin?.kind === 'task-notification') {
      const id = NOTE_ID.exec(e.text)?.[1]
      if (id !== undefined) void setRunning($, rows => rows.filter(x => x.id !== id)).catch(() => {})
      return next(e)
    }
    void owe($).catch(() => {})
    void update($, asked, () => false)
    void update($, asks, () => [])
    void update($, lastSeen, () => null)
    void keepSeen($, null).catch(() => {})
    void update($, holding, () => null)
    // the prompt's own UserPromptSubmit returns the title
    const person = PERSON_ORIGINS.has(e.origin?.kind ?? '')
    if (person) {
      void update($, botTurn, () => false)
      void update($, ringing, () => false)
      // a slash command may run no turn, so it takes no boundary
      if (e.command === undefined) personFirst()
    }
    void (person ? resetRun($, e.text) : bindNamed($, e.text, false)).catch(() => {})
    if (e.command === undefined) void backHere($).catch(() => {})
    // set before next: next runs the UserPromptSubmit hooks. A slash command is no prompt to the model
    const mark = person && e.command === undefined ? e.text : null
    return update($, typed, () => mark)
      .catch(() => {})
      .then(() => next(e))
  })

  // one hook, the engine takes no second one without a matcher. The note is for the main loop alone: a subagent's
  // context is its own and it writes no handoff
  on('tool.call', async ($, e: any, next) => {
    const ran: any = await trackRun($, e, next)
    if (e.agentId !== undefined || ran?.deny !== undefined) return ran
    // a tool ran after a wait: the person answered it
    if (await read($, ringing)) await update($, ringing, () => false)
    await checkTool($).catch(() => {})
    const notes = [await planNote($, e), await midNote($)].filter((n): n is string => n !== null)
    return notes.length === 0 ? ran : { ...ran, context: [...(ran?.context ?? []), ...notes] }
  })

  // a turn's end: no tool of the main loop is left, the engine's own list replaces ours and the answer says whether it asked
  on('classic.Stop', async ($, e, next) => {
    try {
      const last = e.last_assistant_message
      const bare = typeof last === 'string' ? withoutBlock(last) : last
      await update($, asked, () => isAsk(bare))
      const lines = askLines(bare).reverse()
      await update($, asks, () => lines)
      await judgeQueued($, lines.length > 0)
      const cr = e.session_crons
      if (Array.isArray(cr)) await update($, crons, () => cr.length)
      const tasks = e.background_tasks
      if (Array.isArray(tasks)) {
        const now: number = await $.clock.now()
        await setRunning($, rows =>
          tasks.slice(0, MAX_RUNNING).map((t, i) => rows.find(x => x.id === t?.id) ?? taskRow(t, i, now)),
        )
      }
    } catch {}
    // before next(e): the plugin's own Stop hook (hooks.json) beneath reads the block
    try {
      await bindAsked($, e.last_assistant_message)
      const block = turnBlock(e.last_assistant_message)
      if (block !== null) await saveBlock($, block)
    } catch {}
    await turnSound($, 'stop', e.background_tasks, await read($, asked).catch(() => true))
    return next(e)
  })

  // a permission or idle wait: the person is needed. taskpass's own notify (plugin_notification) is no wait
  on('classic.Notification', async ($, e, next) => {
    if (e.notification_type !== 'plugin_notification') await turnSound($, 'notify')
    return next(e)
  })

  // display only: the model and the transcript keep the line; the screen gets the label in its place
  on('classic.MessageDisplay', async ($, e, next) => {
    const r = await next(e)
    // usage is read only for the delta that carries the line, not on every streamed flush
    const line = turnBlock(e.delta) !== null
    const text = shownWithout(e.delta, line && (await isOver($)), line ? await boundFile($).catch(() => null) : null)
    return text === e.delta ? r : { ...r, displayContent: text }
  })

  on('prompt.compose', async ($, e, next) => {
    const r = await next(e)
    return e.traits.includes('bare') ? r : { ...r, sections: [...r.sections, blockSection(askMark(), personMark())] }
  })

  // session_title is set once the chat has a custom title, a person's or an earlier one of ours
  on('classic.UserPromptSubmit', async ($, e, next) => {
    // Auto's own step, behind a question asked meanwhile: it does not start. The hold on the row says what Auto waits for
    if ((await read($, typed)) !== e.prompt && (await startQueued($, e.prompt))) return { block: QUEUE_BLOCK }
    const r0 = await next(e)
    // a person's prompt, the one prompt.submit just marked; taskpass's own continue skips that hook and gets no line
    let mark: string | null = null
    await update($, typed, (v: string | null) => {
      mark = v
      return null
    }).catch(() => {})
    const person = mark !== null && mark === e.prompt
    if (person) await overtake($)
    const focus = person ? await focusNote($, e.prompt) : null
    // a prompt that names a plan gets the focus note, never both
    const mode = person && focus === null ? await modeNote($) : null
    const gone = await goneNote($, e.prompt)
    await planBefore($, e.prompt)
    const notes = [focus ?? mode, gone, await overNote($)].filter((n): n is string => n !== null)
    const r = notes.length > 0 ? { ...r0, additionalContext: [...(r0.additionalContext ?? []), ...notes] } : r0
    if (e.session_title !== undefined && e.session_title !== '') {
      await keepTitle($, e.session_title).catch(() => {})
      return r
    }
    try {
      // a title a bind left with no turn end after it goes with this prompt
      const due = await takeDue($)
      const file = due === null ? ((await boundFile($)) ?? namedFile(e.prompt)) : null
      const title = due ?? (file !== null ? await chatTitle($, file) : null)
      if (title !== null) await markOwn($, title)
      return title !== null ? { ...r, sessionTitle: title } : r
    } catch {
      return r
    }
  })

  // Auto's own paths: what Edit and Write name
  on('tool.call', { tool: 'Edit' }, ($, e, next) => editTouched($, e, next))
  on('tool.call', { tool: 'Write' }, ($, e, next) => editTouched($, e, next, true))
  on('tool.call', { tool: 'NotebookEdit' }, ($, e, next) => editTouched($, e, next))

  // the block this chat writes is its own: a handoff-write call binds to that file. While Auto is on, the status entries the
  // command added are this chat's paths
  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    if (detaches(e.command ?? '')) await markDetached($)
    const written = e.agentId === undefined ? HANDOFF_WRITE.exec(e.command ?? '')?.[1] : undefined
    return written !== undefined ? handedOver($, e, next, written) : bindShell($, e, e2 => bashTouched($, e2, next))
  })
  on('tool.call', { tool: 'PowerShell' }, async ($, e, next) => {
    if (detachesPs(e.command ?? '')) await markDetached($)
    return bindShell($, e, e2 => bashTouched($, e2, next))
  })

  // a /rename that is not taskpass's, a person's above all (typed, or with no name so the engine makes one): taskpass never
  // writes over it. taskpass's own rename is let through (the test host runs it past this hook)
  on('command.run', { command: 'rename' }, async ($, e, next) => {
    const band = e.origin?.kind === 'plugin' && e.origin.name === 'taskpass'
    if (!band) await keepTitle($).catch(() => {})
    return next(e)
  })

  // no event says a goal ended: the args are all a mod sees, and an empty one only asks for the status
  on('command.run', { command: 'goal' }, async ($, e, next) => {
    const args = e.args.trim()
    void bindNamed($, args)
      .then(() => putTitle($))
      .catch(() => {})
    const startedAt = (await read($, reading))?.startedAt ?? 0
    const note: GoalNote | null = GOAL_OFF.has(args.toLowerCase()) ? null : { text: args.slice(0, MAX_GOAL_ARGS), startedAt, running: true }
    if (args !== '') await update($, goalNote, () => note)
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    if (options?.font_patch === true && e.agentId === undefined) void patchFont($).catch(() => {})
    const since = sendCount()
    // read at a stopped turn too, or the mark would hold back the turn after it
    const queued = e.agentId === undefined && (await stillQueued($))
    const r = await measure($)
    // a stopped turn too, and before Auto sends the next prompt, which carries the note
    if (e.agentId === undefined && (await planAfter($))) await sayFindings($, r.steps).catch(() => {})
    // the title a bind of this turn made: a turn end holds no turn, so the command may run
    if (e.agentId === undefined) await putTitle($).catch(() => {})
    // the bound chat's lease is renewed at each of its turn ends, or taken when free
    if (e.agentId === undefined) {
      const bound = await boundFile($).catch(() => null)
      if (bound !== null) await claimLease($, bound)
    }
    if (e.agentId !== undefined || e.reason !== 'answer') return next(e)
    let seen: Seen | null = null
    try {
      seen = seenOf(e.answer, r.blockFile)
      await update($, lastSeen, () => seen)
      await keepSeen($, seen)
    } catch {}
    // a goal's whole loop is one turn.complete, so its end lands here
    const g = await read($, goalNote)
    if (g?.running === true) {
      const ended: GoalNote = { ...g, running: false }
      await update($, goalNote, () => ended)
    }
    const s = await read($, settings)
    let held = false
    try {
      held = await untaken($)
    } catch {}
    const lines = askLines(typeof e.answer === 'string' ? withoutBlock(e.answer) : e.answer).reverse()
    if (!queued) await judgeCheck($, r, lines.length > 0, r.msg !== null && r.msg >= s.threshold).catch(() => {})
    if (!held && !queued) await actAuto($, r, s, lines, since, seen)
    return next(e)
  })

  // a pane's id is written out: the plugin scan does not follow an imported const. The same ids open the panes in src/ui.tsx
  on('ui.render', { component: 'AbovePrompt' }, ($, e, next) => drawRow($, e, next))

  on('ui.render', { component: 'Pane', requestId: 'sound' }, ($, e) => drawSound($, e))

  on('ui.render', { component: 'Pane', requestId: 'help' }, ($, e) => drawHelp($, e))

  on('ui.render', { component: 'Pane', requestId: 'context' }, ($, e) => drawContext($, e))

  on('ui.render', { component: 'Pane', requestId: 'tasks' }, ($, e) => drawTasks($, e))

  on('ui.render', { component: 'Pane', requestId: 'plans' }, ($, e) => drawPlans($, e))
}
