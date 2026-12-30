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
// tool.call adds and ends a row, a background task ends with the task-notification that says so, classic.Stop's background_tasks
// is the truth at each turn's end. [✓] shows when the answer ended on a question: one click approves the recommendation. A prod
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
// New chat opens an empty tab in VS Code. Only a verified clear can carry a prompt or goal automatically.
//
// Auto, off by default, acts under the guards in handOver(). On a plan file (one with "- [ ]" steps) it is the runner: under
// the threshold carryOn() sends the next open step after each answer; past it handOver() renews the chat as the project's [New
// tab]/[Clear] says: an empty tab with a hint in the source chat (default), or a /clear of the same chat (a new tab still when a cron or a
// detached process could outlive the clear). The run stops at the last step or a cap. What holds a run with a step left (a question,
// an unwritten block, a cooldown) shows in the Auto hover row and one toast; a press of Auto on an idle chat acts as
// its turn end. Files the chat left uncommitted ride in the seed, named, and pass to the next chat as its own; only changes
// that cannot be told apart hold a renewal. Past the threshold a question gets [Clear & answer]: the chat clears and the
// question waits in the prompt box for the person's answer. The switch, limit and count belong to the bound file
// (autoChat:<folder>#<file>).
//
// Title: <file name>·<n> for a plan named the new way (s36·local.md, isNewName). An old plan's is <code>-<stem>-<n>:
// the plan's 2-character code (its "Code: p7" line, written once if missing, or the T number of an old "ID: T234-..." line),
// the file name without .md and a trailing date, and which chat of that file this is. Made where the
// chat binds: a named prompt returns it as sessionTitle; every other bind runs /rename, from an event that holds no turn: the
// host refuses a command from a tool.call hook. Once per chat. A title already on the chat, a person's above all, is kept: an
// automatic title fills no session_title, so a filled one on a prompt or a resume, or a person's /rename, stays. taskpass's own that a
// /clear left on the chat follows the plan the new chat binds.
//
// Nothing is asked, toasted or opened while a subagent or a background call of this chat runs. Gap: a process a command starts
// by itself (&, nohup) is no task.
//
// Files. This one only wires events to src/, where each file imports only from the ones before it: text, plan, gone, block, title,
// plans (pure); store, place, bind, number, handoff; platform, cpu, sound, settings, running, own, log, send, auto; context, icons, plans-pane,
// ui, corner, command. The host follows $ into another file only through a function declaration, so a helper there that takes $ is
// never a const.
import { atom, read, update } from 'claude-code'
import type { Atom, Register } from 'claude-code'

import type { AutoChat, BandSettings, GoalNote, Hold, Seen } from '../types'
import { beginSession, cancelRetry, freshenClear, revokeClear, actAuto, backHere, finishingTurn, focusNote, forgetFirst, judgeQueued, noteBroken, noteReady, noteWord, overtake, personFirst, personSpoke, rearm, rememberTurn, resetRun, sayFindings, sendCount, startQueued, stillQueued, takeOver, untaken, wholeAnswer, wordAsk } from '../src/auto.ts'
import { bindNamed, bindShell, chatTitle, claimLease, HANDOFF_WRITE, keepTitle, markOwn, namedPlan, putTitle, releaseEnded, releaseLease, takeDue, watchFar } from '../src/bind.ts'
import { askKind, askLines, askMark, isAsk, personMark, redrawn, seenOf, setAskMarks, shownWithout, turnBlock, withoutBlock } from '../src/block.ts'
import { bindAsked, checkTool, dropCheck, judgeCheck } from '../src/check.ts'
import { blockSection, goneNote, isOver, keepSeen, midNote, modeNote, overNote, planAfter, planBefore, planNote, saveBlock, willSave } from '../src/handoff.ts'
import { loadCpu, stopCpu } from '../src/cpu.ts'
import { bashTouched, editTouched, handedOver } from '../src/own.ts'
import { boundFile, homeDir, measure, noteCompacted, past, priorSession, reloaded, setHome } from '../src/place.ts'
import { leaving } from '../src/left.ts'
import { patchFont, wakeBoard } from '../src/platform.ts'
import { detaches, detachesPs, MAX_RUNNING, noteRun, setRunning, taskRow, trackRun } from '../src/running.ts'
import { loadSettings } from '../src/settings.ts'
import { owe, turnSound } from '../src/sound.ts'
import { AUTO_DEFAULTS, DEFAULTS, MAX_GOAL_ARGS, sweepChats } from '../src/store.ts'
import { isNoteLine, writeNote } from '../src/note.ts'
import { drawPlans, reloadPlans } from '../src/plans-pane.tsx'
import { drawCorner, drawStatus, pressCorner, stopStatusBlink } from '../src/corner.tsx'
import { noteTurn, runWords } from '../src/command.ts'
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
// the bind of the prompt sent last. One that spells a folder out may bind the chat to a plan of another project, and until that has
// landed every reading goes by the start folder: the prompt's own notes and title wait for it
let landing: Promise<void> = Promise.resolve()
const SPELLS_FOLDER = /[\\/]\.task[\\/]/
// what the screen says in place of the step
const QUEUE_BLOCK = 'taskpass: your prompt came before this one, so it does not start. Auto looks at the plan again and sends what is next, or waits for you'
// the text of the prompt a person just sent, taken by its UserPromptSubmit: the focus line rides on a person's prompt alone
const typed: Atom<string | null> = atom({ plugin: 'taskpass', key: 'typed' } as const, null)
// a prompt a person sent; every other origin (taskpass, a notification, a schedule, a peer, a plugin) leaves the counters
const PERSON_ORIGINS = new Set(['composer', 'bridge', 'sdk', 'slack-ping'])
// the words /goal takes for clearing: https://code.claude.com/docs/en/goal
const GOAL_OFF = new Set(['clear', 'stop', 'off', 'reset', 'none', 'cancel'])

export const register: Register = (on, options) => {
  setAskMarks(options?.question_mark, options?.person_mark)
  on('session.start', async ($, e, next) => {
    const session = beginSession()
    try {
      await $.command.register({
        name: 'taskpass',
        description: 'Auto, its limit, Accept, the mode, the windows and the board',
        argumentHint: 'auto on|off · limit 5-100 · threshold 50-400 · accept on|off · findings on|off · cpu on|off · on|off · plan · sound · board · help',
        immediate: true,
      })
    } catch {}
    const was = await reloaded($).catch(() => null)
    try {
      await setHome($, e.cwd, 'start', undefined, session.active)
      await loadSettings($)
      if (options?.font_patch === true) void patchFont($).catch(() => {})
      void wakeBoard($).catch(() => {})
    } catch {}
    await measure($).catch(() => {})
    if (session.active() && was !== null) rearm($, await $.session.id(), was.headAt)
    void sweepChats($).catch(() => {})
    void loadCpu($).catch(() => {})
    return next(e)
  })

  // a chat that ends (exit, /clear, resume) frees its plan's lease, within session.end's short bound
  on('session.end', async ($, e, next) => {
    cancelRetry()
    stopStatusBlink()
    stopCpu()
    try {
      const file = await boundFile($)
      if (file !== null) await releaseLease($, file)
    } catch {}
    return next(e)
  })

  // a /clear raises no session.start (2.1.333 typings): the cleared session takes its hand-over here
  on('classic.SessionStart', async ($, e, next) => {
    const clear = e.source === 'clear'
    // Startup is handled by session.start. Compaction keeps the same session.
    const { active, receipt } = clear || e.source === 'resume'
      ? beginSession(clear ? e.session_id : undefined)
      : { active: () => true, receipt: null }
    const matches = async () => !!e.session_id && e.session_id === await $.session.id().catch(() => null) && active()
    if (!(await matches())) {
      if (active()) revokeClear()
      return next(e)
    }
    // session.end of the chat before stopped its timer
    void loadCpu($).catch(() => {})
    const keep = async () => {
      if (e.session_title !== undefined && e.session_title !== '') await keepTitle($, e.session_title)
    }
    // a clear's title is looked up in the chat's .task folder, so it waits for setHome
    if (!clear) await keep().catch(() => {})
    if (clear) {
      const prior = await priorSession($).catch(() => null)
      if (!active()) return next(e)
      const valid = receipt !== null && !!prior && prior === receipt.h.from
      if (!valid) revokeClear()
      for (const step of [() => setHome($, e.cwd, 'clear', valid ? receipt.h.cwd : undefined, active), async () => { if (prior !== null) await releaseEnded($, prior) }, keep, () => dropCheck($), () => backHere($), () => loadSettings($), () => measure($)]) {
        if (!(await matches())) return next(e)
        await step().catch(() => {})
      }
      if (valid && active()) await takeOver($, receipt).catch(() => {})
    } else if (e.source === 'resume' && await matches()) {
      await setHome($, e.cwd, 'start', undefined, active).catch(() => {})
      if (await matches()) await loadSettings($).catch(() => {})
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
      void noteRun($, e.text).catch(() => {})
      return next(e)
    }
    // the person's note line for a plan: UserPromptSubmit writes it and blocks it, so it is no prompt of the chat and nothing of
    // the turn moves: no question is dropped, no run starts over
    if (PERSON_ORIGINS.has(e.origin?.kind ?? '') && e.command === undefined && isNoteLine(e.text))
      return update($, typed, () => e.text)
        .catch(() => {})
        .then(() => next(e))
    // /taskpass is a press, no prompt: the open question and what Auto waits for stay
    if (e.command?.name === 'taskpass') return next(e)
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
      if (e.command === undefined) {
        personFirst()
        void personSpoke($).catch(() => {})
      }
    }
    landing = (person ? resetRun($, e.text) : bindNamed($, e.text, false)).catch(() => {})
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
    if (e.stop_hook_active !== true) forgetFirst()
    const last = wholeAnswer(e.last_assistant_message)
    try {
      const bare = typeof last === 'string' ? withoutBlock(last) : last
      await update($, asked, () => isAsk(bare))
      const lines = askLines(bare).reverse()
      await update($, asks, () => lines)
      await judgeQueued($)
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
      await bindAsked($, last)
      const block = turnBlock(e.last_assistant_message)
      if (block !== null) await saveBlock($, block)
    } catch {}
    // an answer that does not say if Auto may go on goes back once; the turn is not over then, so no sound
    const ask = e.stop_hook_active === true ? null : await wordAsk($, last).catch(() => null)
    if (ask !== null) {
      // as context: it asks for one more reply as a block does (measured on 2.1.357 and 2.1.358), and a terminal shows a block as a problem
      const r = await next(e)
      if (r.block === undefined) return { ...r, additionalContext: [...(r.additionalContext ?? []), ask] }
      forgetFirst()
      return r
    }
    // a clear that waits behind this turn hands over this answer
    await freshenClear($, last).catch(() => {})
    // a question only the person answers; one that Accept takes sends Auto on, so nobody waits
    let waits = false
    try {
      const kind = askKind(await read($, asks))
      const a = await read($, autoChat)
      waits = kind !== null && !(kind === 'reversible' && a.on && a.accept === true)
    } catch {}
    await turnSound($, 'stop', e.background_tasks, await read($, asked).catch(() => true), waits)
    return next(e)
  })

  // a permission or idle wait: the person is needed. taskpass's own notify (plugin_notification) is no wait
  // Claude Code compacted the chat by itself: the next turn end renews it. One the person asked for is their own choice, and a
  // subagent's context is its own
  on('classic.PostCompact', async ($, e: any, next) => {
    if (e?.trigger === 'auto' && e?.agent_id === undefined && e?.agentId === undefined) await noteCompacted($).catch(() => {})
    return next(e)
  })

  on('classic.Notification', async ($, e, next) => {
    if (e.notification_type !== 'plugin_notification') await turnSound($, 'notify')
    return next(e)
  })

  // display only: the model and the transcript keep the line; the screen gets the label in its place
  // nothing here may throw: a MessageDisplay hook that fails makes the engine show the delta as it came, the line with it
  // (2.1.357: "MessageDisplay hook flush … failed; displaying original delta"). A failure beneath counts as no change beneath
  on('classic.MessageDisplay', async ($, e, next) => {
    let r: Awaited<ReturnType<typeof next>> | undefined
    try {
      r = await next(e)
    } catch {}
    try {
      // usage is read only for the delta that carries the line, not on every streamed flush
      const line = turnBlock(e.delta) !== null
      const loud = line && (await isOver($).catch(() => false))
      const file = turnBlock(e.delta)?.file
      const kept = file === undefined || (await willSave($, file))
      const text = shownWithout(e.delta, loud, line ? await boundFile($).catch(() => null) : null, kept)
      return text === e.delta ? (r ?? {}) : { ...r, displayContent: text }
    } catch {
      return r ?? {}
    }
  })

  on('prompt.compose', async ($, e, next) => {
    const r = await next(e)
    return e.traits.includes('bare') ? r : { ...r, sections: [...r.sections, blockSection(askMark(), personMark())] }
  })

  // session_title is set once the chat has a custom title, a person's or an earlier one of ours
  on('classic.UserPromptSubmit', async ($, e, next) => {
    // the person's own note line: written into the plan, never sent to Claude
    if (isNoteLine(e.prompt) && (await read($, typed)) === e.prompt) {
      await update($, typed, () => null).catch(() => {})
      const said = await writeNote($, e.prompt)
      void reloadPlans($).catch(() => {})
      return { block: said }
    }
    // Auto's own prompt, overtaken by the person's: it does not start. That turn's end decides what goes next
    if ((await read($, typed)) !== e.prompt && (await startQueued($, e.prompt))) return { block: QUEUE_BLOCK }
    if (SPELLS_FOLDER.test(e.prompt)) await landing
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
    const has = e.session_title !== undefined && e.session_title !== ''
    // taskpass's own goes on: after a /clear it still names the plan of the chat before
    if (has && !(await keepTitle($, e.session_title).catch(() => false))) return r
    try {
      // a title a bind left with no turn end after it goes with this prompt; a chat that has one gets it at the turn end
      const due = has ? null : await takeDue($)
      const file = due === null ? ((await boundFile($)) ?? (await namedPlan($, e.prompt))) : null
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
    const written = e.agentId === undefined ? HANDOFF_WRITE.exec(e.command ?? '')?.[1] : undefined
    const run = () => watchFar($, e, e1 => (written !== undefined ? handedOver($, e1, next, written) : bindShell($, e1, e2 => bashTouched($, e2, next))))
    return detaches(e.command ?? '') ? leaving($, run) : run()
  })
  on('tool.call', { tool: 'PowerShell' }, async ($, e, next) => {
    const run = () => watchFar($, e, e1 => bindShell($, e1, e2 => bashTouched($, e2, next)))
    return detachesPs(e.command ?? '') ? leaving($, run) : run()
  })

  // a /rename that is not taskpass's, a person's above all (typed, or with no name so the engine makes one): taskpass never
  // writes over it. taskpass's own rename is let through (the test host runs it past this hook)
  on('command.run', { command: 'rename' }, async ($, e, next) => {
    const band = e.origin?.kind === 'plugin' && e.origin.name === 'taskpass'
    if (!band) await keepTitle($).catch(() => {})
    return next(e)
  })

  // /taskpass, typed by the person; from any other origin it does nothing. It answers no text: that would go into Claude's context
  on('command.run', { command: 'taskpass' }, async ($, e) => {
    if (PERSON_ORIGINS.has(e.origin?.kind ?? '')) await runWords($, e.args, e.presentation).catch(() => {})
    return {}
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

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      noteTurn(true)
      await rememberTurn($, e.turnId)
    }
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const since = sendCount()
    const owner = e.agentId === undefined ? await finishingTurn($, e.turnId) : null
    if (e.agentId === undefined && owner === null) return next(e)
    if (e.agentId === undefined) noteTurn(false)
    if (e.agentId === undefined) void loadCpu($).catch(() => {})
    if (options?.font_patch === true && e.agentId === undefined) void patchFont($).catch(() => {})
    const answer = e.agentId === undefined ? wholeAnswer(e.answer) : e.answer
    if (e.agentId === undefined) forgetFirst()
    // read at a stopped turn too, or the mark would hold back the turn after it
    const queued = e.agentId === undefined && (await stillQueued($))
    const r = await measure($)
    if (e.agentId === undefined && owner !== await $.session.id().catch(() => null)) return next(e)
    // a stopped turn too, and before Auto sends the next prompt, which carries the note
    const plan = e.agentId === undefined ? await planAfter($) : { closed: false, wrote: false }
    if (plan.closed) await sayFindings($, r.steps).catch(() => {})
    // the title a bind of this turn made: a turn end holds no turn, so the command may run
    if (e.agentId === undefined) await putTitle($).catch(() => {})
    // the bound chat's lease is renewed at each of its turn ends, or taken when free
    if (e.agentId === undefined) {
      const bound = await boundFile($).catch(() => null)
      if (bound !== null) await claimLease($, bound)
    }
    if (e.agentId === undefined) await noteBroken($, e.reason !== 'answer').catch(() => {})
    if (e.agentId !== undefined || e.reason !== 'answer') return next(e)
    let seen: Seen | null = null
    try {
      seen = seenOf(answer, r.blockFile)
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
    const lines = askLines(typeof answer === 'string' ? withoutBlock(answer) : answer).reverse()
    const stopped = await noteWord($, answer).catch(() => true)
    if (plan.wrote && !stopped && lines.length === 0) await noteReady($, r.steps).catch(() => {})
    if (!queued) await judgeCheck($, r, lines.length > 0 || stopped, past(r, s)).catch(() => {})
    if (!held && !queued && owner && owner === await $.session.id()) await actAuto($, owner, r, s, lines, since, seen)
    return next(e)
  })

  // an answer drawn from the stored message, as on a window reload, a resume or a reopened chat: the stored message keeps the
  // line, MessageDisplay changed the stream only. Drawing only, as there. No $ call and no state read: one pass over the
  // block's end, so a long chat drawn anew costs one hop a block; the label names the file and does not say saved, which nothing here tells
  on('ui.render', { component: 'AssistantMessage' }, ($, e, next) => {
    let text: string = e.props.text
    try {
      text = redrawn(e.props.text)
    } catch {}
    return text === e.props.text ? next(e) : next({ ...e, props: { ...e.props, text } })
  })

  // a pane's id is written out: the plugin scan does not follow an imported const. The same ids open the panes in src/ui.tsx
  on('ui.render', { component: 'AbovePrompt' }, ($, e, next) => drawRow($, e, next))

  on('ui.render', { component: 'BesidePrompt' }, ($, e, next) => drawCorner($, e, next))

  on('ui.render', { component: 'StatusLine' }, ($, e, next) => drawStatus($, e, next))

  // the corner's own module says which part was clicked: a word of a fixed list, nothing else is taken
  on('ui.message', { element: 'status-cursor' }, async ($, e, next) => {
    await pressCorner($, e.data).catch(() => {})
    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: 'sound' }, ($, e) => drawSound($, e))

  on('ui.render', { component: 'Pane', requestId: 'help' }, ($, e) => drawHelp($, e))

  on('ui.render', { component: 'Pane', requestId: 'context' }, ($, e) => drawContext($, e))

  on('ui.render', { component: 'Pane', requestId: 'tasks' }, ($, e) => drawTasks($, e))

  on('ui.render', { component: 'Pane', requestId: 'plans' }, ($, e) => drawPlans($, e))
}
