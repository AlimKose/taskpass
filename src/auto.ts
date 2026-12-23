// Auto: after a turn it sends the plan's next step, or renews the chat past the threshold, or holds and says why.
import { atom, read, update } from 'claude-code'
import type { Atom } from 'claude-code'

import type { AutoChat, AutoError, AutoLog, BandSettings, Busy, FullWhy, Handover, Hold, NoClear, Queued, Reading, Run, Seen, Steps } from '../types'
import { bind, bindNamed, claimLease, drivenByOther, holdsLease, leaseHolder, namedFile, putTitle, releaseLease } from './bind.ts'
import { askKind, askLines, fresh } from './block.ts'
import { dropCheck, knownPlan, showCheck } from './check.ts'
import { behindNote, hasAnswered, seenNow, transcriptAnswer } from './handoff.ts'
import { holdText, leftText, logAuto, noClearText, OTO_COOLDOWN_MS, stopText } from './log.ts'
import type { RunStop } from './log.ts'
import { addTouched, ownDirty, ownDirtyWhy, ownNote, saneTouched, UNKNOWN_OWN_NOTE } from './own.ts'
import { boundBlock, boundFile, findTaskDir, homeDir, measure } from './place.ts'
import { notWindows, openChat, thisWindow } from './platform.ts'
import { busyNow, idle } from './running.ts'
import { ACCEPT_LAST_SEED, ACCEPT_SEED, acceptText, checkText, checkToast, continueText, endText, goalArgs, heldText, LAST_SEED, namesProd, PLAN_TEXT, stepOut } from './send.ts'
import { autoOn, boundAuto, setAuto } from './settings.ts'
import { AUTO_DEFAULTS, AUTO_TOTAL_MAX, autoKey, DEFAULTS, detachedMark, dropCarry, dropHandover, HANDOVER, HANDOVER_TTL_MS, markKey, putHandover, quiet, RUN_MAX_SAME, runKey, saneAuto, saneHandover, saneMark, saneRun, sendCarry, slots, takeSlot, thrice, touchedKey } from './store.ts'
import type { Slot } from './store.ts'
import { count, NL, SAFE_FILE, samePath, utcDay } from './text.ts'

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
// sent here, a clear or a tab that took nothing ends it; a reload too, and then the row reads the switch once
const movedOn: Atom<boolean> = atom({ plugin: 'taskpass', key: 'movedOn' } as const, false)
// the chat that drives the bound plan, named when the hold is 'driver'
const driver: Atom<string | null> = atom({ plugin: 'taskpass', key: 'driver' } as const, null)
// the check a press of Auto asks for (checkText): due = the session and file that still owe it, done = the session that had it with
// no prompt of the person since, so a second press asks for none. Atoms: a reload drops them, and then the next step goes unchecked
const checkDue: Atom<{ id: string; file: string } | null> = atom({ plugin: 'taskpass', key: 'checkDue' } as const, null)
const checkDone: Atom<string | null> = atom({ plugin: 'taskpass', key: 'checkDone' } as const, null)
// the session asked at the plan's end for defects nobody wrote down (endText), with no prompt of the person since
const endAsked: Atom<string | null> = atom({ plugin: 'taskpass', key: 'endAsked' } as const, null)
// the same ask where every open step is on hold (heldText): session, file and closed steps. Auto stays on there, so the person's
// prompt does not clear it, or each one would bring the ask again: only a step closed since does
const heldAsked: Atom<string | null> = atom({ plugin: 'taskpass', key: 'heldAsked' } as const, null)
const heldMark = (id: string, file: string, steps: Steps) => `${id}#${file}#${steps.done}`
// Auto's last prompt until the next turn end; overtaken = a person's prompt runs before it
const inQueue: Atom<Queued | null> = atom({ plugin: 'taskpass', key: 'inQueue' } as const, null)
// the overtaken prompt that must not start: the person's turn before it ended on a question
const stale: Atom<string | null> = atom({ plugin: 'taskpass', key: 'stale' } as const, null)
// a bound chat drifts off its plan: each prompt a person sends names the plan and its first open step. Bounded {1..300}
// characters, about 80 tokens a prompt
const MAX_FOCUS_CHARS = 300
const FOCUS_ASK = 'Before work outside it, say so in one line and suggest a new chat.'
// a typed `continue from .task/<file>.md` with no step is a person's prompt: with Auto on it is told the Auto rules hold
const FOCUS_AUTO = ' Auto is on for this plan: the Auto run rules of the system prompt apply.'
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
    const file = (await boundFile($)) ?? namedFile(prompt)
    const dir = file !== null ? await findTaskDir($) : null
    if (file === null || dir === null) return null
    const block = await boundBlock($, dir, file)
    const auto = block?.steps?.next != null && (await autoOn($).catch(() => false))
    return block === null ? null : focusText(file, block.steps?.next ?? null, auto, block.steps?.orderDrift ?? null)
  } catch {
    return null
  }
}

// a chat past the threshold inside the cooldown is tried once more when the cooldown ends, not left to stop. One retry per turn
// end, never from a retry; the person's prompt or the next turn end cancels it. Module memory: a reload or an engine restart
// drops it and the next turn end decides as before. Bounds {1 s..OTO_COOLDOWN_MS} + 1 s slack
let retry: { cancel: () => void } | null = null
function cancelRetry(): void {
  const r = retry
  retry = null
  try {
    r?.cancel()
  } catch {}
}
function armRetry($: any, waitMs: number, lines: string[], seen: Seen | null): void {
  cancelRetry()
  const ms = Math.min(Math.max(Math.ceil(waitMs), 1_000), OTO_COOLDOWN_MS) + 1_000
  const mine = { cancel: () => {} }
  retry = mine
  const timer = $.clock.after(ms, () => {
    if (retry !== mine) return
    retry = null
    void (async () => {
      const since = sendCount()
      const r = await measure($)
      await actAuto($, r, await read($, settings), lines, since, seen, true)
    })().catch(() => {})
  })
  mine.cancel = () => timer?.cancel?.()
}

// a chat held by the limit over all projects waits for the new UTC day in place of a retry: it looks at the clock {1 s..30 min}
// apart, 48 looks a day at most, since one long timer would be off after a sleep of the machine. Cancelled and lost as a retry
// is. headAt = the last commit as the hold saw it: one that another chat makes meanwhile does not make this chat's block old
const DAY_LOOK_MS = 30 * 60_000
const DAY_MS = 24 * 60 * 60_000
function waitNewDay($: any, r: Reading, lines: string[], seen: Seen | null): void {
  cancelRetry()
  const mine = { cancel: () => {} }
  retry = mine
  const day = utcDay(r.at)
  const look = (now: number) => {
    const timer = $.clock.after(Math.min(DAY_MS - (now % DAY_MS), DAY_LOOK_MS) + 1_000, () => {
      void (async () => {
        const at: number = await $.clock.now()
        if (retry !== mine) return
        if (utcDay(at) === day) return look(at)
        retry = null
        const since = sendCount()
        const next = { ...(await measure($)), headAt: r.headAt }
        await actAuto($, next, await read($, settings), lines, since, seen, true)
      })().catch(() => {})
    })
    mine.cancel = () => timer?.cancel?.()
  }
  look(r.at)
}

// a renewal the store refused is tried once more by itself: no turn end may come to do it
const STORE_RETRY_MS = 30_000
// [oto]: every guard must hold, else nothing happens and the person decides. Past the threshold with Auto on, what held it
// comes back for the hover row; a running job or a stop that turned Auto off is null, the gear or the toast already says it
async function handOver($: any, r: Reading, s: BandSettings, lines: string[], since: number, seen: Seen | null = null, retried = false): Promise<Hold | null> {
  if (s.mode === 'off' || r.msg === null || !(r.msg >= s.threshold)) return null
  const steps = r.steps
  const plan = steps !== null && steps.open + steps.done + (steps.findings?.total ?? 0) > 0
  // a plan's end is no renewal: carryOn turns Auto off
  if (plan && steps.next === null) return null
  const cwd: string = await homeDir($)
  const file = await boundFile($)
  const a = saneAuto(await $.store.get(autoKey(cwd, file)).catch(() => null)) ?? (await read($, autoChat))
  if (!a.on) return null
  const sid: string = await $.session.id()
  const log = (route: AutoLog['route'], why: { hold?: Hold; why?: FullWhy; error?: AutoError; busy?: Busy; noClear?: NoClear } = {}) =>
    logAuto($, sid, { at: r.at, route, ...why, msg: r.msg, threshold: s.threshold })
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
    return null
  }
  // the step a renewal would hand over may be the wrong one: same hold as carryOn
  if (plan && steps.orderDrift !== undefined) return held('order')
  // an answer with a question waits for its person, whatever the block says, unless the person let Auto accept a reversible one: then the chat
  // renews and the seed carries the questions and the accept. The block names the question as open, so only its freshness
  // counts then
  const kind = askKind(lines)
  const accepting = plan && kind === 'reversible' && a.accept === true
  if (kind !== null && !accepting) return held(kind === 'person' ? 'person' : 'question')
  if (!fresh(r) || (!r.blockClear && !accepting)) return held('block')
  if (r.at - a.lastAt < OTO_COOLDOWN_MS) {
    if (!retried) armRetry($, OTO_COOLDOWN_MS - (r.at - a.lastAt), lines, seen)
    return held('cooldown')
  }
  if (!(await $.session.surfaces().catch(() => [])).includes('vscode')) return held('surface')
  const day = utcDay(r.at)
  const used = a.day === day ? a.used : 0
  if (used >= a.max) {
    await setAuto($, x => ({ ...x, on: false }))
    $.ui.toast(`taskpass: Auto chat stopped at the daily limit of ${a.max}`)
    await log('none', { error: 'daily-limit' })
    return null
  }
  const total = (await $.store.get('autoTotal').catch(() => null)) as { day?: string; used?: number } | null
  // a count of today that is out of its bounds stops at the limit: it must not start over
  const totalUsed = total?.day === day ? (count(total.used, AUTO_TOTAL_MAX) ?? AUTO_TOTAL_MAX) : 0
  if (totalUsed >= AUTO_TOTAL_MAX) {
    // the other projects spent it, not this plan: Auto stays on, or a run at night ends here
    waitNewDay($, r, lines, seen)
    return held('daylimit')
  }
  // the files this chat left go on, named, as the next chat's own; another chat's dirty files are that chat's
  const own = await ownDirtyWhy($)
  if ('why' in own) return held('unknown', own.why)
  const note = ownNote(own)
  // a plan hands over the answer's own Next where the plan's order allows it, else its first open step, and never a /goal: a
  // goal loop is one turn end the threshold cannot enter. Same order as carryOn
  // the answer goes word for word with or without a handoff line (a block written by handoff-write leaves none); with it
  // carried, its own ➡️ line is the Next before the first open box
  const last = plan && seen !== null && seen.last !== '' ? seen.last : null
  const next = plan ? await stepOut($, r.blockFile, seen?.next ?? null, steps.next) : null
  const head = next !== null && !namesProd(next, r.blockFile) ? `${continueText(r.blockFile)}: ${next}` : continueText(r.blockFile)
  const carried = last !== null ? [LAST_SEED, last, ...(accepting ? [ACCEPT_LAST_SEED] : [])] : accepting ? [ACCEPT_SEED, ...lines] : []
  const text = [head, ...carried, ...[note, plan ? await behindNote($, r.blockFile) : ''].filter(x => x !== '')].join(NL)
  const goal = plan || r.blockGoal === null ? null : goalArgs(r.blockGoal, r.blockFile)
  // route B: the same chat clears itself only when the person picked Clear for this project, and never when a cron or a
  // detached process of it could outlive the clear, nor over a draft in the prompt box
  const noClear = s.renew === 'clear' ? await whyNoClear($, sid, plan) : null
  const clear = s.renew === 'clear' && noClear === null
  if (!clear && (await notWindows($)) !== null) return held('platform')
  const win = clear ? null : await thisWindow($)
  // a tab the router could open in another project's window is no renewal: the person reopens this window (a new number)
  if (win !== null && win.clash !== null) return held('window')
  const windowId = win === null ? null : win.id
  const handover: Handover = {
    cwd,
    at: r.at,
    text,
    goal,
    file: r.blockFile,
    ...(clear ? { via: 'clear' as const } : {}),
    from: sid,
    ...(own.files.length > 0 ? { own: own.files } : {}),
  }
  if (!takeSend(since)) return null
  const turn = sendCount()
  // nothing of a renewal that does not go out stays behind for a chat that starts meanwhile
  const undo = async () => {
    await dropHandover($, handover).catch(() => {})
    await dropCarry($, cwd).catch(() => {})
  }
  // I4 at the act: the lease is freed for the chat that takes the hand-over, only while this chat still holds its token.
  // A failed open below leaves it free: this chat's next claim takes it back with the same token
  try {
    if (file !== null && lease !== null && !(await releaseLease($, file, lease.token))) {
      if (!(await holdsLease($, file, lease.token))) return held('driver')
      throw new Error('the lease was not written')
    }
    await putHandover($, handover)
    await sendCarry($, cwd, r.at)
  } catch {
    await undo()
    await log('none', { error: 'store' })
    if (!retried) armRetry($, STORE_RETRY_MS, lines, seen)
    else $.ui.toast('taskpass: Auto could not renew this chat, its store refused twice. The chat stays as it is')
    return null
  }
  // the person wrote while the records were written: their prompt runs here, its turn end decides again
  if (sendCount() !== turn) {
    await undo()
    return null
  }
  await setAuto($, x => ({ ...x, day, used: used + 1, lastAt: r.at }))
  await $.store.set('autoTotal', { day, used: totalUsed + 1 }).catch(() => {})
  if (clear) {
    // not awaited: the clear runs once this turn end is over (measured 2.1.333, resolves in 0.5 to 2 s)
    await log('clear')
    watchTaken($, sid, handover)
    void $.command.run({ command: 'clear' }).catch(() => refused($, sid).catch(() => {}))
    return null
  }
  if (windowId !== null && (await openChat($, null, windowId))) {
    await log('tab', noClear !== null ? { noClear } : {})
    if (noClear !== null) $.ui.toast(`taskpass: ${noClearText(noClear, r.at)}`)
    await update($, movedOn, () => true).catch(() => {})
    watchTaken($, sid, handover)
    return null
  }
  await log('none', { error: windowId === null ? 'no-window' : 'tab-failed' })
  await undo()
  await setAuto($, x => ({ ...x, on: false }))
  $.ui.toast('taskpass: could not open a new chat, Auto chat is off')
  return null
}

// what keeps a chat with Clear picked from clearing itself, null when nothing does; one that lasts is named before a draft
async function whyNoClear($: any, sid: string, plan: boolean): Promise<NoClear | null> {
  if (!plan) return { why: 'noplan' }
  const mark = await detachedMark($, sid)
  if (mark !== null) return { why: 'detached', ...(mark.at !== null ? { at: mark.at } : {}) }
  if ((await read($, crons)) > 0) return { why: 'cron' }
  const draft = await $.prompt.read().then((b: { text: string }) => b.text.trim() !== '').catch(() => false)
  return draft ? { why: 'draft' } : null
}

// a tab or a cleared chat that did not take its hand-over sat blank and nothing said so. The chat that sent it looks once when the record's
// time is up: still there, it goes, the person is told what to type and autoLog keeps it. Auto stays on for the plan: the typed
// line binds the chat and goes on; a /clear that cleared nothing turns it off, or the next turn end would send another. A new tab is
// opened once more first, or a run at night stands still. One timer per tab or clear (at most twice AUTO_TOTAL_MAX a day), lost
// with a reload of this chat
function watchTaken($: any, sid: string, h: Handover, again = false): void {
  try {
    $.clock.after(HANDOVER_TTL_MS + 1_000, () => {
      void (async () => {
        if (!(await dropHandover($, h))) return
        if (!again && h.via !== 'clear' && (await openAgain($, sid, h).catch(() => false))) return
        await backHere($).catch(() => {})
        const same = h.via === 'clear' && (await $.session.id()) === h.from
        if (same && h.fill !== true) await autoOff($, h)
        $.ui.toast(same ? 'taskpass: /clear cleared nothing, this chat stays as it is' : `taskpass: the ${h.via === 'clear' ? 'cleared chat' : 'new tab'} did not take the hand-over. Type in it: ${continueText(h.file)}`)
        await logAuto($, sid, { route: 'none', error: 'untaken', msg: null, threshold: 0 })
      })().catch(() => {})
    })
  } catch {}
}

// the second and last tab of one renewal: the same hand-over under a new time, so a first tab that wakes up late started before it
// and takes nothing. Only while the run still waits for a tab: Auto on, no prompt in this chat since, no other chat on the plan.
// It stands in for the tab that took nothing, so the day's count stays
async function openAgain($: any, sid: string, h: Handover): Promise<boolean> {
  if (h.file === null || !(await read($, movedOn)) || (await drivenByOther($, h.file))) return false
  if (saneAuto(await $.store.get(autoKey(h.cwd, h.file)))?.on !== true) return false
  const win = await thisWindow($)
  if (win === null || win.clash !== null) return false
  const next: Handover = { ...h, at: await $.clock.now() }
  try {
    await putHandover($, next)
    await sendCarry($, h.cwd, next.at)
    if (await openChat($, null, win.id)) {
      watchTaken($, sid, next, true)
      await logAuto($, sid, { route: 'tab', error: 'untaken', msg: null, threshold: 0 }).catch(() => {})
      return true
    }
  } catch {}
  await dropHandover($, next).catch(() => {})
  await dropCarry($, h.cwd).catch(() => {})
  return false
}

// a tab's hand-over whose sender is gone (closed, or VS Code reloaded) has no timer left: any chat that ends a turn or starts tells
// it, by folder and file, and logs it under the sender. The sender's own timer goes first by a minute, it also gives that chat its
// Auto button back. Auto stays on for the plan, as in watchTaken
const LOST_AFTER_MS = HANDOVER_TTL_MS + 60_000
async function tellLostTabs($: any, all: Slot<Handover>[]): Promise<void> {
  const now: number = await $.clock.now()
  for (const x of all) {
    const h = x.value
    if (h.via === 'clear' || now - h.at < LOST_AFTER_MS || !(await takeSlot($, x))) continue
    const folder = h.cwd.split(/[\\/]/).filter(p => p !== '').pop() ?? h.cwd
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

// a refused /clear: in VS Code a new tab takes the same hand-over (route A), else Auto goes off. Never a second /clear.
// [Clear & answer] is the person's own act: refused, it only says so and leaves Auto as it is
async function refused($: any, sid: string): Promise<void> {
  const h = (await slots($, HANDOVER, saneHandover)).map(x => x.value).find(x => x.via === 'clear' && x.from === sid)
  if (h === undefined) return
  if (h.fill === true) {
    await dropHandover($, h)
    $.ui.toast('taskpass: /clear was refused, nothing was cleared')
    return
  }
  const tab: Handover = { cwd: h.cwd, at: await $.clock.now(), text: h.text, goal: h.goal, file: h.file, from: sid, ...(h.own !== undefined ? { own: h.own } : {}) }
  await putHandover($, tab)
  const win = await thisWindow($).catch(() => null)
  const opened = win !== null && win.clash === null && (await openChat($, null, win.id))
  await logAuto($, sid, { route: opened ? 'tab' : 'none', error: 'clear-refused', msg: null, threshold: 0 })
  if (opened) {
    await update($, movedOn, () => true)
    return watchTaken($, sid, tab)
  }
  await dropHandover($, tab)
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
  const left = all.find(({ value: h }) => h.via === 'clear' && (h.from === sid || now - h.at > HANDOVER_TTL_MS))
  if (left === undefined || !(await takeSlot($, left))) return false
  const h = left.value
  if (h.from !== sid && autoKey(h.cwd, h.file) !== autoKey(await homeDir($), (await boundFile($)) ?? '')) {
    const folder = h.cwd.split(/[\\/]/).filter(x => x !== '').pop() ?? h.cwd
    $.ui.toast(`taskpass: a cleared chat in ${folder} did not take the ${h.fill === true ? 'question' : 'hand-over'}. Type in it: ${continueText(h.file)}`)
    await logAuto($, h.from ?? sid, { route: 'none', error: 'untaken', msg: null, threshold: 0 }).catch(() => {})
    return false
  }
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
  const a = saneAuto(await $.store.get(autoKey(h.cwd, h.file)).catch(() => null))
  if (a) await $.store.set(autoKey(h.cwd, h.file), { ...a, on: false })
}

// one send per turn boundary, also when a press of Auto meets a turn end still at work: each act notes the count when it starts and
// takes its turn just before it sends, with no await between the check and the add. The slower one finds the count moved and sends
// nothing. Kept in the module: a reload ends both acts
let sends = 0
export function sendCount(): number {
  return sends
}
function takeSend(since: number): boolean {
  if (sends !== since) return false
  sends++
  return true
}
async function submitAuto($: any, text: string): Promise<void> {
  // the same step sent again is a new send: a block left by one that never started must not meet it
  await update($, stale, (v: string | null) => (v === text ? null : v))
  await update($, inQueue, () => ({ text, overtaken: false }))
  void $.prompt.submit({ text }).catch(() => {})
}
// a person's prompt sent while a turn end is still at work runs first. Heard of before the send, it takes the boundary; the engine
// mostly tells it after (0.3 s, measured on 2.1.353), and then Auto's prompt is queued behind it
export function personFirst(): void {
  sends++
}
export async function overtake($: any): Promise<void> {
  await update($, inQueue, (v: Queued | null) => (v === null ? null : { ...v, overtaken: true }))
}
// the answer to the person's prompt ended, with a question or without: a question waits for them, so Auto's prompt behind it is
// not to start. Read at the Stop hook, which is over before the queue goes on; the turn end's own work is not
export async function judgeQueued($: any, asks: boolean): Promise<void> {
  const v = await read($, inQueue)
  if (v?.overtaken === true) await update($, stale, () => (asks ? v.text : null))
}
// a prompt that is not the person's starts now: true = it is the one a question holds, the caller blocks it. No prompt can be taken
// back from the queue (types of 2.1.354). What the person writes from here on may join this turn and have no end of its own
export async function startQueued($: any, prompt: string): Promise<boolean> {
  let hit = false
  await update($, stale, (v: string | null) => {
    hit = v !== null && prompt.includes(v)
    return hit ? null : v
  })
  // the turn end may still be at work and then sees no prompt ahead; an accept it sent already stays
  await update($, inQueue, (v: Queued | null) => (hit && v !== null && !prompt.includes(v.text) ? v : null))
  return hit
}
// true = the turn that ended was the person's and Auto's prompt runs next: a second one would do every later step twice. Said for
// one turn end only, so a prompt dropped from the queue costs one turn and never stops the run. A prompt that will be blocked
// does not count: this turn end holds the run, or accepts the question
export async function stillQueued($: any): Promise<boolean> {
  const blocked = (await read($, stale)) !== null
  let was = false
  await update($, inQueue, (v: Queued | null) => {
    was = v?.overtaken === true
    return null
  })
  return was && !blocked
}

// The runner: under the threshold, with Auto on for the bound plan, an answered turn gets the next open step. A renewal
// runs only past the threshold, so a turn end does one or the other, never both (one send per turn boundary). The counters
// stop a run that loops (sent) or stalls (same); only a person's prompt resets them. Framed, never asUser: taskpass speaks for
// no person, so its message is no one's approval, and a step that names prod is never sent at all.
async function carryOn($: any, r: Reading, s: BandSettings, lines: string[], since: number, said: string | null = null): Promise<Hold | null> {
  const file = r.blockFile
  const steps = r.steps
  const a = s.mode === 'off' || file === null || steps === null ? null : await boundAuto($)
  if (a === null || a.on !== true || file === null || steps === null) return null
  const dir = await findTaskDir($)
  if (dir === null) return null
  if (await sendCheck($, r, s, file, lines, since)) return null
  const key = runKey(dir, file)
  const run = saneRun(await $.store.get(key).catch(() => null))
  // a closed sub-box is progress: the stall counter watches every open box under an open step, not only the outer ones; a
  // closed finding too, once the run works through them
  const left = steps.open + (steps.subOpen ?? 0) + (steps.findings?.open ?? 0)
  if (steps.next === null) {
    if (steps.done > 0) {
      const end = await askEnd($, steps, r, file, lines, since)
      if (end !== 'asked') return end
    }
    // every open step is on hold: Auto stays on and sends nothing until a marker goes
    if ((steps.held ?? 0) > 0) return 'onhold'
    // the last box closed: a file that never had one is no plan and nothing stops
    if (steps.done > 0) await stopRun($, key, run, 'done')
    // a list of work with no box looks like a plan and is none; past the threshold a renewal decides by itself
    return steps.loose === true && r.msg !== null && r.msg < s.threshold ? 'noplan' : null
  }
  if (r.msg === null || !Number.isFinite(r.msg) || r.msg >= s.threshold) return null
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
  if (run.sent >= a.max) {
    await stopRun($, key, { ...run, same, open: left }, 'cap')
    return null
  }
  // I4: the token is read again just before the send
  if (!(await holdsLease($, file, lease.token))) return 'driver'
  // the accept is this boundary's one send and counts as a continue
  if (accept) {
    if (!takeSend(since)) return null
    await thrice(() => $.store.set(key, { sent: run.sent + 1, same, open: left, why: null }))
    await mark()
    await update($, botTurn, () => true)
    await update($, ringing, () => false)
    await submitAuto($, acceptText(file))
    return null
  }
  // a step that names prod waits for the person, Auto stays on: their prompt resets the counters. This answer's own Next first,
  // unless it jumps the plan's order; holds above still win: a plan with every box held sends nothing
  const step = (await stepOut($, file, said, steps.next)) ?? steps.next
  const go = !namesProd(step, file)
  if (go && !takeSend(since)) return null
  // a count that cannot be written sends nothing: the limits of a run stand on it
  await thrice(() => $.store.set(key, { sent: go ? run.sent + 1 : run.sent, same, open: left, why: null }))
  if (!go) return 'prod'
  await mark()
  await update($, botTurn, () => true)
  await update($, ringing, () => false)
  await submitAuto($, `${continueText(file)}: ${step}`)
  return null
}

// the check goes before the first step, also where no step can go yet: a plan in another form, one whose order disagrees, one with
// every box closed. It waits behind a question, running work and a cron as a step does, and past the threshold the renewal goes
// without it. It is no step: the counters and the mark stay as the press left them, or a check that finds nothing to change would
// stop the run as idle. true = sent, the turn end's one act
async function sendCheck($: any, r: Reading, s: BandSettings, file: string, lines: string[], since: number): Promise<boolean> {
  const due = await read($, checkDue)
  const id: string = await $.session.id()
  if (due === null || due.id !== id || due.file !== file) return false
  if (r.msg === null || !(r.msg < s.threshold) || askKind(lines) !== null) return false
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
  await submitAuto($, checkText(file))
  return true
}

// the plan's end, or every open step on hold: the chat is asked once for the defects it met and never wrote down, also past the
// threshold, since only this chat knows them. Like the check it is no step and leaves the counters alone.
// 'asked' = nothing is left to ask, the turn end goes on; a Hold or null = Auto stays on and this turn end does nothing more: sent,
// or waiting for an answer, a running job or the driver
async function askEnd($: any, steps: Steps, r: Reading, file: string, lines: string[], since: number): Promise<Hold | 'asked' | null> {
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
  await submitAuto($, closed ? endText(file) : heldText(file))
  return null
}

// Auto off, or no Auto here: the findings still open when the last step closes are said once, in a toast
export async function sayFindings($: any, steps: Steps | null): Promise<void> {
  const text = leftText(steps)
  if (text !== null && !(await autoOn($).catch(() => false))) await $.ui.toast(`taskpass: ${text}`)
}

// a press in a chat bound to no plan: Auto takes the plan the chat already has, else the chat is asked to write one. A press while that
// ask runs takes it back. false = nothing was done, the row says what Auto needs
export async function pressFree($: any, idleNow: boolean, asking: boolean): Promise<boolean> {
  if (asking) {
    await dropCheck($)
    return true
  }
  const file = await knownPlan($, (await $.session.usage()).startedAt)
  if (file === null) return askPlan($, idleNow)
  await bind($, file)
  await toggleAuto($, idleNow, true)
  return true
}
// the chat is asked for a plan file, and Auto starts once that file reads as a plan (judgeCheck)
async function askPlan($: any, idleNow: boolean): Promise<boolean> {
  if (!idleNow || (await boundFile($)) !== null) return false
  const r = await measure($)
  if (r.msg === null || !(r.msg < (await read($, settings)).threshold) || !(await idle($, r)) || (await read($, crons)) > 0) return false
  const id: string = await $.session.id()
  // no answer is kept without a bound file: the transcript says what the last one asked
  const last = await transcriptAnswer($, id).catch(() => null)
  if (last === null || askLines(last).length > 0 || (await read($, asks)).length > 0 || (await read($, checkDone)) === id) return false
  await update($, checkDone, () => id)
  await update($, botTurn, () => true)
  await update($, ringing, () => false)
  await showCheck($, 'asked', null)
  void $.prompt.submit({ text: PLAN_TEXT }).catch(() => {})
  $.ui.toast('taskpass: asked this chat to write its plan. Auto starts once the plan is ready')
  return true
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

// one turn end's acts: a renewal past the threshold or the next step under it, never both, then what holds the run
// lines = the question lines the answer ended on, in order
// since = sendCount() when the act began, before its first await
export async function actAuto($: any, r: Reading, s: BandSettings, lines: string[], since: number, seen: Seen | null = null, retried = false): Promise<void> {
  if (!retried) cancelRetry()
  let hold: Hold | null = null
  try {
    hold = await handOver($, r, s, lines, since, seen, retried)
  } catch {
    // a read that failed on the way, before anything was written or opened: no turn end may come to try it again
    if (!retried) armRetry($, STORE_RETRY_MS, lines, seen)
  }
  // a retry renews or holds, it sends no step: carryOn already ran on this answer's turn end
  if (!retried) {
    try {
      // the answer's own Next, from its handoff line or else its ➡️ line (a block written by handoff-write leaves no line)
      hold = (await carryOn($, r, s, lines, since, r.blockFile !== null ? (seen?.next ?? null) : null)) ?? hold
    } catch {}
  }
  await noteHold($, hold, r.steps).catch(() => {})
}

// [Clear & answer]: past the threshold a question is answered in a fresh context. The chat clears itself and the cleared
// session finds the file, the question word for word and the files left uncommitted in its prompt box, not sent: the answer is
// the person's to type
export async function answerFresh($: any): Promise<void> {
  const r = await measure($)
  const file = r.blockFile
  const lines = await read($, asks)
  if (file === null || lines.length === 0) return
  const sid: string = await $.session.id()
  if (!(await idle($, r)) || (await read($, crons)) > 0 || (await detachedMark($, sid)) !== null) {
    $.ui.toast('taskpass: something of this chat runs or is scheduled, a /clear would drop it')
    return
  }
  const box = await $.prompt.read()
  if (box.text.trim() !== '') return void $.ui.toast('taskpass: the prompt box holds a draft')
  const cwd: string = await homeDir($)
  const own = await ownDirty($)
  const note = own === null ? UNKNOWN_OWN_NOTE : ownNote(own)
  const text = [continueText(file), 'The previous chat stopped on this question:', ...lines, ...[note, await behindNote($, file)].filter(x => x !== ''), 'My answer: '].join(NL)
  const h: Handover = { cwd, at: await $.clock.now(), text, goal: null, file, via: 'clear', from: sid, fill: true, ...(own !== null && own.files.length > 0 ? { own: own.files } : {}) }
  try {
    await putHandover($, h)
    await sendCarry($, cwd, h.at)
  } catch {
    await dropHandover($, h).catch(() => {})
    await dropCarry($, cwd).catch(() => {})
    return void $.ui.toast('taskpass: the question could not be written down, nothing was cleared')
  }
  watchTaken($, sid, h)
  void $.command.run({ command: 'clear' }).catch(() => refused($, sid).catch(() => {}))
}

// a run stops once: Auto off for the file, the reason kept for the hover line, one toast
async function stopRun($: any, key: string, run: Run, why: RunStop): Promise<void> {
  await $.store.set(key, { ...run, why })
  await setAuto($, x => ({ ...x, on: false }))
  $.ui.toast(`taskpass: Auto chat is off, ${stopText(run, why)}`)
}

// a person's press of Auto: on starts the run over. On an idle chat no turn end would come, so the press acts as one; while a
// turn runs, its end acts
export async function toggleAuto($: any, idleNow: boolean, turnOn = false): Promise<void> {
  const since = sendCount()
  // turnOn: the press that binds a chat means on, also where another chat left the plan's switch on
  const on = turnOn || (await boundAuto($))?.on !== true
  const turn = () => setAuto($, x => ({ ...x, on }))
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
  if (owes && r.msg !== null && r.msg < s.threshold && (seen !== null || (await hasAnswered($)))) await owe()
  await turn()
  await actAuto($, r, s, seen !== null ? seen.asks : await read($, asks), since, seen)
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

// the tab [oto] opened: a chat started after the hand-over, in the same folder, presses Enter once
// {3 s, 15 s, 60 s} after a start whose store failed, all within the hand-over's time; the record goes to one chat however often it looks
const LOOK_AGAIN_MS = [3_000, 15_000, 60_000]
export async function takeOver($: any, cwd: string, how: 'start' | 'clear', tries = 0): Promise<void> {
  if (await takeHandover($, cwd, how, tries).catch(() => false)) return
  const ms = LOOK_AGAIN_MS[tries]
  if (ms === undefined) return
  try {
    $.clock.after(ms, () => void takeOver($, cwd, how, tries + 1).catch(() => {}))
  } catch {}
}
// false = a record of this chat may still lie there
async function takeHandover($: any, cwd: string, how: 'start' | 'clear', tries: number): Promise<boolean> {
  // a cleared session takes only what a /clear left, a new tab only what a tab was opened for
  const all = (await slots($, HANDOVER, saneHandover)).filter(x => (x.value.via === 'clear') === (how === 'clear'))
  if (all.length === 0) return true
  const now: number = await $.clock.now()
  const young = (x: Slot<Handover>) => now - x.value.at <= HANDOVER_TTL_MS
  if (how === 'clear') {
    for (const x of all) if (!young(x)) await takeSlot($, x)
  } else await tellLostTabs($, all)
  // a chat of another folder is not the tab: ?windowId sends the tab to its own folder's window, so this is a chat the person
  // opened meanwhile. It leaves a live hand-over to the tab and only drops a stale one. A reload or an older chat also starts
  // here and leaves a live one too. Two chats of one folder can wait at once: the newest one this chat started after. A tab
  // older than the second record can only be the first one's, so picking the newest never leaves a tab with nothing to take
  const startedAt: number = (await $.session.usage()).startedAt
  const mine = all.filter(x => young(x) && samePath(cwd, x.value.cwd) && startedAt >= x.value.at).sort((a, b) => b.value.at - a.value.at)
  let h: Handover | null = null
  for (const x of mine) if (h === null && (await takeSlot($, x))) h = x.value
  if (h !== null) {
    // a mod's own $.prompt.submit and $.command.run skip its hooks: the bond is made here. A /goal start sends no prompt,
    // so UserPromptSubmit cannot name this chat: the bind does, before the goal starts; a fresh tab has no title to keep
    if (h.file !== null) await bind($, h.file).catch(() => {})
    await putTitle($).catch(() => {})
    // the files the last chat left are this chat's now: its own renewal names them again until they are committed
    if (h.own !== undefined) await addTouched($, h.own.map(p => `:(top)${p}`))
    // a question waits in the box for the person's answer: nothing is sent
    if (h.fill === true) {
      const filled = await Promise.resolve($.prompt.fill({ text: h.text, cursor: h.text.length })).catch(() => null)
      if (filled?.isFilled !== true) $.ui.toast(`taskpass: could not fill the prompt box; type ${continueText(h.file)} and your answer`)
      return true
    }
    await update($, botTurn, () => true).catch(() => {})
    await update($, ringing, () => false).catch(() => {})
    // setting a goal starts its turn; a prompt sent beside it would wait out the whole loop (measured)
    const text = h.text
    const name = h.file
    // the record is spent: a seed that was not sent goes to the box, or this chat would sit blank
    const send = () =>
      $.prompt.submit({ text, asUser: true }).catch(async () => {
        const filled = await Promise.resolve($.prompt.fill({ text, cursor: text.length })).catch(() => null)
        $.ui.toast(filled?.isFilled === true ? 'taskpass: could not send the hand-over; it is in the prompt box, press Enter' : `taskpass: could not send the hand-over. Type: ${continueText(name)}`)
        await logAuto($, await $.session.id(), { route: 'none', error: 'untaken', msg: null, threshold: 0 })
      })
    void (h.goal !== null ? $.command.run({ command: 'goal', args: h.goal }).catch(send) : send()).catch(() => {})
    return true
  }
  // another chat's tab may still take what lies here. After a reload its sender's timer is gone, so this chat looks again when
  // its time is up: one timer a start, and only where a record waits
  const waits = how === 'start' && tries === 0 ? all.filter(x => now - x.value.at < LOST_AFTER_MS).map(x => x.value.at) : []
  if (waits.length > 0)
    $.clock.after(Math.max(...waits) + LOST_AFTER_MS + 1_000 - now, () => void slots($, HANDOVER, saneHandover).then(left => tellLostTabs($, left)).catch(() => {}))
  return mine.length === 0
}
