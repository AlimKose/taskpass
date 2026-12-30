// Why Auto went on or held: the reasons, their text on the row, and the record kept per chat.
import { atom, update } from 'claude-code'
import type { Atom } from 'claude-code'

import type { AutoError, AutoLog, FullWhy, Hold, NoClear, Steps } from '../types'
import { MAX_TOUCHED, saneWhy } from './own.ts'
import { saneBusy } from './running.ts'
import { autoLogKey, RUN_MAX_FOUND, RUN_MAX_SAME } from './store.ts'
import { age, utcDay } from './text.ts'
import { holdDay } from './waits.ts'

// the last Auto decision of this chat, for the hover row; the whole record is in autoLog:<sid>
const autoLast: Atom<AutoLog | null> = atom({ plugin: 'taskpass', key: 'autoLast' } as const, null)
export const OTO_COOLDOWN_MS = 10 * 60_000
const RUN_WHY = { done: 'the plan has no open step left', stuck: `no step closed in ${RUN_MAX_SAME} turns`, idle: 'the step sent last changed nothing' } as const
export type RunStop = keyof typeof RUN_WHY
export const stopText = (why: RunStop): string => RUN_WHY[why]
// a run with a step left that nothing moves is never silent: the hover row names the hold and one toast says it when it changes
const HOLD: Record<Hold, string> = {
  question: 'waiting for you: a question',
  person: 'waiting for you: a question that needs your account, device, browser or eyes',
  prod: 'waiting for you: the next step names prod',
  stopped: 'waiting for you: you said stop. Your next prompt lets it go on',
  wait: 'waiting for you: Claude ended its answer on wait. Your next prompt lets it go on',
  unsaid: 'waiting for you: the answer did not say if Auto may go on, also when asked. Write, or press Auto off and on',
  block: 'held: the handoff block is old, or names an open question or no Next',
  cooldown: `held: a renewal ran less than ${OTO_COOLDOWN_MS / 60_000} min ago`,
  surface: 'held: a renewal needs VS Code or a terminal',
  noclear: 'held: this chat cannot clear itself now: the prompt box holds a draft, a /loop is set, or a command left a process running',
  detached: 'held: a command may have left a process running, so the chat clears by itself once nothing of it runs, after 30 minutes at the latest. If nothing runs, type /clear and go on from the plan',
  platform: 'held: a new tab opens by itself on Windows only; pick Clear on the row',
  unknown: "held: uncommitted files it cannot tell from other chats'",
  cron: 'held: a /loop or wake-up of this chat sends its own prompts',
  onhold: 'on hold: every open step is marked (on hold: <reason>)',
  order: 'held: the plan\'s Order line and its box order disagree',
  noplan: 'held: the plan file has no `- [ ]` step; ask Claude to write its steps as boxes',
  window: "held: VS Code could open the new tab in another window whose number starts with this one's; close and reopen this window",
  driver: 'held: another chat drives this plan; this chat sends nothing and saves no block',
  findings: `held: ${RUN_MAX_FOUND} findings went out in a row and no step can go. See if they serve the plan's goal: your next prompt lets ${RUN_MAX_FOUND} more go, /taskpass findings on lets all of this plan go`,
  daylimit: 'held: this plan reached the number on its Auto button in the last 24 hours. Raise that number to go on now; it goes on by itself as older acts pass 24 hours',
}
// the same in a word or two, beside HOLD on the row: a terminal has no hint to point at
const HOLD_WORD: Record<Hold, string> = {
  question: 'question',
  person: 'question',
  prod: 'prod step',
  stopped: 'your stop',
  wait: "Claude's wait",
  unsaid: 'your word',
  block: 'old handoff',
  cooldown: '10 min',
  surface: 'no window',
  noclear: 'no clear',
  detached: 'a job',
  platform: 'no new tab',
  unknown: 'files',
  cron: 'loop',
  onhold: 'plan',
  order: 'plan order',
  noplan: 'no steps',
  window: 'window',
  driver: 'other chat',
  findings: 'findings',
  daylimit: 'day limit',
}
const NO_CLEAR_WORD: Record<NoClear['why'], string> = { draft: 'draft', cron: 'loop', detached: 'a job', noplan: 'no steps' }
// last = the last Auto decision: it knows what keeps the chat from clearing itself. steps = the plan: one that waits for a day names it
export const holdWord = (h: Hold, last: AutoLog | null, steps: Steps | null, now: number): string =>
  h === 'noclear' && last?.hold === 'noclear' && last.noClear !== undefined ? NO_CLEAR_WORD[last.noClear.why] : (h === 'onhold' && steps?.hold !== undefined ? holdDay(steps.hold, utcDay(now)) : null) ?? HOLD_WORD[h]
// the hold line with what the plan says: an all-held plan names its first reason
const findingsHeld = (s: Steps | null): string | null =>
  s !== null && s.open === 0 && s.hold !== undefined && (s.findings?.open ?? 0) > 0 ? `every step is closed, ${findingCount(s.findings!.open)} on hold: ${s.hold}` : null
const findingCount = (n: number) => `${n} finding${n === 1 ? '' : 's'}`
export const holdText = (h: Hold, steps: Steps | null) =>
  h === 'onhold' && findingsHeld(steps) !== null ? findingsHeld(steps)! : h === 'onhold' && steps?.hold !== undefined ? `on hold: ${steps.hold}` : h === 'order' && steps?.orderDrift !== undefined ? `held: the Order line and the boxes disagree (${steps.orderDrift}), move the box` : HOLD[h]

// with Auto off nothing works the findings: what the turn that closed the last step says of the open ones, null when none is
export function leftText(s: Steps | null): string | null {
  const n = s?.findings?.open ?? 0
  if (s === null || n === 0) return null
  const held = Math.min(s.held ?? 0, n)
  const are = n === 1 ? 'is' : 'are'
  if (held === n) return `every step is closed, ${findingCount(n)} ${are} open, on hold: ${s.hold}`
  const some = held > 0 ? `, ${held} of them on hold (${s.hold})` : ''
  return `every step is closed, ${findingCount(n)} ${are} open${some}: Auto works them when you turn it on`
}

// every Auto decision past the threshold, and each later failure of its renewal, lands in autoLog:<sid>, newest last, at most
// MAX_AUTO_LOG entries: a toast is gone once nobody looked. Only fixed words and two numbers: no prompt text, no path
const MAX_AUTO_LOG = 20
const AUTO_ERRORS: readonly AutoError[] = ['running', 'daily-limit', 'total-limit', 'no-window', 'tab-failed', 'clear-refused', 'untaken', 'store', 'failed', 'unread', 'overtaken']
const AUTO_ROUTES = new Set(['clear', 'tab', 'none'])
const NO_CLEAR: Record<Exclude<NoClear['why'], 'detached'>, string> = {
  cron: 'a /loop or wake-up of this chat is scheduled',
  draft: 'the prompt box held a draft',
  noplan: "this chat's file has no steps",
}
const saneNoClear = (v: any): NoClear | null => {
  if (v === null || typeof v !== 'object' || !(v.why === 'detached' || (typeof v.why === 'string' && Object.hasOwn(NO_CLEAR, v.why)))) return null
  return { why: v.why, ...(v.why === 'detached' && Number.isFinite(v.at) && v.at > 0 ? { at: v.at as number } : {}) }
}
// Clear is picked and yet a new tab: said once in a toast and kept on the hover row, or it looks like a fault
export const noClearText = (n: NoClear, now: number): string =>
  `a new tab instead of a clear: ${n.why !== 'detached' ? NO_CLEAR[n.why] : `a command ${n.at !== undefined ? `run ${age(now - n.at)} ago` : 'of this chat'} may have left a process running`}`
const saneLogEntry = (v: any): AutoLog | null => {
  if (v === null || typeof v !== 'object' || !Number.isFinite(v.at) || !AUTO_ROUTES.has(v.route)) return null
  const msg = Number.isFinite(v.msg) && v.msg >= 0 ? (v.msg as number) : null
  const threshold = Number.isFinite(v.threshold) && v.threshold >= 0 ? (v.threshold as number) : 0
  const hold = typeof v.hold === 'string' && Object.hasOwn(HOLD, v.hold) ? (v.hold as Hold) : undefined
  const error = AUTO_ERRORS.includes(v.error) ? (v.error as AutoError) : undefined
  const why = hold === 'unknown' ? saneWhy(v.why) : null
  const busy = error === 'running' ? saneBusy(v.busy) : null
  const noClear = v.route === 'clear' ? null : saneNoClear(v.noClear)
  const compacted = v.compacted === true
  return { at: v.at, route: v.route, ...(hold ? { hold } : {}), ...(why !== null ? { why } : {}), ...(error ? { error } : {}), ...(busy !== null ? { busy } : {}), ...(noClear !== null ? { noClear } : {}), ...(compacted ? { compacted: true as const } : {}), msg, threshold }
}
export const saneAutoLog = (v: any): AutoLog[] =>
  Array.isArray(v) ? v.slice(-MAX_AUTO_LOG).map(saneLogEntry).filter((x): x is AutoLog => x !== null) : []
let logQueue: Promise<void> = Promise.resolve()
// the entries asked for so far: an act that ends and finds it unmoved left none
let logs = 0
export const logCount = (): number => logs
export function logAuto($: any, sid: string, e: Omit<AutoLog, 'at'> & { at?: number }): Promise<void> {
  logs++
  logQueue = logQueue.then(async () => {
    const at: number = e.at ?? (await $.clock.now())
    const entry = saneLogEntry({ ...e, at })
    if (entry === null) return
    const key = autoLogKey(sid)
    const all = [...saneAutoLog(await $.store.get(key).catch(() => null)), entry].slice(-MAX_AUTO_LOG)
    await $.store.set(key, all)
    if (sid === (await $.session.id())) await update($, autoLast, () => entry)
  }).catch(() => {})
  return logQueue
}
const AUTO_ERROR_TEXT: Record<AutoError, string> = {
  running: 'held, a call or subagent ran',
  'daily-limit': 'stopped at the daily limit',
  'total-limit': 'stopped at the limit over all projects',
  'no-window': 'no new tab, the VS Code window was not found',
  'tab-failed': 'the new tab did not open',
  'clear-refused': '/clear was refused',
  untaken: 'the next chat did not take the hand-over',
  store: 'a renewal could not be written down, nothing was cleared or opened',
  failed: 'held, something could not be read; it tries once more by itself',
  unread: 'held, the size of this chat could not be read',
  overtaken: 'held, another prompt came first',
}
function whyText(w: FullWhy): string {
  const what =
    w.cause === 'cap'
      ? `more than ${MAX_TOUCHED} changed paths`
      : w.cause === 'truncated'
        ? `git status came back cut at ${w.chars ?? '?'} characters`
        : w.cause === 'exit'
          ? `git status exited ${w.exit ?? '?'}`
          : `git status failed after ${w.ms ?? '?'} ms`
  return `${what}, ${w.where === 'bash' ? 'around a Bash or PowerShell call' : 'at the turn end'}`
}
export function autoLastText(e: AutoLog | null, now: number): string | null {
  if (e === null) return null
  const what =
    e.error === 'clear-refused'
      ? `${AUTO_ERROR_TEXT['clear-refused']}, ${e.route === 'tab' ? 'a new tab took it' : 'no new tab'}`
      : e.error === 'untaken' && e.route === 'tab'
        ? 'the new tab did not take the hand-over, it was opened once more'
      : e.error !== undefined
        ? AUTO_ERROR_TEXT[e.error] + (e.busy !== undefined ? ` (${e.busy.agents} subagents, ${e.busy.waiting} of them waiting; ${e.busy.calls} calls)` : '')
        : e.hold !== undefined
          ? HOLD[e.hold] + (e.why !== undefined ? ` (${whyText(e.why)})` : '')
          : e.route === 'clear'
            ? 'cleared this chat'
            : e.noClear !== undefined
              ? `opened ${noClearText(e.noClear, now)}`
              : 'opened a new tab'
  return `last renewal ${age(now - e.at)} ago: ${what}`
}
