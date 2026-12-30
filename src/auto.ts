// Auto: after a turn it sends the plan's next step, or renews the chat past the threshold, or holds and says why.
import { atom, read, update } from 'claude-code'
import type { Atom } from 'claude-code'

import type { AutoChat, AutoError, AutoLog, BandSettings, Busy, Check, FullWhy, Handover, Hold, NoClear, Queued, Reading, Run, Seen, Stale, Steps } from '../types'
import { bind, bindNamed, claimLease, drivenByOther, holdsLease, leaseHolder, namedPlan, putTitle, releaseLease } from './bind.ts'
import { askKind, askLines, autoWord, fresh, joined, seenOf, withoutBlock } from './block.ts'
import { dropCheck, farPlans, knownPlan, planFault, showCheck } from './check.ts'
import { behindNote, hasAnswered, seenNow, transcriptAnswer } from './handoff.ts'
import { holdText, leftText, logAuto, logCount, noClearText, OTO_COOLDOWN_MS, saneAutoLog, stopText } from './log.ts'
import type { RunStop } from './log.ts'
import { addTouched, ownDirty, ownDirtyWhy, ownNote, saneTouched, UNKNOWN_OWN_NOTE } from './own.ts'
import { autoHome, boundBlock, boundFile, findTaskDir, homeDir, inFolder, inPlace, measure, otherDir, past, showRun } from './place.ts'
import { canLook, DETACHED_MS, leftAlive } from './left.ts'
import { notWindows, openChat, thisWindow } from './platform.ts'
import { busyNow, idle } from './running.ts'
import { loadSound, playTone, volOf } from './sound.ts'
import { ACCEPT_LAST_SEED, ACCEPT_SEED, acceptText, checkText, checkToast, continueText, endText, goalArgs, heldText, LAST_SEED, PLAN_TEXT, stepOut } from './send.ts'
import { autoOn, boundAuto, countAct, setAuto } from './settings.ts'
import { AUTO_DEFAULTS, autoKey, autoLogKey, DEFAULTS, detachedMark, applySettings, dropHandover, foundFull, HANDOVER, HANDOVER_TTL_MS, markKey, nextFound, ownerOf, putHandover, quiet, RUN_MAX_SAME, runKey, saneAuto, saneHandover, saneMark, saneRun, slots, handoverKey, takeSlot, thrice, touchedKey, autoFull, withAct, withRenewal, RUN_MAX_SENT } from './store.ts'
import type { Slot } from './store.ts'
import { age, NL, rootOf, SAFE_FILE, samePath } from './text.ts'
import { namesProd } from './waits.ts'

// one value under one key: the plugin scan wants each file that reads or writes a state value to name it in a const of its own
const settings: Atom<BandSettings> = atom({ plugin: 'taskpass', key: 'settings' } as const, DEFAULTS)
const autoChat: Atom<AutoChat> = atom({ plugin: 'taskpass', key: 'autoChat' } as const, AUTO_DEFAULTS)
const crons: Atom<number> = atom({ plugin: 'taskpass', key: 'crons' } as const, 0)
const botTurn: Atom<boolean> = atom({ plugin: 'taskpass', key: 'botTurn' } as const, false)
const ringing: Atom<boolean> = atom({ plugin: 'taskpass', key: 'ringing' } as const, false)
const asks: Atom<string[]> = atom({ plugin: 'taskpass', key: 'asks' } as const, [])

// what held the run at the last turn end, and the question lines the last answer ended on, in order; a person's prompt clears both
const holding: Atom<Hold | null> = atom({ plugin: 'taskpass', key: 'holding' } as const, null)
// this chat opened a tab that goes on with the plan: its own reading of the switch goes old there, so the row shows none. A prompt
// sent here, a clear or a tab that took nothing ends it; a new process too, and then the row reads the switch once
const movedOn: Atom<boolean> = atom({ plugin: 'taskpass', key: 'movedOn' } as const, false)
// the chat that drives the bound plan, named when the hold is 'driver'
const driver: Atom<string | null> = atom({ plugin: 'taskpass', key: 'driver' } as const, null)
// the check a press of Auto asks for (checkText): due = the session and file that still owe it, done = the session that had it with
// no prompt of the person since, so a second press asks for none. Atoms: a new process drops them, and then the next step goes unchecked
const checkDue: Atom<{ id: string; file: string } | null> = atom({ plugin: 'taskpass', key: 'checkDue' } as const, null)
const check: Atom<Check | null> = atom({ plugin: 'taskpass', key: 'check' } as const, null)
const checkDone: Atom<string | null> = atom({ plugin: 'taskpass', key: 'checkDone' } as const, null)
const unplanned: Atom<string | null> = atom({ plugin: 'taskpass', key: 'unplanned' } as const, null)
// the session asked at the plan's end for defects nobody wrote down (endText), with no prompt of the person since
const endAsked: Atom<string | null> = atom({ plugin: 'taskpass', key: 'endAsked' } as const, null)
// the same ask where every open step is on hold (heldText): session, file and closed steps. Auto stays on there, so the person's
// prompt does not clear it, or each one would bring the ask again: only a step closed since does
const heldAsked: Atom<string | null> = atom({ plugin: 'taskpass', key: 'heldAsked' } as const, null)
const heldMark = (id: string, file: string, steps: Steps) => `${id}#${file}#${steps.done}`
// what the last answer said to Auto (autoWord), which acts on `go` alone. 'spoke' = the person wrote, and Auto sent nothing since;
// 'stopped' = the answer to them said stop, 'waits' = it said wait: nothing goes, also at the turn end of a background task, until they
// write again or press Auto. 'wait' = an answer to no person said either, 'none' = the answer said nothing: both hold until the next turn end
type LastWord = 'spoke' | 'stopped' | 'waits' | 'wait' | 'none' | null
const lastWord: Atom<LastWord> = atom({ plugin: 'taskpass', key: 'lastWord' } as const, null)
// the session whose last turn broke off, null once one ends with an answer
const brokeOff: Atom<string | null> = atom({ plugin: 'taskpass', key: 'brokeOff' } as const, null)
// Auto's last prompt until the next turn end; overtaken = a person's prompt runs before it
const inQueue: Atom<Queued | null> = atom({ plugin: 'taskpass', key: 'inQueue' } as const, null)
// the overtaken prompt that must not start: the end of the person's turn before it decides anew
const stale: Atom<Stale | null> = atom({ plugin: 'taskpass', key: 'stale' } as const, null)
// a bound chat drifts off its plan: each prompt a person sends names the plan and its first open step. Bounded {1..300}
// characters, about 80 tokens a prompt
const MAX_FOCUS_CHARS = 300
const FOCUS_ASK = 'Before work outside it, say so in one line and suggest a new chat.'
// a typed `continue from .task/<file>.md` with no step is a person's prompt: with Auto on it is told the Auto rules hold
const FOCUS_AUTO = ' Auto is on for this plan: the Auto run rules of the system prompt apply.'
// on top of the bound, with Auto on only: about 50 tokens. The rule is in the system prompt too; next to the prompt it is
// not missed, and a chat opened before an update keeps the system prompt it began with
const STOP_ASK = ' End the answer on `<!-- Auto: go -->`, or with a handoff line on `Auto: go` inside it. If this prompt says to stop, wait or pause, or that the person closes the chat, end it on `Auto: stop` in place of go.'
// an Order line that disagrees with the boxes (src/plan-order.mjs): the model fixes the file, Auto sends nothing
const focusDrift = (drift: string) => ` The plan's Order line and its boxes disagree (${drift}): move the box so the file order is the run order.`
export function focusText(file: string, step: string | null, auto = false, drift: string | null = null): string | null {
  if (!SAFE_FILE.test(file)) return null
  const ask = auto ? `${FOCUS_ASK}${FOCUS_AUTO}` : FOCUS_ASK
  const tail = drift !== null ? `${focusDrift(drift)} ${ask}` : ` ${ask}`
  const bare = `taskpass: this chat's file is .task/${file}.${tail}`
  if (step === null || step === '') return bare
  const head = `taskpass: this chat's plan is .task/${file}, first open step: `
  const room = MAX_FOCUS_CHARS - head.length - tail.length - 1
  const one = step.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim()
  if (room < 20 || one === '') return bare
  const cut = one.length > room ? `${one.slice(0, room - 1)}…` : one
  return `${head}${cut}.${tail}`
}
// the file named by the bond, or by the prompt that is binding the chat now (its bind may not have landed yet)
export async function focusNote($: any, prompt: string): Promise<string | null> {
  try {
    if (await quiet($)) return null
    const file = (await boundFile($)) ?? (await namedPlan($, prompt))
    const dir = file !== null ? await findTaskDir($) : null
    if (file === null || dir === null) return null
    const block = await boundBlock($, dir, file)
    const on = await autoOn($).catch(() => false)
    const auto = on && block?.steps?.next != null
    const text = block === null ? null : focusText(file, block.steps?.next ?? null, auto, block.steps?.orderDrift ?? null)
    // the folder of another project's plan comes on top of the bound
    return text === null ? null : `${await inPlace($, text)}${on && (auto || (block?.steps?.open ?? 0) > 0) ? STOP_ASK : ''}`
  } catch {
    return null
  }
}

// a chat past the threshold inside the cooldown is tried once more when the cooldown ends, not left to stop. One retry per turn
// end, never from a retry; the person's prompt or the next turn end cancels it. Module memory: a reload or an engine restart
// drops it and the next turn end decides as before. Bounds {1 s..OTO_COOLDOWN_MS} + 1 s slack
let retry: { cancel: () => void; raised?: () => void } | null = null
export function cancelRetry(): void {
  const r = retry
  retry = null
  try {
    r?.cancel()
  } catch {}
}
// headAt = the last commit as the hold saw it, as in waitRoom
function armRetry($: any, owner: string, since: number, waitMs: number, headAt: number | null, lines: string[], seen: Seen | null): void {
  if (since !== sendCount()) return
  cancelRetry()
  const ms = Math.min(Math.max(Math.ceil(waitMs), 1_000), OTO_COOLDOWN_MS) + 1_000
  const mine = { cancel: () => {} }
  retry = mine
  const timer = $.clock.after(ms, () => {
    if (retry !== mine) return
    retry = null
    void (async () => {
      if (await $.session.id() !== owner) return
      const r = await measure($)
      await actAuto($, owner, { ...r, headAt: headAt ?? r.headAt }, await read($, settings), lines, since, seen, true)
    })().catch(() => {})
  })
  mine.cancel = () => timer?.cancel?.()
}

// a chat whose plan reached its own limit waits in place of a retry until older acts are over 24 hours old: it looks at the clock {1 s..30 min}
// apart, 48 looks a day at most, since one long timer would be off after a sleep of the machine. Cancelled and lost as a retry
// is. headAt = the last commit as the hold saw it: one that another chat makes meanwhile does not make this chat's block old.
// Each look reads the plan's number too, so one raised in another window ends the wait. A press in this chat looks RAISED_MS after
// the last one: a click takes the next number only, and the first of several must not clear the chat under the person's hand
const DAY_LOOK_MS = 30 * 60_000
const RAISED_MS = 3_000
const HOUR_MS = 60 * 60_000
function waitRoom($: any, owner: string, since: number, r: Reading, lines: string[], seen: Seen | null): void {
  if (since !== sendCount()) return
  cancelRetry()
  const mine: NonNullable<typeof retry> = { cancel: () => {} }
  retry = mine
  let last: unknown = null
  const look = (ms: number) => {
    mine.cancel()
    const timer = $.clock.after(ms, () => {
      void (async () => {
        const at: number = await $.clock.now()
        const a = await boundAuto($)
        if (await $.session.id() !== owner || retry !== mine || timer !== last) return
        if (a === null || autoFull(a, at)) return look(untilLook(at))
        const next = { ...(await measure($)), headAt: r.headAt }
        if (retry !== mine || timer !== last) return
        retry = null
        // what holds it now (work that runs, a cooldown) gets its own wait
        await actAuto($, owner, next, await read($, settings), lines, since, seen)
      })().catch(() => {
        // a look that failed is no end of the wait
        if (retry === mine && timer === last) look(DAY_LOOK_MS)
      })
    })
    last = timer
    mine.cancel = () => timer?.cancel?.()
  }
  mine.raised = () => look(RAISED_MS)
  look(untilLook(r.at))
}
// acts are kept by the hour
const untilLook = (now: number) => Math.min(HOUR_MS - (now % HOUR_MS), DAY_LOOK_MS) + 1_000

// the person picks the plan's number: a chat that waits at the old one looks again
export async function setLimit($: any, fn: Parameters<typeof setAuto>[1]): Promise<void> {
  await setAuto($, fn)
  retry?.raised?.()
}

// A terminal has no tab to turn to, so there a detached mark ends by age: a process a command left behind this long ago is named
// to the next chat in the seed, in place of holding this one for good (on 2026-12-24 a nohup job that ended by itself after 240 s
// held a terminal chat for 8 h). In VS Code the mark still turns the clear into a new tab. The hold looks again by itself when
// the mark is old enough: no turn end may come to do it. Where the commands' ends are known it looks each 5 min whether a process
// of theirs still lives, 6 looks at most, and clears once none does. One timer {1 s..30 min}, cancelled and lost as a retry is
const LOOK_MS = 5 * 60_000
const detachedNote = (ms: number) => `A command of the previous chat, run ${age(ms)} ago, may have left a process running: check it before you start it again or count on it.`
function waitDetached($: any, owner: string, since: number, r: Reading, lines: string[], seen: Seen | null, at: number): void {
  if (since !== sendCount()) return
  cancelRetry()
  const mine = { cancel: () => {} }
  retry = mine
  void (async () => {
    const left = Math.min(Math.max(at + DETACHED_MS - r.at, 0), DETACHED_MS)
    const ms = (await canLook($, r.at)) ? Math.min(left, LOOK_MS) : left
    if (retry !== mine) return
    const timer = $.clock.after(ms + 1_000, () => {
      void (async () => {
        const now: number = await $.clock.now()
        if (await $.session.id() !== owner) return
        const alive = now - at < DETACHED_MS && (await leftAlive($, now))
        if (retry !== mine) return
        if (alive) return waitDetached($, owner, since, { ...r, at: now }, lines, seen, at)
        retry = null
        const next = { ...(await measure($)), headAt: r.headAt }
        await actAuto($, owner, next, await read($, settings), lines, since, seen, true)
      })().catch(() => {})
    })
    mine.cancel = () => timer?.cancel?.()
  })().catch(() => {})
}

// a reload that brings new code starts the module over, its timers with it, and no turn end may come (seen 2026-12-24):
// an idle chat with Auto on decides once more, as at its last turn end. What held it then is in atoms, which a reload keeps, so a question,
// a stop or a wait still holds, and is said again. Not for a chat opened anew (reloaded), one that broke off its last turn, or one whose
// plan went on in a tab. The command itself counts as work, so it looks {1..15} times, 2 s apart, until the chat is idle; a turn that runs
// longer decides at its own end, and a prompt of the person cancels this as it does a retry
const REARM_LOOKS = 15
const REARM_LOOK_MS = 2_000
export function rearm($: any, owner: string, headAt: number | null, tries = 1): void {
  cancelRetry()
  const mine = { cancel: () => {} }
  retry = mine
  const timer = $.clock.after(REARM_LOOK_MS, () => {
    void (async () => {
      if (await $.session.id() !== owner) return
      const state = (await $.session.info()).state?.status
      if (retry !== mine) return
      if (state !== 'idle') return void (tries < REARM_LOOKS ? rearm($, owner, headAt, tries + 1) : cancelRetry())
      const since = sendCount()
      if ((await boundAuto($))?.on !== true || (await read($, movedOn)) || (await read($, brokeOff)) === (await $.session.id())) return
      if (await $.session.id() !== owner) return
      const r = await measure($)
      const seen = await seenNow($, r.blockFile)
      if (seen === null || retry !== mine) return
      await update($, holding, () => null)
      await actAuto($, owner, { ...r, headAt: headAt ?? r.headAt }, await read($, settings), seen.asks, since, seen)
    })().catch(() => {})
  })
  mine.cancel = () => timer?.cancel?.()
}
// the last turn of this session ended with no answer, as one the person stopped does
export async function noteBroken($: any, broke: boolean): Promise<void> {
  const id: string | null = broke ? await $.session.id() : null
  await update($, brokeOff, () => id)
}

// A renewal refused because work of this chat still runs gets one more look: no turn end may come when that work never reports
// (on 2026-12-24 background work of a subagent held a chat for 8 h and nothing said so). After RUNNING_TELL_MS with the chat still
// busy the person is told once, by a toast and the turn sound; work that ended meanwhile lets the renewal go. Never a clear by
// itself: a clear could take running work with it. One timer of 30 min, cancelled and lost as a retry is
export const RUNNING_TELL_MS = 30 * 60_000
function waitRunning($: any, owner: string, since: number, r: Reading, lines: string[], seen: Seen | null): void {
  if (since !== sendCount()) return
  cancelRetry()
  const mine = { cancel: () => {} }
  retry = mine
  const timer = $.clock.after(RUNNING_TELL_MS + 1_000, () => {
    if (retry !== mine) return
    retry = null
    void (async () => {
      if (await $.session.id() !== owner) return
      const next = { ...(await measure($)), headAt: r.headAt }
      if (await $.session.id() !== owner) return
      if (await idle($, next)) {
        return void (await actAuto($, owner, next, await read($, settings), lines, since, seen, true))
      }
      const busy = await busyNow($)
      $.ui.toast(`taskpass: Auto has waited ${age(RUNNING_TELL_MS)} for work of this chat that still runs (${Math.max(busy.calls, busy.agents)} running). It clears nothing by itself: stop that work or clear the chat yourself`)
      const c = await loadSound($)
      if (c.on) playTone($, c.tone, volOf(c))
    })().catch(() => {})
  })
  mine.cancel = () => timer?.cancel?.()
}

// a renewal the store refused is tried once more by itself: no turn end may come to do it
const STORE_RETRY_MS = 30_000
// [oto]: every guard must hold, else nothing happens and the person decides. Past the threshold with Auto on, what held it
// comes back for the hover row; a running job or a stop that turned Auto off is null, the gear or the toast already says it
let preparing = false
export function revokeClear(): void {
  pendingClear = null
}

async function handOver($: any, owner: string, r: Reading, s: BandSettings, lines: string[], since: number, seen: Seen | null = null, retried = false): Promise<Hold | null> {
  if (preparing || pendingClear?.recipient === null) return null
  preparing = true
  try { return await prepareRenewal($, owner, r, s, lines, since, seen, retried) }
  finally { preparing = false }
}

// a plan has steps; boxOnly = the block names something open, so its first open box alone goes out; accepting = the questions go along,
// accepted
type Hand = { plan: boolean; boxOnly: boolean; accepting: boolean }
const isPlan = (r: Reading): boolean => r.steps !== null && r.steps.open + r.steps.done + (r.steps.findings?.total ?? 0) > 0
// what an answer and its block let a renewal hand over, or what holds it
function handOf(r: Reading, file: string | null, lines: string[], seen: Seen | null, accept: boolean, full: boolean): Hand | Hold {
  const steps = r.steps
  const plan = isPlan(r)
  // the step a renewal would hand over may be the wrong one: same hold as carryOn
  if (plan && steps!.orderDrift !== undefined) return 'order'
  // an answer with a question waits for its person, whatever the block says, unless the person let Auto accept a reversible one: then the chat
  // renews and the seed carries the questions and the accept. The block names the question as open, so only its freshness
  // counts then
  const kind = askKind(lines)
  const accepting = plan && kind === 'reversible' && accept
  if (kind !== null && !accepting) return kind === 'person' ? 'person' : 'question'
  // the next chat would work the finding this one may not
  if (full) return 'findings'
  if (!fresh(r)) return 'block'
  const boxOnly = !r.blockClear && !accepting
  if (boxOnly) {
    if (!plan || !steps!.next || !r.boxOnly || lines.length || file !== r.blockFile ||
        (r.boxOnly.next !== null && seen?.next !== r.boxOnly.next)) return 'block'
    // Only the box goes out. A local working directory in the discarded hint can contain "prod".
    const hint = r.boxOnly.next?.replace(/(?:^|\s)-C [a-z]:[\\/][\w./\\-]+(?=\s|$)/gi, ' ') ?? ''
    if (namesProd(steps!.next, file) || namesProd(hint, file)) return 'prod'
  }
  return { plan, boxOnly, accepting }
}
// a plan hands over the answer's own Next where the plan's order allows it, else its first open step, and never a /goal: a
// goal loop is one turn end the threshold cannot enter. Same order as carryOn
// the answer goes word for word with or without a handoff line (a block written by handoff-write leaves none); with it
// carried, its own ➡️ line is the Next before the first open box
async function seedText($: any, r: Reading, lines: string[], seen: Seen | null, { plan, boxOnly, accepting }: Hand, note: string): Promise<string> {
  const last = !boxOnly && plan && seen !== null && seen.last !== '' ? seen.last : null
  const next = boxOnly ? r.steps!.next : plan ? await stepOut($, r.blockFile, seen?.next ?? null, r.steps!.next) : null
  const head = next !== null && !namesProd(next, r.blockFile) ? `${continueText(r.blockFile)}: ${next}` : continueText(r.blockFile)
  const carried = last !== null ? [LAST_SEED, last, ...(accepting ? [ACCEPT_LAST_SEED] : [])] : accepting ? [ACCEPT_SEED, ...lines] : []
  if (boxOnly) carried.push('Work only on the named box. All held steps and approvals remain pending. No approval was given.')
  return [await inPlace($, head), ...carried, ...[note, plan ? await behindNote($, r.blockFile) : ''].filter(x => x !== '')].join(NL)
}
// what stands in the next chat's prompt box where the person has the word: the question to answer, else the plan alone
async function boxText($: any, file: string, lines: string[], note: string): Promise<string> {
  const asked = lines.length > 0
  return [
    await inPlace($, continueText(file)),
    ...(asked ? ['The previous chat stopped on this question:', ...lines] : []),
    ...[note, await behindNote($, file)].filter(x => x !== ''),
    ...(asked ? ['My answer: '] : []),
  ].join(NL)
}

async function prepareRenewal($: any, owner: string, r: Reading, s: BandSettings, lines: string[], since: number, seen: Seen | null = null, retried = false): Promise<Hold | null> {
  if (s.mode === 'off' || !past(r, s)) return null
  const steps = r.steps
  const plan = isPlan(r)
  // a plan's end is no renewal: carryOn turns Auto off
  if (plan && steps!.next === null) return null
  if (await $.session.id() !== owner) return null
  const cwd: string = await homeDir($)
  const file = await boundFile($)
  const a = saneAuto(await $.store.get(autoKey(await autoHome($), file)).catch(() => null)) ?? (await read($, autoChat))
  if (!a.on) return null
  const sid: string = await $.session.id()
  if (sid !== owner || since !== sendCount()) return null
  const log = (route: AutoLog['route'], why: { hold?: Hold; why?: FullWhy; error?: AutoError; busy?: Busy; noClear?: NoClear } = {}) =>
    logAuto($, sid, { at: r.at, route, ...why, ...(r.compacted === true ? { compacted: true as const } : {}), msg: r.msg, threshold: s.threshold })
  const held = async (hold: Hold, why: FullWhy | null = null): Promise<Hold> => {
    await log('none', { hold, ...(why !== null ? { why } : {}) })
    return hold
  }
  // I1: only the plan's driver renews; the claim renews its lease
  const lease = file !== null ? await claimLease($, file) : null
  if (file !== null && lease === null) {
    await noteDriver($, file)
    return held('driver')
  }
  if (!(await idle($, r))) {
    await log('none', { error: 'running', busy: await busyNow($) })
    if (!retried) waitRunning($, owner, since, r, lines, seen)
    return null
  }
  const hand = handOf(r, file, lines, seen, a.accept === true, foundFull(steps, await runOf($, file), a))
  if (typeof hand === 'string') return held(hand)
  if (r.at - a.lastAt < OTO_COOLDOWN_MS) {
    if (!retried) armRetry($, owner, since, OTO_COOLDOWN_MS - (r.at - a.lastAt), r.headAt, lines, seen)
    return held('cooldown')
  }
  const on: string[] = await $.session.surfaces().catch(() => [])
  // a terminal has no tab to open: a renewal there is a clear, whatever New tab / Clear says
  const term = !on.includes('vscode') && on.includes('terminal')
  if (!term && !on.includes('vscode')) return held('surface')
  if (autoFull(a, r.at)) {
    // the number on the plan's button is the only limit: no count is kept over all projects, or a busy project stops
    // the others. Auto stays on, or a run at night ends here
    waitRoom($, owner, since, r, lines, seen)
    return held('daylimit')
  }
  // the files this chat left go on, named, as the next chat's own; another chat's dirty files are that chat's
  const own = await ownDirtyWhy($)
  if ('why' in own) return held('unknown', own.why)
  const note = ownNote(own)
  const text = await seedText($, r, lines, seen, hand, note)
  const goal = plan || r.blockGoal === null ? null : await inPlace($, goalArgs(r.blockGoal, r.blockFile))
  const far = await otherDir($)
  // route B: the same chat clears itself only when the person picked Clear for this project, and never when a cron or a
  // detached process of it could outlive the clear, nor over a draft in the prompt box
  const wants = term || s.renew === 'clear'
  const first = wants ? await whyNoClear($, sid, plan) : null
  // in a terminal a mark of DETACHED_MS or more no longer holds, nor one whose commands left nothing alive; what else forbids the
  // clear still does, and the seed names the command either way
  const markAt = term && first !== null && first.why === 'detached' ? first.at : undefined
  const agedMs = markAt !== undefined && (r.at - markAt >= DETACHED_MS || !(await leftAlive($, r.at))) ? Math.max(r.at - markAt, 0) : null
  const noClear = agedMs !== null ? await whyNoClear($, sid, plan, true) : first
  const clear = wants && noClear === null
  if (term && noClear !== null) {
    await log('none', { hold: 'noclear', noClear })
    const passes = noClear.why === 'detached' && noClear.at !== undefined
    if (noClear.why === 'draft') waitDraft($, owner, since, r, lines, seen)
    if (passes && !retried) waitDetached($, owner, since, r, lines, seen, noClear.at!)
    return passes ? 'detached' : 'noclear'
  }
  if (!clear && (await notWindows($)) !== null) return held('platform')
  const win = clear ? null : await thisWindow($)
  // a tab the router could open in another project's window is no renewal: the person reopens this window (a new number)
  if (win !== null && win.clash !== null) return held('window')
  const windowId = win === null ? null : win.id
  const tail = agedMs !== null ? [detachedNote(agedMs)] : []
  const handover: Handover = {
    cwd,
    at: r.at,
    text: [text, ...tail].join(NL),
    goal,
    file: r.blockFile,
    ...(far !== null ? { dir: far } : {}),
    via: 'clear',
    from: sid,
    ...(own.files.length > 0 ? { own: own.files } : {}),
  }
  if (owner !== sid || sid !== await $.session.id() || !takeSend(since)) return null
  const turn = sendCount()
  // nothing of a renewal that does not go out stays behind for a chat that starts meanwhile
  const undo = async () => {
    if (!clear) return
    await dropHandover($, handover).catch(() => {})
  }
  // I4 at the act: the lease is freed for the chat that takes the hand-over, only while this chat still holds its token.
  // A failed open below leaves it free: this chat's next claim takes it back with the same token
  try {
    if (file !== null && lease !== null && !(await releaseLease($, file, lease.token))) {
      if (!(await holdsLease($, file, lease.token))) return held('driver')
      throw new Error('the lease was not written')
    }
    if (clear) {
      await putHandover($, handover)
    }
  } catch {
    await undo()
    await log('none', { error: 'store' })
    if (!retried) armRetry($, owner, turn, STORE_RETRY_MS, r.headAt, lines, seen)
    else $.ui.toast('taskpass: Auto could not renew this chat, its store refused twice. The chat stays as it is')
    return null
  }
  // the person wrote while the records were written: their prompt runs here, its turn end decides again
  if (clear && await hasDraft($)) {
    await undo()
    await log('none', { hold: 'noclear', noClear: { why: 'draft' } })
    if (term) waitDraft($, owner, turn, r, lines, seen)
    return 'noclear'
  }
  if (sid !== await $.session.id() || sendCount() !== turn) {
    beaten++
    await undo()
    return null
  }
  await setAuto($, x => withRenewal(x, r.at))
  if (clear) {
    // A queued clear can outlive this turn. Its record belongs to the session it clears.
    await log('clear')
    if (await hasDraft($) || sid !== await $.session.id() || sendCount() !== turn) {
      await undo()
      return null
    }
    pendingClear = { settings: { ...s }, h: handover, turn, sig: r.sig, tail, finding: steps?.finding === true, recipient: null }
    watchTaken($, sid, handover)
    // a turn behind it may have changed what it hands over
    void $.command.run({ command: 'clear' }).catch(() => refused($, sid, pendingClear?.h.from === sid ? pendingClear.h : handover).catch(() => {}))
    return null
  }
  if (owner !== await $.session.id() || turn !== sendCount()) return null
  const opened = windowId !== null && await openChat($, null, windowId)
  if (owner !== await $.session.id() || turn !== sendCount()) return null
  if (opened) {
    await log('tab', noClear !== null ? { noClear } : {})
    if (owner !== await $.session.id() || turn !== sendCount()) return null
    if (noClear !== null) $.ui.toast(`taskpass: ${noClearText(noClear, r.at)}`)
    await update($, movedOn, () => true).catch(() => {})
    $.ui.toast(`taskpass: empty tab opened. ${typeIn(handover)}`)
    return null
  }
  await log('none', { error: windowId === null ? 'no-window' : 'tab-failed' })
  await undo()
  if (owner !== await $.session.id() || turn !== sendCount()) return null
  await setAuto($, x => ({ ...x, on: false }))
  $.ui.toast('taskpass: could not open a new chat, Auto chat is off')
  return null
}

// A failed read is never permission to throw away the input.
async function hasDraft($: any): Promise<boolean> {
  return $.prompt.read().then((b: { text: string }) => b.text !== '').catch(() => true)
}

// A terminal cannot open another tab. Look only at the prompt while it is occupied.
// One timer in the shared retry slot: six looks over ten minutes, then a word to the person and a look each 5 minutes for 12 hours. A look
// reads the prompt box and nothing else. With six looks alone, 3 of 8 drafts in a week had no later Auto decision in their chat (2026-12-29)
const DRAFT_LOOK_MS = [10_000, 20_000, 30_000, 60_000, 180_000, 300_000]
const MAX_DRAFT_LOOKS = DRAFT_LOOK_MS.length + 12 * 12
function waitDraft($: any, sid: string, since: number, r: Reading, lines: string[], seen: Seen | null): void {
  if (since !== sendCount() || r.sig === null) return
  cancelRetry()
  const mine = { cancel: () => {} }
  retry = mine
  const active = () => retry === mine && since === sendCount()
  const tell = () => $.ui.toast('taskpass: Auto kept the draft. Empty the prompt box and it goes on within 5 minutes.')
  const stop = () => {
    if (active()) cancelRetry()
  }
  const look = (i: number) => {
    const timer = $.clock.after(DRAFT_LOOK_MS[Math.min(i, DRAFT_LOOK_MS.length - 1)], () => {
      if (!active()) return
      void (async () => {
        if ((await $.session.id()) !== sid || !active()) return
        if (await hasDraft($)) {
          if (!active()) return
          if (i + 1 === DRAFT_LOOK_MS.length) tell()
          return i + 1 < MAX_DRAFT_LOOKS ? look(i + 1) : stop()
        }
        if ((await $.session.info()).state?.status !== 'idle' || !active()) return
        const next = await measure($)
        const settingsNow = await read($, settings)
        if (!active() || !past(next, settingsNow) || next.sig !== r.sig || next.blockFile !== r.blockFile ||
            (await $.session.id()) !== sid || !active()) return
        retry = null
        await actAuto($, sid, next, settingsNow, lines, since, seen, true)
      })().catch(stop)
    })
    mine.cancel = () => timer?.cancel?.()
  }
  look(0)
}

// what keeps a chat with Clear picked from clearing itself, null when nothing does; one that lasts is named before a draft
async function whyNoClear($: any, sid: string, plan: boolean, pastMark = false): Promise<NoClear | null> {
  if (!plan) return { why: 'noplan' }
  const mark = pastMark ? null : await detachedMark($, sid)
  if (mark !== null) return { why: 'detached', ...(mark.at !== null ? { at: mark.at } : {}) }
  if ((await read($, crons)) > 0) return { why: 'cron' }
  const draft = await hasDraft($)
  return draft ? { why: 'draft' } : null
}

// Only the original worker can extend a queued automatic clear past the ordinary TTL.
const CLEAR_LIMIT = 30 * 60_000
// behind = a turn ran between the clear and its place in the queue (freshenClear), hold = what that turn's answer waits for; tail = lines every
// text of it ends on
type PendingClear = { claimed?: boolean; settings: BandSettings; h: Handover; turn: number; sig: number | null; tail?: string[]; behind?: true; hold?: Hold; finding: boolean; recipient: string | null }
let pendingClear: PendingClear | null = null
function ownsClear(h: Handover): boolean {
  return !h.fill && pendingClear?.h === h && pendingClear.turn === sendCount() && pendingClear.sig !== null
}

// A turn can still run before a queued clear: the report of a background job. Then the clear hands over that turn's answer and plan, not
// those it was asked with. Called at the turn's Stop, which ends before the queue moves on; its turn.complete may come after the clear.
// An answer that may not go on by itself clears too, nothing takes a queued command back: the next chat then finds the plan, or
// the question, in its prompt box, and nothing is sent
export async function freshenClear($: any, answer: unknown): Promise<void> {
  const p = pendingClear
  const sid: string = await $.session.id()
  const mine = () => pendingClear === p && p !== null && p.recipient === null && p.turn === sendCount()
  if (p === null || !mine() || p.h.from !== sid || (p.sig === null && p.behind !== true)) return
  const file = p.h.file
  const r = await measure($)
  const a = await boundAuto($)
  if (file === null || r.blockFile !== file || a?.on !== true) return
  const lines = askLines(typeof answer === 'string' ? withoutBlock(answer) : answer).reverse()
  const seen = seenOf(answer, file)
  const own = await ownDirtyWhy($)
  const word = autoWord(answer)
  // a count nobody could read is no leave for one more finding
  const full = await runOf($, file).then(run => foundFull(r.steps, run, a), () => r.steps?.finding === true)
  const may = handOf(r, file, lines, seen, a.accept === true, full)
  const hand: Hand | Hold =
    typeof may === 'string' ? may
    : word !== 'go' ? (word === null ? 'unsaid' : word === 'stop' ? 'stopped' : 'wait')
    : r.steps?.next == null ? 'onhold'
    : 'why' in own ? 'unknown'
    : may
  const holds = typeof hand === 'string'
  const note = 'why' in own ? UNKNOWN_OWN_NOTE : ownNote(own)
  const text = [holds ? await boxText($, file, lines, note) : await seedText($, r, lines, seen, hand, note), ...(holds ? [] : (p.tail ?? []))].join(NL)
  const { fill: _fill, own: _own, ...rest } = p.h
  const h: Handover = { ...rest, at: await $.clock.now(), text, goal: null, ...(holds ? { fill: true as const } : {}), ...(!('why' in own) && own.files.length > 0 ? { own: own.files } : {}) }
  if (!mine() || await $.session.id() !== sid) return
  await putHandover($, h)
  // the clear is taken only while it is Auto's last one
  await setAuto($, x => ({ ...x, lastAt: h.at }))
  if (!mine()) return void (await dropHandover($, h))
  const { hold: _hold, ...kept } = p
  pendingClear = { ...kept, finding: r.steps?.finding === true, h, sig: holds ? null : r.sig, behind: true, ...(holds ? { hold: hand } : {}) }
  watchTaken($, sid, h)
}

// Reserve the first successor before any await. A second event invalidates even
// an in-flight lookup. Transfer the send boundary only if nobody overtook it.
let generation = 0
let sessionBoundary = 0
export function beginSession(recipient?: string) {
  const epoch = ++generation
  cancelRetry()
  const before = sends++
  sessionBoundary = sends
  const p = pendingClear
  const active = () => epoch === generation
  if (!p || p.turn !== before || p.recipient !== null || !recipient || recipient.length > 200 || recipient === p.h.from) {
    revokeClear()
    return { active, receipt: null }
  }
  p.recipient = recipient
  p.turn = sends
  return { active, receipt: p }
}

function watchTaken($: any, sid: string, h: Handover, delayed = false): void {
  try {
    $.clock.after((delayed ? CLEAR_LIMIT - HANDOVER_TTL_MS : HANDOVER_TTL_MS) + 1_000, () => {
      void (async () => {
        if (pendingClear?.h === h && pendingClear.claimed) return
        // a turn that runs before the clear hands over anew at its end, so the clear has its whole time again
        if ((!delayed || [...turnOwners.values()].includes(sid)) && ownsClear(h) && await $.session.id() === sid) {
          watchTaken($, sid, h, true)
          return
        }
        if (pendingClear?.h === h) pendingClear = null
        if (!(await dropHandover($, h))) return
        await backHere($).catch(() => {})
        const same = h.via === 'clear' && (await $.session.id()) === h.from
        if (same && h.fill !== true) await autoOff($, h)
        $.ui.toast(same ? 'taskpass: /clear cleared nothing, this chat stays as it is' : `taskpass: the ${h.via === 'clear' ? 'cleared chat' : 'new tab'} did not take the hand-over. ${typeIn(h)}`)
        await logAuto($, sid, { route: 'none', error: 'untaken', msg: null, threshold: 0 })
      })().catch(() => {})
    })
  } catch {}
}

// what the person types where a hand-over was not taken: a file name alone finds another project's plan only from that project
const typeIn = (h: Handover) => (h.dir !== undefined ? `Open Claude Code in ${rootOf(h.dir)} and type: ${continueText(h.file)}` : `Type in it: ${continueText(h.file)}`)

// a tab's hand-over whose sender is gone (closed, or VS Code reloaded) has no timer left: any chat that ends a turn or starts tells
// it, by folder and file, and logs it under the sender. The sender's own timer goes first by a minute, it also gives that chat its
// Auto button back. Auto stays on for the plan, as in watchTaken
const LOST_AFTER_MS = HANDOVER_TTL_MS + 60_000
async function tellLostTabs($: any, all: Slot<Handover>[]): Promise<void> {
  const now: number = await $.clock.now()
  for (const x of all) {
    const h = x.value
    if (h.via === 'clear' || now - h.at < LOST_AFTER_MS || !(await takeSlot($, x))) continue
    const folder = ownerOf(h).split(/[\\/]/).filter(p => p !== '').pop() ?? h.cwd
    $.ui.toast(`taskpass: a new tab in ${folder} did not take the hand-over. Type in a new chat there: ${continueText(h.file)}`)
    if (h.from !== undefined) await logAuto($, h.from, { route: 'none', error: 'untaken', msg: null, threshold: 0 }).catch(() => {})
  }
}

// the switch is this chat's to show again, read from the store: the next chat may have turned it
export async function backHere($: any): Promise<void> {
  if (!(await read($, movedOn))) return
  await update($, movedOn, () => false)
  await measure($)
}

// A refusal revokes the request. No other chat may take over.
async function refused($: any, sid: string, h: Handover): Promise<void> {
  if (await $.session.id() !== sid || pendingClear?.h !== h || pendingClear.recipient !== null) return
  pendingClear = null
  if (!(await dropHandover($, h))) return
  if (h.fill === true) {
    $.ui.toast('taskpass: /clear was refused, nothing was cleared')
    return
  }
  await logAuto($, sid, { route: 'none', error: 'clear-refused', msg: null, threshold: 0 })
  await autoOff($, h)
  $.ui.toast('taskpass: /clear was refused and no new chat opened, Auto chat is off')
}

// a clear whose hand-over nobody took: the chat that cleared ends another turn, or the record outlived its TTL. The record goes,
// Auto goes off, one toast; the turn end does nothing else (true). Another plan's record, left by a chat that is gone, is told by
// its folder and file and logged under that chat; its Auto stays on as in watchTaken, and this chat's turn end goes on: an
// end held here would stop a run that has nothing to do with it
export async function untaken($: any): Promise<boolean> {
  const now: number = await $.clock.now()
  const sid: string = await $.session.id()
  const all = await slots($, HANDOVER, saneHandover)
  await tellLostTabs($, all)
  // the turn that ends ran before this chat's clear, which still stands in the queue
  if (pendingClear?.behind === true && pendingClear.recipient === null && pendingClear.h.from === sid && pendingClear.turn === sendCount()) return true
  // Another chat cannot expire an automatic clear still queued by its sender.
  const left = all.find(({ value: h }) => h.via === 'clear' && (h.from === sid || now - h.at > HANDOVER_TTL_MS))
  if (left && left.value.from !== sid && !left.value.fill && now - left.value.at <= CLEAR_LIMIT) {
    const a = saneAuto(await $.store.get(autoKey(ownerOf(left.value), left.value.file)))
    if (a?.on && a.lastAt === left.value.at) return false
  }
  if (left === undefined || !(await takeSlot($, left))) return false
  const h = left.value
  if (h.from !== sid && autoKey(ownerOf(h), h.file) !== autoKey(await autoHome($), (await boundFile($)) ?? '')) {
    const folder = h.cwd.split(/[\\/]/).filter(x => x !== '').pop() ?? h.cwd
    $.ui.toast(`taskpass: a cleared chat in ${folder} did not take the ${h.fill === true ? 'question' : 'hand-over'}. ${typeIn(h)}`)
    await logAuto($, h.from ?? sid, { route: 'none', error: 'untaken', msg: null, threshold: 0 }).catch(() => {})
    return false
  }
  if (pendingClear?.h.from === h.from && pendingClear?.h.at === h.at) revokeClear()
  if (h.fill === true) {
    $.ui.toast('taskpass: the cleared chat did not take the question')
    return true
  }
  await autoOff($, h)
  await logAuto($, sid, { route: 'none', error: 'untaken', msg: null, threshold: 0 })
  $.ui.toast('taskpass: the cleared chat did not take the hand-over, Auto chat is off')
  return true
}

// the Auto that sent a hand-over is its folder's and file's, not always this chat's
async function autoOff($: any, h: Handover): Promise<void> {
  const a = saneAuto(await $.store.get(autoKey(ownerOf(h), h.file)).catch(() => null))
  if (a) await $.store.set(autoKey(ownerOf(h), h.file), { ...a, on: false })
}

// one send per turn boundary, also when a press of Auto meets a turn end still at work: each act notes the count when it starts and
// takes its turn just before it sends, with no await between the check and the add. The slower one finds the count moved and sends
// nothing. Kept in the module: a reload ends both acts
let sends = 0
// A queued clear can switch sessions before the old answer's turn.complete arrives.
// Ignore that answer even if the successor has already started another turn.
const turnOwners = new Map<string, string | null>()
export async function rememberTurn($: any, id: string): Promise<void> {
  if (typeof id !== 'string' || !id.length || id.length > 200) return
  const sid = await $.session.id().catch(() => null)
  if (turnOwners.size >= 8) turnOwners.delete(turnOwners.keys().next().value!)
  turnOwners.set(id, sid)
}
export async function finishingTurn($: any, id: string): Promise<string | null> {
  const before = turnOwners.get(id)
  turnOwners.delete(id)
  const now = await $.session.id().catch(() => null)
  return before === undefined || now === before ? now : null
}
// the acts that found their turn taken
let beaten = 0
export function sendCount(): number {
  return sends
}
function takeSend(since: number): boolean {
  if (sends !== since) {
    beaten++
    return false
  }
  sends++
  return true
}
async function submitAuto($: any, owner: string, said: string, kind: Queued['kind'] = 'step'): Promise<void> {
  const epoch = generation
  const text = await inPlace($, said)
  // the same step sent again is a new send: a block left by one that never started must not meet it. The one the person's prompt
  // overtook a moment ago still stands in the queue: it is let through, a second copy would do the step twice
  let queued = false
  await update($, stale, (v: Stale | null) => {
    queued = v?.text === text && v.now
    return v?.text === text ? null : v
  })
  await update($, inQueue, () => ({ text, overtaken: false, kind }))
  await update($, lastWord, () => null)
  if (queued || await $.session.id() !== owner || epoch !== generation) return
  // the check is the answer to the person's own press; all else sent is an act the limit counts, and one that cannot be counted is not sent
  if (kind !== 'check') {
    const now: number = await $.clock.now()
    try {
      await countAct($, a => withAct(a, now))
    } catch (e) {
      // nothing went out, so nothing stands in the queue
      await update($, inQueue, () => null)
      await update($, botTurn, () => false)
      throw e
    }
    if (await $.session.id() !== owner || epoch !== generation) return
  }
  void $.prompt.submit({ text }).catch(() => {})
}
// a person's prompt sent while a turn end is still at work runs first. Heard of before the send, it takes the boundary; the engine
// mostly tells it after (0.3 s, measured on 2.1.353), and then Auto's prompt is queued behind it
export function personFirst(): void {
  sends++
}
export async function personSpoke($: any): Promise<void> {
  await update($, lastWord, () => 'spoke')
}
// The answer goes back to the model once when it does not say if Auto may go on: a Stop hook's added context makes the
// engine ask for one more reply, and stop_hook_active tells the second stop. Only where Auto would act on the answer: on, or
// a press waits for the plan, and no question holds it anyway. Module memory: a reload in between loses the first part, not the word
let first: string | null = null
const WORD_ASK = 'taskpass: Auto is on, and this answer does not say if it may go on. Reply with one line and nothing else: `<!-- Auto: go -->`, `<!-- Auto: stop -->` if the person said stop, wait or that they close the chat, or `<!-- Auto: wait -->` if you need their answer first.'
export function wholeAnswer(answer: unknown): unknown {
  return first !== null && typeof answer === 'string' ? joined(first, answer) : answer
}
export function forgetFirst(): void {
  first = null
}
export async function wordAsk($: any, answer: unknown): Promise<string | null> {
  if (typeof answer !== 'string' || autoWord(answer) !== null || (await read($, settings)).mode === 'off') return null
  const a = await boundAuto($)
  if (a === null || (a.on !== true && (await read($, check)) === null) || forPerson(askLines(withoutBlock(answer)), a.accept)) return null
  first = answer
  return WORD_ASK
}
// a question that holds Auto whatever the word says
function forPerson(lines: string[], accept: boolean | undefined): boolean {
  const kind = askKind(lines)
  return kind !== null && !(kind === 'reversible' && accept === true)
}
// a turn end's look at the answer; true = it said wait, now or before to the person, who has not written since
export async function noteWord($: any, answer: unknown): Promise<boolean> {
  const word = autoWord(answer)
  let holds = false
  await update($, lastWord, (v: LastWord) => {
    const now = v === 'stopped' || v === 'waits' ? v : word === null ? 'none' : word === 'go' ? (v === 'spoke' ? v : null) : v !== 'spoke' ? 'wait' : word === 'stop' ? 'stopped' : 'waits'
    holds = now !== null && now !== 'spoke' && now !== 'none'
    return now
  })
  return holds
}
export async function overtake($: any): Promise<void> {
  await update($, inQueue, (v: Queued | null) => (v === null ? null : { ...v, overtaken: true }))
}
// the answer to the person's prompt ended: Auto's prompt behind it was chosen before they spoke, so it is not to start, and this
// turn's end decides from the plan as it is now ("let us stop" is no question, and the step ran on: seen 2026-12-24). Read at the
// Stop hook, which is over before the queue goes on; the turn end's own work is not
export async function judgeQueued($: any): Promise<void> {
  const v = await read($, inQueue)
  if (v?.overtaken !== true) return void (await update($, stale, (x: Stale | null) => (x?.now === true ? { ...x, now: false } : x)))
  await update($, stale, () => ({ text: v.text, now: true }))
  if (v.kind === 'held') await update($, heldAsked, () => null)
  const file = v.kind === 'check' ? await boundFile($) : null
  if (file === null) return
  const id: string = await $.session.id()
  await update($, checkDue, () => ({ id, file }))
  await showCheck($, 'pressed', file)
}
// a prompt that is not the person's starts now: true = it is the one the person overtook, the caller blocks it. No prompt can be taken
// back from the queue (types of 2.1.354). What the person writes from here on may join this turn and have no end of its own
export async function startQueued($: any, prompt: string): Promise<boolean> {
  let hit = false
  await update($, stale, (v: Stale | null) => {
    hit = v !== null && prompt.includes(v.text)
    return hit ? null : v
  })
  // the turn end may still be at work and then sees no prompt ahead; an accept it sent already stays
  await update($, inQueue, (v: Queued | null) => (hit && v !== null && !prompt.includes(v.text) ? v : null))
  return hit
}
// true = the turn that ended was the person's and Auto's prompt runs next: a second one would do every later step twice. Said for
// one turn end only, so a prompt dropped from the queue costs one turn and never stops the run. A prompt that will be blocked
// does not count: this turn end decides. Left for it: a turn that ended with no Stop hook, as a stopped one does
export async function stillQueued($: any): Promise<boolean> {
  const blocked = (await read($, stale))?.now === true
  let was = false
  await update($, inQueue, (v: Queued | null) => {
    was = v?.overtaken === true
    return null
  })
  return was && !blocked
}

// the run's counters. A store that does not answer is no count of 0: the error goes on and nothing is sent
async function runOf($: any, file: string | null): Promise<Run> {
  const dir = file === null ? null : await findTaskDir($)
  return saneRun(dir === null || file === null ? null : await thrice(() => $.store.get(runKey(dir, file))))
}
// a hand-over's prompt goes out in the cleared chat: the findings in a row count on there
async function countSent($: any, h: Handover, finding: boolean): Promise<boolean> {
  const dir = h.dir ?? (await findTaskDir($))
  if (dir === null || h.file === null) return false
  const key = runKey(dir, h.file)
  const run = saneRun(await thrice(() => $.store.get(key)))
  const { found } = nextFound(run, finding)
  if (found !== run.found) await thrice(() => $.store.set(key, { ...run, found }))
  return true
}

// kept inside the bound saneRun reads it by: past it the whole run would count as none
const oneMore = (run: Run) => Math.min(run.sent + 1, RUN_MAX_SENT)

// The runner: under the threshold, with Auto on for the bound plan, an answered turn gets the next open step. A renewal
// runs only past the threshold, so a turn end does one or the other, never both (one send per turn boundary). The number
// on the button holds a run that loops, the counters of a run stop one that stalls (same); only a person's prompt resets those.
// Framed, never asUser: taskpass speaks for no person, so its message is no one's approval, and a step that names prod is never sent at all.
async function carryOn($: any, owner: string, r: Reading, s: BandSettings, lines: string[], since: number, seen: Seen | null = null): Promise<Hold | null> {
  const file = r.blockFile
  const steps = r.steps
  const a = s.mode === 'off' || file === null || steps === null ? null : await boundAuto($)
  if (a === null || a.on !== true || file === null || steps === null) return null
  const dir = await findTaskDir($)
  if (dir === null) return null
  if (await sendCheck($, owner, r, s, file, lines, since)) return null
  const key = runKey(dir, file)
  const run = await runOf($, file)
  // a closed sub-box is progress: the stall counter watches every open box under an open step, not only the outer ones; a
  // closed finding too, once the run works through them
  const left = steps.open + (steps.subOpen ?? 0) + (steps.findings?.open ?? 0)
  if (steps.next === null) {
    if (steps.done > 0) {
      const end = await askEnd($, owner, steps, r, file, lines, since, seen, a)
      if (end !== 'asked') return end
    }
    // every open step is on hold: Auto stays on and sends nothing until a marker goes
    if ((steps.held ?? 0) > 0) return 'onhold'
    // the last box closed: a file that never had one is no plan and nothing stops
    if (steps.done > 0) await stopRun($, key, run, 'done')
    // a list of work with no box looks like a plan and is none; past the threshold a renewal decides by itself
    return steps.loose === true && r.msg !== null && !past(r, s) ? 'noplan' : null
  }
  if (r.msg === null || !Number.isFinite(r.msg) || past(r, s)) return null
  // I1: Auto sends only to the plan's driver; past the threshold handOver decides, and may have freed the lease just now
  const lease = await claimLease($, file)
  if (lease === null) {
    await noteDriver($, file)
    return 'driver'
  }
  // box order = run order: an Order line that disagrees with the boxes means the first open box may be the wrong step; nothing
  // is sent until the file is fixed
  if (steps.orderDrift !== undefined) return 'order'
  // the person's opt-in lets an answer through when every question is tagged reversible; anything else waits for them
  const kind = askKind(lines)
  const accept = kind === 'reversible' && a.accept === true
  if (kind !== null && !accept) return kind === 'person' ? 'person' : 'question'
  if (!(await idle($, r))) return null
  // a /loop or a wake-up of this chat sends its own prompts: taskpass does not talk over them
  if ((await read($, crons)) > 0) return 'cron'
  // before the look for a turn that did nothing: a job's report that ends one more turn here must not turn Auto off
  if (foundFull(steps, run, a)) return 'findings'
  const found = nextFound(run, steps.finding === true)
  // taskpass sent the last prompt (a person's resets sent to 0) and the turn left the plan, HEAD and this chat's files as they
  // were: it did nothing, and the next send would only pay the context again
  const touched = saneTouched(await $.store.get(touchedKey(await $.session.id())).catch(() => null)).at
  const was = run.sent > 0 ? saneMark(await $.store.get(markKey(dir, file)).catch(() => null)) : null
  if (was !== null && was.sig === r.sig && was.head === r.headAt && was.touched === touched) {
    await stopRun($, key, { ...run, same: Math.min(RUN_MAX_SAME, run.open === left ? run.same + 1 : 0), open: left }, 'idle')
    return null
  }
  const mark = async () => {
    if (r.sig !== null) await thrice(() => $.store.set(markKey(dir, file), { sig: r.sig, head: r.headAt, touched })).catch(() => {})
  }
  const same = run.open === left ? run.same + 1 : 0
  if (same >= RUN_MAX_SAME) {
    await stopRun($, key, { ...run, same: RUN_MAX_SAME, open: left }, 'stuck')
    return null
  }
  if (autoFull(a, r.at)) {
    waitRoom($, owner, since, r, lines, seen)
    return 'daylimit'
  }
  // I4: the token is read again just before the send
  if (!(await holdsLease($, file, lease.token))) return 'driver'
  // the accept is this boundary's one send and counts as a continue
  if (accept) {
    if (!takeSend(since)) return null
    const next: Run = { sent: oneMore(run), same, open: left, why: null, ...found }
    await thrice(() => $.store.set(key, next))
    await showRun($, next)
    await mark()
    await update($, botTurn, () => true)
    await update($, ringing, () => false)
    if (sendCount() !== since + 1) return null
    await submitAuto($, owner, acceptText(file))
    return null
  }
  // a step that names prod waits for the person, Auto stays on: their prompt resets the counters. This answer's own Next first,
  // unless it jumps the plan's order; holds above still win: a plan with every box held sends nothing
  // the answer's own Next, from its handoff line or else its ➡️ line (a block written by handoff-write leaves no line)
  const step = (await stepOut($, file, seen?.next ?? null, steps.next)) ?? steps.next
  const go = !namesProd(step, file)
  if (go && !takeSend(since)) return null
  // a count that cannot be written sends nothing: the limits of a run stand on it
  const next: Run = { sent: go ? oneMore(run) : run.sent, same, open: left, why: null, ...(go ? found : { found: run.found }) }
  await thrice(() => $.store.set(key, next))
  await showRun($, next)
  if (!go) return 'prod'
  await mark()
  await update($, botTurn, () => true)
  await update($, ringing, () => false)
  if (sendCount() !== since + 1) return null
  await submitAuto($, owner, `${continueText(file)}: ${step}`)
  return null
}

// the check goes before the first step, also where no step can go yet: a plan in another form, one whose order disagrees, one with
// every box closed. It waits behind a question, running work and a cron as a step does, and past the threshold the renewal goes
// without it. It is no step: the counters and the mark stay as the press left them, or a check that finds nothing to change would
// stop the run as idle. true = sent, the turn end's one act
async function sendCheck($: any, owner: string, r: Reading, s: BandSettings, file: string, lines: string[], since: number): Promise<boolean> {
  const due = await read($, checkDue)
  const id: string = await $.session.id()
  if (due === null || due.id !== id || due.file !== file) return false
  if (r.msg === null || !(r.msg < s.threshold) || past(r, s) || askKind(lines) !== null) return false
  const lease = await claimLease($, file)
  if (lease === null || !(await idle($, r)) || (await read($, crons)) > 0 || !(await holdsLease($, file, lease.token))) return false
  // the claim is the atom's own update: two turn ends close together send one
  let mine = false
  await update($, checkDue, (v: { id: string; file: string } | null) => {
    mine = v !== null
    return null
  })
  if (!mine) return false
  // the other act of this boundary sent already: the check stays owed to the next turn end
  if (!takeSend(since)) {
    await update($, checkDue, () => due)
    return true
  }
  await update($, checkDone, () => id)
  // the check asks for unwritten defects too: on a plan already closed, or with every open step on hold, it is that ask
  const steps = r.steps
  if (steps !== null && steps.open === 0) await update($, endAsked, () => id)
  else if (steps !== null && steps.next === null) await update($, heldAsked, () => heldMark(id, file, steps))
  await update($, botTurn, () => true)
  await update($, ringing, () => false)
  await showCheck($, 'asked', file)
  await Promise.resolve($.ui.toast(checkToast(file))).catch(() => {})
  if (sendCount() !== since + 1) return false
  await submitAuto($, owner, checkText(file), 'check')
  return true
}

// the plan's end, or every open step on hold: the chat is asked once for the defects it met and never wrote down, also past the
// threshold, since only this chat knows them. Like the check it is no step and leaves the counters alone.
// 'asked' = nothing is left to ask, the turn end goes on; a Hold or null = Auto stays on and this turn end does nothing more: sent,
// or waiting for an answer, a running job or the driver
async function askEnd($: any, owner: string, steps: Steps, r: Reading, file: string, lines: string[], since: number, seen: Seen | null, a: AutoChat): Promise<Hold | 'asked' | null> {
  const id: string = await $.session.id()
  const closed = steps.open === 0
  const me = closed ? id : heldMark(id, file, steps)
  // a chat with a cron sends its own prompts and never comes to rest: its run ends with no ask
  if ((closed ? await read($, endAsked) : await read($, heldAsked)) === me || (await read($, crons)) > 0) return 'asked'
  const kind = askKind(lines)
  if (kind !== null) return kind === 'person' ? 'person' : 'question'
  const lease = await claimLease($, file)
  if (lease === null) {
    await noteDriver($, file)
    return 'driver'
  }
  if (!(await idle($, r))) return null
  if (autoFull(a, r.at)) {
    waitRoom($, owner, since, r, lines, seen)
    return 'daylimit'
  }
  if (!(await holdsLease($, file, lease.token))) return 'driver'
  if (!takeSend(since)) return null
  // the claim is the atom's own update: two turn ends close together send one
  let mine = false
  const claim = (v: string | null) => {
    mine = v !== me
    return me
  }
  if (closed) await update($, endAsked, claim)
  else await update($, heldAsked, claim)
  if (!mine) return null
  await update($, botTurn, () => true)
  await update($, ringing, () => false)
  if (sendCount() !== since + 1) return null
  await submitAuto($, owner, closed ? endText(file) : heldText(file), closed ? 'step' : 'held')
  return null
}

// Auto off, or no Auto here: the findings still open when the last step closes are said once, in a toast
export async function sayFindings($: any, steps: Steps | null): Promise<void> {
  const text = leftText(steps)
  if (text !== null && !(await autoOn($).catch(() => false))) await $.ui.toast(`taskpass: ${text}`)
}

// a turn that changed the plan and asked nothing brought it in line with the person's last prompt: that stands for the check, also for one
// a press during the turn still owes. A plan the code cannot read, or with no step to send, gets the check
export async function noteReady($: any, steps: Steps | null): Promise<void> {
  if (steps === null || steps.next === null || planFault(steps, true) !== null) return
  const id: string = await $.session.id()
  await update($, checkDone, () => id)
  if ((await read($, checkDue)) === null) return
  await update($, checkDue, () => null)
  await dropCheck($)
}

// a press in a chat bound to no plan: Auto takes the plan the chat already has, else the chat is asked to write one. A press while that
// ask runs takes it back. A text = nothing was done: why, and what the person does about it
export async function pressFree($: any, idleNow: boolean, asking: boolean): Promise<string | null> {
  if (asking) {
    await dropCheck($)
    return null
  }
  // a plan the press binds is not one this turn wrote
  await update($, unplanned, () => null)
  const file = await knownPlan($, (await $.session.usage()).startedAt)
  // what the chat wrote in another project is on the disk; an answer's own word for a file of that name is weaker
  const far = await farPlans($)
  const one = far[0]
  if (far.length === 1 && one !== undefined && (file === null || file === one.file)) {
    if (await drivenByOther($, one.file, one.dir)) $.ui.toast(`taskpass: ${inFolder(one.file, one.dir)} is driven by another chat, Auto stays off here`)
    else {
      await bind($, one.file, true, one.dir)
      await toggleAuto($, idleNow, true)
    }
    return null
  }
  if (file === null && far.length > 1) {
    $.ui.toast(`taskpass: this chat wrote more than one plan of other projects, so Auto starts none: ${far.map(p => inFolder(p.file, p.dir)).join(', ')}. Open Claude Code in the folder of the one to run`)
    return null
  }
  if (file === null) return askPlan($, idleNow)
  await bind($, file)
  await toggleAuto($, idleNow, true)
  return null
}
// the chat is asked for a plan file, and Auto starts once that file reads as a plan (judgeCheck)
const NO_WORK = 'this chat has no work yet. Say what to do, or continue from .task/<name>.md, then press Auto'
const WRITE_IT = 'Ask Claude to write its open work to .task/<name>.md, then press Auto'
async function askPlan($: any, idleNow: boolean): Promise<string | null> {
  if (!idleNow) return 'Claude is at work and this chat has no plan file yet. Press Auto when the turn ends'
  if ((await boundFile($)) !== null) return 'this chat was just bound to its plan. Press Auto again'
  const r = await measure($)
  if (r.msg === null) return NO_WORK
  if (!(r.msg < (await read($, settings)).threshold)) return `this chat is past its threshold and has no plan file. ${WRITE_IT}`
  if (r.compacted === true) return `Claude Code compacted this chat, which has no plan file. ${WRITE_IT}`
  if (!(await idle($, r))) return 'a command or subagent of this chat still runs. Press Auto when it ends'
  if ((await read($, crons)) > 0) return 'a /loop or wake-up of this chat is scheduled. End it, then press Auto'
  const id: string = await $.session.id()
  // no answer is kept without a bound file: the transcript says what the last one asked
  const last = await transcriptAnswer($, id).catch(() => null)
  if (last === null) return NO_WORK
  if (askLines(last).length > 0 || (await read($, asks)).length > 0) return 'Claude asked you something. Answer it, then press Auto'
  if ((await read($, checkDone)) === id) return 'Claude was asked for a plan already and wrote none. Say what it should hold, then press Auto'
  await update($, checkDone, () => id)
  await update($, botTurn, () => true)
  await update($, ringing, () => false)
  await showCheck($, 'asked', null)
  void $.prompt.submit({ text: PLAN_TEXT }).catch(() => {})
  $.ui.toast('taskpass: asked this chat to write its plan. Auto starts once the plan is ready')
  return null
}

// the chat that drives the file, named in the hover row next to the 'driver' hold
async function noteDriver($: any, file: string): Promise<void> {
  const who = await leaseHolder($, file)
  await update($, driver, () => who).catch(() => {})
}

// the hover row reads the hold; one toast when it changes, none while it stays the same
async function noteHold($: any, why: Hold | null, steps: Steps | null = null): Promise<void> {
  const before = await read($, holding)
  await update($, holding, () => why)
  if (why !== null && why !== before) await Promise.resolve($.ui.toast(`taskpass: Auto ${holdText(why, steps)}`)).catch(() => {})
}

// past the threshold, or with a size nobody could read, no act with Auto on ends without a record: a chat stood still for an hour and
// nothing said why (2026-12-24). was = the counts as the act began. One that logged, sent or turned Auto off left its trace
async function noteSilent($: any, r: Reading, s: BandSettings, was: { logs: number; beaten: number; sends: number }, hold: Hold | null, failed: boolean): Promise<void> {
  if (logCount() !== was.logs || s.mode === 'off' || !(r.msg === null || past(r, s)) || (await boundAuto($))?.on !== true) return
  const log = (why: { hold?: Hold; error?: AutoError; busy?: Busy }) => $.session.id().then((sid: string) => logAuto($, sid, { at: r.at, route: 'none', ...why, msg: r.msg, threshold: s.threshold }))
  if (hold !== null) return log({ hold })
  if (failed) return log({ error: 'failed' })
  if (beaten !== was.beaten) return log({ error: 'overtaken' })
  if (sends !== was.sends) return
  if (r.msg !== null) return (await idle($, r)) ? log({ error: 'failed' }) : log({ error: 'running', busy: await busyNow($) })
  $.ui.toast('taskpass: Auto could not read how large this chat is, so it sent nothing. Your next prompt lets it try again')
  return log({ error: 'unread' })
}

// one turn end's acts: a renewal past the threshold or the next step under it, never both, then what holds the run
// lines = the question lines the answer ended on, in order
// since = sendCount() when the act began, before its first await
export async function actAuto($: any, owner: string, r: Reading, s: BandSettings, lines: string[], since: number, seen: Seen | null = null, retried = false): Promise<void> {
  if (await $.session.id() !== owner || since < sessionBoundary) return
  const was = { logs: logCount(), beaten, sends }
  if (since !== sendCount()) {
    beaten++
    return noteSilent($, r, s, was, null, false).catch(() => {})
  }
  if (!retried) cancelRetry()
  const word = await read($, lastWord)
  if (word !== null && word !== 'spoke') {
    const a = await boundAuto($)
    if (!forPerson(lines, a?.accept)) {
      if (a?.on !== true || s.mode === 'off') return
      const held: Hold = word === 'none' ? 'unsaid' : word === 'waits' ? 'wait' : word
      await noteSilent($, r, s, was, held, false).catch(() => {})
      return void (await noteHold($, held).catch(() => {}))
    }
  }
  let hold: Hold | null = null
  let failed = false
  try {
    hold = await handOver($, owner, r, s, lines, since, seen, retried)
  } catch {
    // a read that failed on the way, before anything was written or opened: no turn end may come to try it again
    failed = true
    if (!retried) armRetry($, owner, since, STORE_RETRY_MS, r.headAt, lines, seen)
  }
  // a retry past the threshold renews or holds and sends no step. Under it the person raised the threshold while the chat waited:
  // this answer's turn end was past the old one and sent nothing, so the step goes now, or the chat stands still and says nothing
  if (!retried || (r.msg !== null && !past(r, s))) {
    try {
      hold = (await carryOn($, owner, r, s, lines, since, seen)) ?? hold
    } catch {
      failed = true
    }
  }
  await noteSilent($, r, s, was, hold, failed).catch(() => {})
  await noteHold($, hold, r.steps).catch(() => {})
}

// [Clear & answer]: past the threshold a question is answered in a fresh context. The chat clears itself and the cleared
// session finds the file, the question word for word and the files left uncommitted in its prompt box, not sent: the answer is
// the person's to type
export async function answerFresh($: any): Promise<void> {
  if (preparing || pendingClear?.recipient === null) return
  preparing = true
  try { await prepareAnswer($) }
  finally { preparing = false }
}

async function prepareAnswer($: any): Promise<void> {
  const turn = sendCount()
  const owner = await $.session.id()
  const values = await read($, settings)
  const r = await measure($)
  const file = r.blockFile
  const lines = await read($, asks)
  if (file === null || lines.length === 0) return
  const sid: string = await $.session.id()
  if (!owner || owner !== sid || turn !== sendCount()) return
  if (!(await idle($, r)) || (await read($, crons)) > 0 || (await detachedMark($, sid)) !== null) {
    $.ui.toast('taskpass: something of this chat runs or is scheduled, a /clear would drop it')
    return
  }
  const box = await $.prompt.read()
  if (box.text.trim() !== '') return void $.ui.toast('taskpass: the prompt box holds a draft')
  const cwd: string = await homeDir($)
  const own = await ownDirty($)
  const note = own === null ? UNKNOWN_OWN_NOTE : ownNote(own)
  const far = await otherDir($)
  const text = await boxText($, file, lines, note)
  const h: Handover = { cwd, at: await $.clock.now(), text, goal: null, file, ...(far !== null ? { dir: far } : {}), via: 'clear', from: sid, fill: true, ...(own !== null && own.files.length > 0 ? { own: own.files } : {}) }
  try {
    await putHandover($, h)
  } catch {
    await dropHandover($, h).catch(() => {})
    return void $.ui.toast('taskpass: the question could not be written down, nothing was cleared')
  }
  if (await hasDraft($) || await $.session.id() !== sid || turn !== sendCount()) {
    await dropHandover($, h)
    return
  }
  pendingClear = { settings: values, h, turn, sig: null, finding: false, recipient: null }
  watchTaken($, sid, h)
  void $.command.run({ command: 'clear' }).catch(() => refused($, sid, h).catch(() => {}))
}

// a run stops once: Auto off for the file, the reason kept for the hover line, one toast
async function stopRun($: any, key: string, run: Run, why: RunStop): Promise<void> {
  await $.store.set(key, { ...run, why })
  await setAuto($, x => ({ ...x, on: false }))
  $.ui.toast(`taskpass: Auto chat is off, ${stopText(why)}`)
}

// a person's press of Auto: on starts the run over. On an idle chat no turn end would come, so the press acts as one; while a
// turn runs, its end acts
export async function toggleAuto($: any, idleNow: boolean, turnOn = false): Promise<void> {
  const since = sendCount()
  // turnOn: the press that binds a chat means on, also where another chat left the plan's switch on
  const on = turnOn || (await boundAuto($))?.on !== true
  const turn = () => setAuto($, x => ({ ...x, on }))
  await update($, lastWord, () => null)
  if (!on) {
    await turn()
    await dropCheck($)
    await update($, checkDue, () => null)
    return void (await update($, holding, () => null))
  }
  // all that a turn end reads is in place before the switch: one still at work acts the moment it sees Auto on
  const dir = await findTaskDir($)
  const file = await boundFile($)
  if (dir !== null && file !== null) {
    await $.store.delete(runKey(dir, file))
    await $.store.delete(markKey(dir, file))
  }
  const id: string = await $.session.id()
  const owes = file !== null && (await read($, checkDone)) !== id
  const owe = async () => {
    await update($, checkDue, () => (file !== null ? { id, file } : null))
    await showCheck($, 'pressed', file)
  }
  // a chat at work answers by the end of its turn
  if (!idleNow) {
    if (owes) await owe()
    return turn()
  }
  const r = await measure($)
  // the press stands for the last answer's turn end: its words, Next and question lines, from the store after a reload
  const seen = await seenNow($, r.blockFile)
  const s = await read($, settings)
  // an idle chat that has said nothing has nothing to compare; past the threshold the renewal goes without the check
  if (owes && r.msg !== null && !past(r, s) && (seen !== null || (await hasAnswered($)))) await owe()
  await turn()
  await actAuto($, id, r, s, seen !== null ? seen.asks : await read($, asks), since, seen)
}

// the person lifted the limit of findings: a chat that waits at it goes on now, a chat at work at the end of its turn
export async function liftFindings($: any, idleNow: boolean): Promise<void> {
  if (!idleNow || (await read($, holding)) !== 'findings') return
  const since = sendCount()
  const id: string = await $.session.id()
  const r = await measure($)
  const seen = await seenNow($, r.blockFile)
  await actAuto($, id, r, await read($, settings), seen !== null ? seen.asks : await read($, asks), since, seen)
}

// a person's prompt starts the counters over for the file the chat is bound to, once the prompt has bound it
export async function resetRun($: any, text: string): Promise<void> {
  cancelRetry()
  // what the person says now may not be in the plan yet
  await update($, checkDone, () => null)
  await update($, endAsked, () => null)
  await bindNamed($, text, false)
  const dir = await findTaskDir($)
  const file = await boundFile($)
  if (dir !== null && file !== null) {
    await $.store.delete(runKey(dir, file))
    await $.store.delete(markKey(dir, file))
  }
}

// No tab or fresh worker can receive a clear. Store data can veto the local request,
// never supply the text to send. Retrying preserves the same request and recipient.
const LOOK_AGAIN_MS = [3_000, 15_000, 60_000]
async function current($: any, p: PendingClear): Promise<boolean> {
  const id = await $.session.id()
  return pendingClear === p && p.recipient !== null && p.recipient === id && p.turn === sendCount()
}

export async function takeOver($: any, p: PendingClear, tries = 0): Promise<void> {
  if (!(await current($, p))) return
  if (tries === 0) {
    await applySettings($, p.recipient!, p.settings)
    if (!(await current($, p))) return
  }
  const taken = await claimClear($, p).catch(() => false)
  if (!taken) {
    const ms = LOOK_AGAIN_MS[tries]
    if (ms !== undefined && await current($, p)) {
      $.clock.after(ms, () => void takeOver($, p, tries + 1).catch(() => {}))
    } else if (await current($, p)) {
      await noteUntaken($, p)
      $.ui.toast(`taskpass: the hand-over of the cleared chat was not taken. ${typeIn(p.h)}`)
    }
    return
  }
  p.claimed = true
  // From here on the record is spent. Never retry a binding or dispatch failure.
  const sent = await deliverClear($, p).catch(() => false)
  if (!sent && await current($, p)) {
    await update($, botTurn, () => false).catch(() => {})
    await noteUntaken($, p)
    $.ui.toast('taskpass: automatic delivery paused. ' + typeIn(p.h))
    return
  }
  if (sent && p.hold !== undefined && await current($, p)) {
    await logAuto($, p.recipient!, { route: 'none', hold: p.hold, msg: null, threshold: 0 })
    await noteHold($, p.hold)
  }
}
// a toast is gone once nobody looked: the record says why the cleared chat stands still
async function noteUntaken($: any, p: PendingClear): Promise<void> {
  await logAuto($, p.recipient!, { route: 'none', error: 'untaken', msg: null, threshold: 0 })
}

async function claimClear($: any, p: PendingClear): Promise<boolean> {
  const h = p.h
  const now = await $.clock.now()
  const started = (await $.session.usage()).startedAt
  if (!Number.isFinite(started) || started < h.at || now < h.at ||
      now - h.at > (ownsClear(h) ? CLEAR_LIMIT : HANDOVER_TTL_MS) ||
      !samePath(await homeDir($), h.cwd)) return false
  const records = await slots($, HANDOVER, saneHandover)
  const key = handoverKey(ownerOf(h), h.file, h.from ?? '')
  const x = records.find(({ key: k, value: v }) => k === key && v.via === 'clear' && v.from === h.from && v.at === h.at &&
    v.file === h.file && v.dir === h.dir && v.cwd === h.cwd && v.text === h.text &&
    v.goal === h.goal && v.fill === h.fill)
  return !!x && await current($, p) && await takeSlot($, x)
}

async function deliverClear($: any, p: PendingClear): Promise<boolean> {
  const h = p.h
  if (!(await current($, p)) || await hasDraft($)) return false
  const late = await $.clock.now() - h.at > HANDOVER_TTL_MS
  if (late) {
    const a = saneAuto(await $.store.get(autoKey(ownerOf(h), h.file)).catch(() => null))
    const dir = h.dir ?? await findTaskDir($)
    const before = dir && h.file ? await boundBlock($, dir, h.file).catch(() => null) : null
    if (!ownsClear(h) || !a?.on || a.lastAt !== h.at || before?.sig !== p.sig) {
      $.ui.toast('taskpass: delayed clear paused. ' + typeIn(h))
      return false
    }
  }
  if (!(await current($, p))) return false
  if (!h.file) return false
  await bind($, h.file, true, h.dir ?? null, p.recipient!)
  if (!(await current($, p)) || await boundFile($) !== h.file || await otherDir($) !== (h.dir ?? null)) return false
  const lease = await claimLease($, h.file, p.recipient!)
  if (!lease || lease.session !== p.recipient || !(await current($, p))) return false
  await putTitle($, p.recipient!).catch(() => {})
  if (h.own && await current($, p)) await addTouched($, h.own.map(path => `:(top)${path}`), p.recipient!)
  const text = h.text
  const ready = async () => {
    if (!(await current($, p))) return false
    const now = await $.clock.now()
    if (now < h.at || now - h.at > (ownsClear(h) ? CLEAR_LIMIT : HANDOVER_TTL_MS)) return false
    if (!h.fill) {
      const a = saneAuto(await $.store.get(autoKey(ownerOf(h), h.file)))
      if (!a?.on || a.lastAt !== h.at || await quiet($)) return false
    }
    if (!h.file || await boundFile($) !== h.file || await otherDir($) !== (h.dir ?? null)) return false
    if (!(await holdsLease($, h.file, lease.token))) return false
    return !(await hasDraft($)) && await current($, p)
  }
  const fill = async () => {
    if (!(await ready())) return false
    const result = await Promise.resolve($.prompt.fill({ text, cursor: text.length })).catch(() => null)
    return result?.isFilled === true
  }
  if (h.fill) return fill()
  if (late) {
    const r = await measure($)
    if (!ownsClear(h) || !h.file || r.blockFile !== h.file || !fresh(r) ||
        !(await autoOn($)) || await quiet($) || !(await idle($, r))) {
      $.ui.toast('taskpass: delayed clear needs a fresh look. ' + typeIn(h))
      return false
    }
  }
  if (!(await current($, p))) return false
  await update($, botTurn, () => true)
  await update($, ringing, () => false)
  const fallback = async () => {
    if (!(await current($, p))) return
    await update($, botTurn, () => false)
    const filled = await fill()
    if (!(await current($, p))) return
    $.ui.toast(filled ? 'taskpass: could not send the hand-over; it is in the prompt box, press Enter' : `taskpass: could not send the hand-over. Type: ${continueText(h.file)}`)
    await logAuto($, p.recipient!, { route: 'none', error: 'untaken', msg: null, threshold: 0 })
  }
  const send = async () => {
    // it counts where it goes out: a clear that failed took nothing. A count that cannot be written sends nothing
    if (!h.fill && !(await countSent($, h, p.finding)) || !(await ready())) return false
    void $.prompt.submit({ text, asUser: true }).catch(fallback).catch(() => {})
    return true
  }
  if (h.goal === null) return send()
  if (!(await ready())) return false
  void $.command.run({ command: 'goal', args: h.goal }).catch(send).catch(() => {})
  return true
}
