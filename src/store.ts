// What taskpass keeps in $.store: keys, bounds, the check of every value read back, and the records passed between chats.
import { atom, read, update } from 'claude-code'
import type { Atom } from 'claude-code'

import type { AutoChat, BandSettings, Bond, FarPlan, Gone, Handover, Mark, Mode, Renew, Run, Steps } from '../types'
import { MAX_GONE_CHARS } from './gone.ts'
import { ARCHIVE_NAME, count, isUint, MAX_TITLE_CHARS, normPath, rootOf, SAFE_FILE, samePath, SANE_TITLE, utcDay } from './text.ts'

// renew: a new chat by default, so the old chat stays open to review; Clear is the person's pick
export const DEFAULTS: BandSettings = { mode: 'off', threshold: 300_000, renew: 'tab' }
// this chat's mode and threshold: a click writes chatSettings:<session id> and project:<cwd>, so a running chat keeps its own
// value while the next chat in that folder starts from the last click. Read order: the chat's key, the project's key, then
// DEFAULTS (a project nobody clicked in: off, 300k). The store's old global `settings` key is deleted at load. In $.store for
// the same reason as the bond: VS Code restarts the engine mid-chat
const settings: Atom<BandSettings> = atom({ plugin: 'taskpass', key: 'settings' } as const, DEFAULTS)
export const chatKey = (session: string) => `chatSettings:${session}`
export const AUTO_DEFAULTS: AutoChat = { on: false, max: 10, day: '', used: 0, lastAt: 0 }

// threshold steps in message tokens; bounds {min 50k, max 400k} = the only values the store accepts
export const STEPS = [50_000, 100_000, 150_000, 200_000, 250_000, 300_000, 400_000]
// all and over both read as On; a chat on an older version shares these keys and drops the whole value on a word it does not know
export const MODES: Mode[] = ['all', 'over', 'off']
// one bond per chat, nothing else clears them: past the ceiling the oldest go, {400..500} keys
export const MAX_BONDS = 500
export const KEEP_BONDS = 400
// the number on the Auto button, the limit of one plan file: what Auto may do for it in 24 hours (AutoChat.acts); a click steps through MAX_PICKS {5..100}. The store takes 20, 30 and 40 too, choices of older versions: they stand
// until a click
export const MAX_STEPS = [5, 10, 20, 25, 30, 40, 50, 100]
export const MAX_PICKS = [5, 10, 25, 50, 100]
// a SessionStart hook holds session.start back (measured 93 s, security-guidance, its timeout 180 s): the TTL must outlast that
export const HANDOVER_TTL_MS = 5 * 60_000
// the stored count of steps sent in a row {0..100}: it stops at its ceiling, the limit reads the acts of 24 hours. Turn ends in a row with the open count unchanged: 3, fixed
export const RUN_MAX_SENT = MAX_STEPS[MAX_STEPS.length - 1]!
export const RUN_MAX_SAME = 3
// findings Auto sends in a row with no word of the person and no step between: one finding brings the next, and 15 of 19 closed so on
// 2026-12-29 did not serve the plan's goal. A start value, not measured to be the right one
export const RUN_MAX_FOUND = 3
export const detachedKey = (session: string) => `detached:${session}`
// a command of this chat may have left a process running: at = when the last one ran, null on the bare true an older version
// stored. Any other value still counts as a mark: a clear is the act that cannot be taken back
export async function detachedMark($: any, session: string): Promise<{ at: number | null } | null> {
  const v: unknown = await $.store.get(detachedKey(session)).catch(() => null)
  if (v === null || v === undefined || v === false) return null
  const at = atOf(v)
  return { at: at > 0 ? at : null }
}
// the files a seed names {0..20}, a name {1..200} characters; another chat's change counts as shared for 2 h; at most 500
// other chats' lists are read, and only on a renewal or a press of [Clear & answer] that has an uncommitted file of its own
export const MAX_OWN = 20
export const MAX_OWN_CHARS = 200
// /goal's own cap on the condition, for what comes back from the store
export const MAX_GOAL_ARGS = 4_000

// the last answer also goes to $.store under seen:<session id>, so a press of Auto, [New chat] or a cooldown retry after a
// window reload still hands over the chat's own words and Next. A prompt deletes it with the atom. Bounds: last
// {0..MAX_LAST_CHARS} chars (empty only with a Next), next {1..MAX_STEP_CHARS}, asks {0..MAX_SEEN_ASKS} lines of
// {1..MAX_ASK_CHARS}; keys {MAX_SEEN_KEYS - 10..MAX_SEEN_KEYS}, the oldest go
export const seenKey = (session: string) => `seen:${session}`

export function saneStored(v: unknown): BandSettings | null {
  const s = v as Partial<BandSettings> | null
  if (!s || typeof s !== 'object') return null
  if (!MODES.includes(s.mode as Mode) || !STEPS.includes(s.threshold as number)) return null
  // a value stored before the renew choice has no renew, and an unknown one counts as none: both read as the default, a new tab
  const renew: Renew = s.renew === 'clear' ? 'clear' : 'tab'
  return { mode: s.mode as Mode, threshold: s.threshold as number, renew }
}

// Older readers take any fresh clear in the folder. They require a top-level cwd,
// so keep clear-only values inside one envelope until all running versions agree.
function clearValue(v: unknown): unknown {
  return v !== null && typeof v === 'object' && 'clear' in v ? v.clear : undefined
}
// Off keeps the chat's record (bind, title, saved block, touched list) and says nothing: no note, no button, no Auto. taskpass's
// system prompt section stays: it is cached for every chat, and a chat turned on mid-session would lose the handoff line's form
export async function quiet($: any): Promise<boolean> {
  return (await read($, settings)).mode === 'off'
}

// The settings travel only in worker memory, including delayed clears.
export async function applySettings($: any, recipient: string, values: BandSettings): Promise<void> {
  const now = await $.clock.now()
  if (await $.session.id() !== recipient) throw new Error('session changed')
  await $.store.set(chatKey(recipient), { ...values, at: now })
  if (await $.session.id() !== recipient) throw new Error('session changed')
  await update($, settings, () => values)
  await prune($, 'chatSettings:', atOf).catch(() => {})
}

// Old versions can have unclaimed slots. Only a local request authorizes delivery.
export type Slot<T> = { key: string; version: unknown; value: T }
// a call the store rejects (it wrote nothing) is tried again, {1..3} calls in all: a record missed or a write lost here is a chat
// that stands still with nobody told
export async function thrice<T>(call: () => Promise<T>): Promise<T> {
  for (let i = 0; i < 2; i++) {
    try {
      return await call()
    } catch {}
  }
  return call()
}
// which chat drives a plan; how it is taken and kept: bind.ts
export const MAX_LEASE_TOKEN = Number.MAX_SAFE_INTEGER
const MAX_SESSION_CHARS = 200
export type Lease = { session: string; token: number; at: number; title?: string }
export const leaseKey = (dir: string, file: string) => `lease:${normPath(dir.replace(/[\\/]\.task$/, ''))}#${file}`
export function saneLease(v: unknown): Lease | null {
  const l = v !== null && typeof v === 'object' ? (v as Partial<Lease>) : null
  if (l === null || typeof l.session !== 'string' || l.session === '' || l.session.length > MAX_SESSION_CHARS) return null
  if (!isUint(l.token, MAX_LEASE_TOKEN) || !(typeof l.at === 'number' && Number.isFinite(l.at) && l.at >= 0)) return null
  const title = typeof l.title === 'string' && l.title.length <= MAX_TITLE_CHARS && SANE_TITLE.test(l.title) ? l.title : undefined
  return { session: l.session, token: l.token as number, at: l.at, ...(title !== undefined ? { title } : {}) }
}
// frees the lease a chat holds on a plan for the next grant (at 0), its token kept so the next one is above it; false = not that chat's
export async function freeLease($: any, dir: string, file: string, session: string, token: number | null = null): Promise<boolean> {
  const key = leaseKey(dir, file)
  const held = await $.store.get(key, { isVersioned: true })
  const l = saneLease(held?.value)
  if (l === null || l.session !== session || (token !== null && l.token !== token)) return false
  if (l.at === 0) return true
  const r = await $.store.set(key, { session: l.session, token: l.token, at: 0 }, { ifVersion: held.version })
  return r?.isSet === true
}
export async function slots<T>($: any, name: string, sane: (v: unknown) => T | null): Promise<Slot<T>[]> {
  const names: string[] = await thrice(() => $.store.keys())
  const keys = names.filter((key: string) => key === name || key.startsWith(`${name}:`))
  const all = await Promise.all(
    keys.map(async (key): Promise<Slot<T> | null> => {
      const held: any = await thrice(() => $.store.get(key, { isVersioned: true }))
      const value = sane(held?.value)
      return value === null ? null : { key, version: held?.version, value }
    }),
  )
  return all.filter((x): x is Slot<T> => x !== null)
}
// true for the one chat that got it: a record replaced or taken since it was read stays as it is. A call the store rejects (its
// lock not got in time, ~0.2% under load, wrote nothing) is tried again, {1..3} calls in all
export async function takeSlot($: any, x: Slot<unknown>): Promise<boolean> {
  if (!Number.isSafeInteger(x.version) || (x.version as number) <= 0) return false
  for (let i = 0; i < 3; i++) {
    const r = await $.store.delete(x.key, { ifVersion: x.version }).catch(() => null)
    if (r !== null) return r?.isDeleted === true
  }
  return false
}
export const HANDOVER = 'handover'
export const handoverKey = (cwd: string, file: string | null, from: string) => `${HANDOVER}:${normPath(cwd)}#${file ?? ''}#${from}`
// the project whose plan a hand-over is of: its Auto switch and its key go by it. a local request identifies the recipient
export const ownerOf = (h: Handover) => (h.dir !== undefined ? rootOf(h.dir) : h.cwd)
export function putHandover($: any, h: Handover): Promise<void> {
  if (h.via !== 'clear' || !h.from) throw new Error('missing clear sender')
  return $.store.set(handoverKey(ownerOf(h), h.file, h.from ?? ''), { clear: h })
}
// one a chat wrote and could not send goes, by its time: another chat's newer one under the same key stays
export async function dropHandover($: any, h: Handover): Promise<boolean> {
  const held = await $.store.get(handoverKey(ownerOf(h), h.file, h.from ?? ''), { isVersioned: true }).catch(() => null)
  const now = saneHandover(held?.value)
  return now !== null && now.at === h.at && now.from === h.from && now.via === h.via && (await takeSlot($, { key: handoverKey(ownerOf(h), h.file, h.from ?? ''), version: held?.version, value: now }))
}
// a time kept in the store: JSON reads 1e999 as Infinity, which never gets old
const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0

// a limit stored before the present choices (1, 2, 3) moves up to the first one, so the switch and the count stay
const snapMax = (v: unknown): number | null =>
  Number.isInteger(v) && (v as number) >= 1 && (v as number) <= MAX_STEPS[MAX_STEPS.length - 1]! ? MAX_STEPS.find(m => m >= (v as number))! : null

export function saneAuto(v: unknown): AutoChat | null {
  const a = v as Partial<AutoChat> | null
  const max = snapMax(a?.max)
  if (!a || typeof a !== 'object' || typeof a.on !== 'boolean' || max === null) return null
  if (typeof a.day !== 'string' || !/^(?:\d{4}-\d{2}-\d{2})?$/.test(a.day) || !isUint(a.used, MAX_STEPS[MAX_STEPS.length - 1]!) || !isTime(a.lastAt)) return null
  const acts = saneActs(a.acts)
  return { on: a.on, max, day: a.day, used: a.used as number, lastAt: a.lastAt as number, ...(a.accept === true ? { accept: true as const } : {}), ...(a.findings === true ? { findings: true as const } : {}), ...(acts !== null ? { acts } : {}) }
}

// What Auto did for a plan in the last 24 hours: a step sent, a question accepted, the ask at a plan's end, a chat cleared or opened. Kept
// by the hour as [hour since 1970, count {1..MAX_ACTS}], {0..25} pairs, oldest first. It is the number on both rows and the one the limit
// reads, so the row reads the limit when Auto waits at it. No prompt and no new day starts it over
const HOUR_MS = 3_600_000
const ACT_HOURS = 24
const MAX_ACTS = 10_000
const isAct = (x: unknown): x is [number, number] => Array.isArray(x) && x.length === 2 && isUint(x[0], 0xffffffff) && isUint(x[1], MAX_ACTS) && x[1] > 0
const saneActs = (v: unknown): [number, number][] | null => (Array.isArray(v) ? v.filter(isAct).slice(-ACT_HOURS - 1) : null)
// the hour ahead counts too: a row drawn by a reading just before the hour, or a clock set back a little, must not lose an act
const recentActs = (a: AutoChat, now: number): [number, number][] => {
  const hour = Math.floor(now / HOUR_MS)
  // a record of a version before 0.4.4 has no acts: the chats of its UTC day, at its last one
  const acts = a.acts ?? (a.used > 0 ? [[Math.floor(Math.max(a.lastAt, Date.parse(a.day)) / HOUR_MS), a.used] as [number, number]] : [])
  return acts.filter(([h]) => h > hour - ACT_HOURS && h <= hour + 1)
}
const actsOf = (a: AutoChat, now: number): number => recentActs(a, now).reduce((n, [, count]) => n + count, 0)
export const autoFull = (a: AutoChat, now: number): boolean => actsOf(a, now) >= a.max
export const autoCount = (a: AutoChat, now: number): string => `${actsOf(a, now)}/${a.max}`
export const autoActs = (a: AutoChat, now: number): string | null => (actsOf(a, now) > 0 ? `Auto acted ${actsOf(a, now)} of ${a.max} times in the last 24 hours` : null)
export function withAct(a: AutoChat, now: number): AutoChat {
  const hour = Math.floor(now / HOUR_MS)
  const acts = recentActs(a, now)
  const at = acts.findIndex(([h]) => h === hour)
  if (at < 0) acts.push([hour, 1])
  return { ...a, acts: acts.map(([h, n], i): [number, number] => [h, i === at ? Math.min(n + 1, MAX_ACTS) : n]) }
}
// day and used are written for the chats that still run a version before 0.4.4: they read nothing else
export function withRenewal(a: AutoChat, now: number): AutoChat {
  const day = utcDay(now)
  return { ...withAct(a, now), day, used: Math.min((a.day === day ? a.used : 0) + 1, RUN_MAX_SENT), lastAt: now }
}

// a seed {1..40,000} characters: the last answer (6,000), its questions (4,000), a step and 20 file names named twice fit
const MAX_HANDOVER_CHARS = 40_000
export function saneHandover(v: unknown): Handover | null {
  const wrapped = clearValue(v)
  const h = (wrapped === undefined ? v : wrapped) as Partial<Handover> | null
  if (!h || typeof h !== 'object' || !isFolder(h.cwd) || !isTime(h.at)) return null
  if (wrapped !== undefined && (h.via !== 'clear' || typeof h.from !== 'string' || h.from.length < 1 || h.from.length > 200)) return null
  if (typeof h.text !== 'string' || h.text === '' || h.text.length > MAX_HANDOVER_CHARS) return null
  const goal = typeof h.goal === 'string' && h.goal.length <= MAX_GOAL_ARGS ? h.goal : null
  const file = typeof h.file === 'string' && SAFE_FILE.test(h.file) ? h.file : null
  const from = typeof h.from === 'string' && h.from.length <= 200 ? h.from : undefined
  const own = Array.isArray(h.own) ? h.own.filter((x: unknown): x is string => typeof x === 'string' && x !== '' && x.length <= MAX_OWN_CHARS).slice(0, MAX_OWN) : []
  return {
    cwd: h.cwd,
    at: h.at,
    text: h.text,
    goal,
    file,
    ...(isTaskPath(h.dir) ? { dir: h.dir } : {}),
    ...(h.via === 'clear' && from !== undefined ? { via: 'clear' as const } : {}),
    ...(from !== undefined ? { from } : {}),
    ...(h.fill === true ? { fill: true as const } : {}),
    ...(own.length > 0 ? { own } : {}),
  }
}
// Auto belongs to one handoff file of one project: on, limit and today's count; a hand-over with no file names the project
export const autoKey = (cwd: string, file: string | null) => `autoChat:${normPath(cwd)}${file !== null ? `#${file}` : ''}`
export const projectKey = (cwd: string) => `project:${normPath(cwd)}`
export const bondKey = (session: string) => `bond:${session}`
export const runKey = (dir: string, file: string) => `run:${normPath(dir)}#${file}`
export const markKey = (dir: string, file: string) => `mark:${normPath(dir)}#${file}`
export function saneMark(v: unknown): Mark | null {
  const m = v !== null && typeof v === 'object' ? (v as Partial<Mark>) : null
  if (m === null || !isUint(m.sig, 0xffffffff) || !(m.head === null || (typeof m.head === 'number' && Number.isFinite(m.head))) || !(typeof m.touched === 'number' && Number.isFinite(m.touched) && m.touched >= 0)) return null
  return { sig: m.sig as number, head: m.head as number | null, touched: m.touched }
}
export function saneRun(v: unknown): Run {
  const r = v !== null && typeof v === 'object' ? (v as Partial<Run>) : null
  const sent = count(r?.sent, RUN_MAX_SENT)
  const same = count(r?.same, RUN_MAX_SAME)
  const open = r?.open === null ? null : count(r?.open, 100_000)
  const bad = r === null || sent === null || same === null || (open === null && r.open !== null)
  const why = r?.why === 'done' || r?.why === 'stuck' || r?.why === 'idle' ? r.why : null
  return bad ? { sent: 0, same: 0, open: null, why: null } : { sent, same, open, why, ...foundOf(count(r?.found, RUN_MAX_FOUND) ?? 0) }
}
const foundOf = (n: number): Pick<Run, 'found'> => (n > 0 ? { found: n } : {})
// the count after a send: a finding adds one, a step starts it over
export const nextFound = (run: Run, finding: boolean): Pick<Run, 'found'> => foundOf(finding ? Math.min(RUN_MAX_FOUND, (run.found ?? 0) + 1) : 0)
// the next box is a finding and as many went out in a row as may: Auto waits for the person, unless they lifted that for the plan
export const foundFull = (steps: Steps | null, run: Run, a: AutoChat): boolean => steps?.finding === true && a.findings !== true && (run.found ?? 0) >= RUN_MAX_FOUND
// boxes that left a plan, kept until a prompt tells them: items {1..MAX_GONE} of {1..MAX_GONE_CHARS} characters, more {0..100,000}
export const MAX_GONE = 5
export const goneKey = (dir: string, file: string) => `gone:${normPath(dir)}#${file}`
export function saneGone(v: unknown): Gone | null {
  const g = v !== null && typeof v === 'object' ? (v as Partial<Gone>) : null
  if (g === null || !isTime(g.at) || !Array.isArray(g.items) || g.items.length < 1 || g.items.length > MAX_GONE || !isUint(g.more, 100_000)) return null
  if (!g.items.every((x: unknown) => typeof x === 'string' && x !== '' && x.length <= MAX_GONE_CHARS)) return null
  return { at: g.at, items: g.items, more: g.more as number }
}
// a stored folder: a path of 1 to 1024 characters, none of them a control one
const isFolder = (v: unknown): v is string => typeof v === 'string' && v !== '' && v.length <= 1024 && !/[\u0000-\u001f\u007f]/.test(v)
const isTaskPath = (v: unknown): v is string => isFolder(v) && /[\\/]\.task$/.test(v)
export function saneBond(v: unknown): Bond | null {
  const b = v as Partial<Bond> | null
  if (!b || typeof b !== 'object' || typeof b.file !== 'string' || !isTime(b.at)) return null
  if (!SAFE_FILE.test(b.file) || ARCHIVE_NAME.test(b.file)) return null
  const dir = isTaskPath(b.dir) ? b.dir : undefined
  return { file: b.file, at: b.at, ...(dir !== undefined ? { dir } : {}), ...(isFolder(b.home) ? { home: b.home } : {}), ...(b.other === true && dir !== undefined ? { other: true as const } : {}) }
}
// the plans an unbound chat wrote in other projects, the last {1..MAX_FAR}: in the store, since a reload drops an atom
export const MAX_FAR = 5
export const wroteKey = (session: string) => `wrote:${session}`
export function saneFar(v: unknown): FarPlan[] {
  const plans = v !== null && typeof v === 'object' ? (v as { plans?: unknown }).plans : null
  if (!Array.isArray(plans)) return []
  return plans.filter((p): p is FarPlan => p !== null && typeof p === 'object' && isTaskPath(p.dir) && typeof p.file === 'string' && SAFE_FILE.test(p.file) && !ARCHIVE_NAME.test(p.file)).slice(-MAX_FAR)
}
// one key per chat under a prefix (a bond, a chat's values), nothing else clears them: past the ceiling the oldest go
export async function prune($: any, prefix: string, at: (v: unknown) => number, max = MAX_BONDS, keep = KEEP_BONDS): Promise<void> {
  const keys: string[] = (await $.store.keys()).filter((key: string) => key.startsWith(prefix))
  if (keys.length <= max) return
  const aged = await Promise.all(keys.map(async key => ({ key, at: at(await $.store.get(key)) })))
  aged.sort((a, b) => a.at - b.at)
  for (const { key } of aged.slice(0, keys.length - keep)) await $.store.delete(key)
}
export const atOf = (v: unknown): number => {
  const at = v !== null && typeof v === 'object' ? (v as { at?: unknown }).at : undefined
  return typeof at === 'number' && Number.isFinite(at) ? at : 0
}

// touched:, detached: and autoLog: of a chat that is gone. No count can say which may go: a chat still open needs its detached mark,
// or a clear would drop its process. So a chat goes whole, once none of its records has a time of the last CHAT_KEPT_MS. Measured on
// 2.1.357 with 2,069 records (1.3 MB): a read 5 ms, a delete 30 ms, so never all at once: at a chat's start, at most each
// SWEEP_EVERY_MS on this machine, the next SWEEP_CHATS chats in the store's order, about the oldest first; about 2 s. Fewer than
// SWEEP_FROM chats are left alone. sweep = { at, since, skip }: since = the first sweep, the time of a detached mark that has none
// (an older version's); skip = the chats looked at and kept, {0..100,000}, so those that stay hold nothing up; 0 again at the end
const CHAT_KEPT_MS = 14 * 24 * 60 * 60_000
const SWEEP_EVERY_MS = 60 * 60_000
const SWEEP_CHATS = 40
const SWEEP_FROM = 50
const SWEPT = ['touched', 'detached', 'autoLog']
const SIGNS = [...SWEPT, 'bond', 'chatSettings', 'seen']
export async function sweepChats($: any): Promise<void> {
  const names: string[] = await $.store.keys()
  const chats = new Set<string>()
  for (const key of names) {
    const cut = key.indexOf(':')
    if (cut > 0 && SWEPT.includes(key.slice(0, cut))) chats.add(key.slice(cut + 1))
  }
  chats.delete(await $.session.id())
  if (chats.size < SWEEP_FROM) return
  const now: number = await $.clock.now()
  const held: any = await $.store.get('sweep', { isVersioned: true })
  const last = held?.value as { at?: unknown; since?: unknown; skip?: unknown } | null | undefined
  const due = !isTime(last?.at) || now - last.at >= SWEEP_EVERY_MS || last.at > now
  if (!due) return
  const since = isTime(last?.since) && last.since <= now ? last.since : now
  const seen = count(last?.skip, 100_000) ?? 0
  const skip = seen < chats.size ? seen : 0
  // of chats that start together one sweeps
  if ((await $.store.set('sweep', { at: now, since, skip }, { ifVersion: held?.version }))?.isSet !== true) return
  const there = new Set(names)
  const look = [...chats].slice(skip, skip + SWEEP_CHATS)
  let kept = 0
  for (const chat of look) {
    kept++
    try {
      const found: { key: string; version: unknown; value: unknown }[] = []
      let sign = 0
      for (const name of SIGNS) {
        const key = `${name}:${chat}`
        if (!there.has(key)) continue
        const r: any = await $.store.get(key, { isVersioned: true })
        const value: unknown = r?.value
        sign = Math.max(sign, name === 'detached' && atOf(value) === 0 ? since : atOf(Array.isArray(value) ? value.at(-1) : value))
        if (SWEPT.includes(name)) found.push({ key, version: r?.version, value })
      }
      // one written since it was read stays
      if (now - sign < CHAT_KEPT_MS) continue
      let gone = true
      for (const x of found) gone = (await takeSlot($, x)) && gone
      if (gone) kept--
    } catch {}
  }
  const end = skip + look.length >= chats.size
  await $.store.set('sweep', { at: now, since, skip: end ? 0 : Math.min(skip + kept, 100_000) })
}

// a stored counter, 0 when unset or out of its bounds
export function saneCount(v: unknown, max: number): number {
  return Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max ? (v as number) : 0
}
export const touchedKey = (session: string) => `touched:${session}`
export const autoLogKey = (session: string) => `autoLog:${session}`
