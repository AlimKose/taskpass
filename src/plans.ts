// The open plans of one .task folder: a row for each, their order, and the check of what scripts/open-plans.mjs prints. Pure: that
// script runs it in Node.js, the plugin in its own host.
import type { PlanRow, PlansView } from '../types'
import { openAsk } from './block.ts'
import { MAX_TASK_CHARS, readSteps } from './plan.ts'
import { ARCHIVE_NAME, cutWords, isUint, plain, SAFE_FILE } from './text.ts'

// rows the window shows {0..40}, as the Tasks pane; at most 20 of them wait for the person: in the largest folder measured 60 of 195
// open plans did, and without the share this chat's plan and the newest ones would never show
export const MAX_PLAN_ROWS = 40
export const MAX_WAITING_ROWS = 20
// a count {0..100,000}: ten times the entries the script looks at
const MAX_COUNT = 100_000
// the cheap look first: most files of a .task folder hold no box at all
const ANY_BOX = /^[ \t]*- \[[ xX]\] /m

export const isPlanFile = (name: unknown): name is string => typeof name === 'string' && SAFE_FILE.test(name) && !ARCHIVE_NAME.test(name)
const shown = (t: string) => cutWords(plain(t), MAX_TASK_CHARS)

// an ID as plans and goals name each other: {1..64} characters that need no escaping
export const PLAN_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/
// other plans one plan waits for {0..10}
export const MAX_WAITS = 10
export type PlanLinks = { id?: string; parent?: string; waits: string[]; bad: string[] }
// the lines that tie a plan to the others, from the head of the file: before its first ## section. bad = the lines there that hold no
// ID, so a typing error is said and not taken for a line that is not there
export function planLinks(text: string): PlanLinks {
  const at = text.search(/^## /m)
  const head = at === -1 ? text : text.slice(0, at)
  const said = (name: string) => new RegExp(`^${name}:(.*)$`, 'm').exec(head)?.[1]?.trim()
  const bad: string[] = []
  const one = (name: string) => {
    const v = said(name)
    if (v === undefined || PLAN_ID.test(v)) return v
    bad.push(name)
    return undefined
  }
  const id = one('ID')
  const parent = one('Parent')
  const listed = said('Blocked-by')?.split(',').map(x => x.trim()) ?? []
  const waits = listed.filter(x => PLAN_ID.test(x)).slice(0, MAX_WAITS)
  if (waits.length !== listed.length) bad.push('Blocked-by')
  return { ...(id !== undefined ? { id } : {}), ...(parent !== undefined ? { parent } : {}), waits, bad }
}

// why a plan waits by its Blocked-by line, null when it does not. left = what blockers (tree.ts) says of those plans, null when nobody could
// look. A line or a plan that cannot be read holds too: a step that runs too early is worse than one that waits
export function whyBlocked({ waits, bad }: Pick<PlanLinks, 'waits' | 'bad'>, left: string[] | null): string | null {
  if (bad.includes('Blocked-by')) return 'its Blocked-by line cannot be read'
  if (waits.length === 0 || left?.length === 0) return null
  return cutWords(left === null ? `Blocked-by ${waits.join(', ')}, which could not be checked` : `Blocked-by ${left.join(', ')}`, MAX_TASK_CHARS)
}

// A plan's own note: one line in its head, above the first "## " heading, `Note: [YYYY-MM-DD ·] <text>`. The person writes it to
// say why the plan rests and when to come back; the first such line counts. The head is looked at for {0..20,000} characters
const MAX_HEAD_CHARS = 20_000
const NOTE_LINE = /^Note:[ \t]+(\S.*)$/
const NOTE_DAY = /^([0-9]{4}-[0-9]{2}-[0-9]{2})(?:[ \t]*[·:,-])?(?:[ \t]+(.*))?$/
// a day {2020-01-01..2100-12-31} the calendar has
export function saneDay(v: unknown): v is string {
  if (typeof v !== 'string' || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(v)) return false
  const [y, m, d] = v.split('-').map(Number) as [number, number, number]
  if (y < 2020 || y > 2100) return false
  const t = new Date(Date.UTC(y, m - 1, d))
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d
}
// a day out of those bounds is no day: the whole line stays the note's text, so the person sees what they wrote
export function planNote(text: string): { note?: string; due?: string } {
  const end = text.search(/^## /m)
  for (const line of (end === -1 ? text : text.slice(0, end)).slice(0, MAX_HEAD_CHARS).split(/\r?\n/)) {
    const said = NOTE_LINE.exec(line)?.[1]
    if (said === undefined) continue
    const { text, due } = splitNote(said)
    const note = cutWords(text, MAX_TASK_CHARS)
    return { ...(note !== '' ? { note } : {}), ...(due !== undefined ? { due } : {}) }
  }
  return {}
}
// the day and the text of what stands after "Note:", as one plain line; the text is not cut here, so its writer can count it
export function splitNote(said: string): { text: string; due?: string } {
  const all = plain(said).trim()
  const day = NOTE_DAY.exec(all)
  const due = day !== null && saneDay(day[1]) ? day[1] : undefined
  return { text: (due !== undefined ? (day?.[2] ?? '') : all).trim(), ...(due !== undefined ? { due } : {}) }
}
// a note as it is written and shown: the day, a dot, the text; either may be missing
export const noteText = (note: string | undefined, due: string | undefined): string => [due, note].filter(x => x !== undefined && x !== '').join(' · ')
// the plan's text with this Note line in its head: in place of the first one there, else under the "# " heading with a blank line
// each side, at the top of a file with no heading. line null takes the note out with the blank line after it; null back = the
// plan had no note to take out. The line ends of the file are kept
export function withNote(text: string, line: string | null): string | null {
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  const end = text.search(/^## /m)
  const cut = Math.min(end === -1 ? text.length : end, MAX_HEAD_CHARS)
  const lines = text.slice(0, cut).split(eol)
  const i = lines.findIndex(l => NOTE_LINE.test(l))
  if (i === -1 && line === null) return null
  if (i !== -1 && line !== null) lines[i] = line
  else if (i !== -1) {
    lines.splice(i, 1)
    if (lines[i] !== undefined && lines[i]!.trim() === '' && (i === 0 || lines[i - 1]!.trim() === '')) lines.splice(i, 1)
  } else {
    const at = lines[0]!.startsWith('# ') ? 2 : 0
    if (at === 2) lines.splice(1, lines[1] !== undefined && lines[1].trim() === '' ? 1 : 0, '', line as string)
    else lines.unshift(line as string)
    // a blank line after the note; the last piece of the head is the start of the line the rest goes on with, not a line of its own
    const after = lines[at + 1]
    if (after === undefined || after.trim() !== '' || (at + 1 === lines.length - 1 && cut < text.length)) lines.splice(at + 1, 0, '')
  }
  return lines.join(eol) + text.slice(cut)
}
// a plan that waits for the person: its newest block asks, or the day of its note has come
export const waits = (r: PlanRow) => r.ask !== undefined || r.came === true

// null = no plan (no box). row = null for a plan with nothing open: every step and every finding closed. today = the reader's own
// day YYYY-MM-DD, by which a note's day has come or not; with none nothing has come
export function planRow(file: string, text: string, at: number, today: string | null = null): { row: PlanRow | null } | null {
  if (!isPlanFile(file) || !ANY_BOX.test(text)) return null
  const s = readSteps(file, text)
  if (s === null || s.open + s.done + (s.findings?.total ?? 0) === 0) return null
  if (s.open === 0 && (s.findings?.open ?? 0) === 0) return { row: null }
  const ask = shown(openAsk(text) ?? '')
  const next = shown(s.next ?? '')
  const note = planNote(text)
  return {
    row: {
      file,
      done: s.done,
      total: s.done + s.open,
      at,
      ...(ask !== '' ? { ask } : {}),
      ...(next !== '' ? { next } : s.hold !== undefined ? { hold: shown(s.hold) } : {}),
      ...note,
      ...(note.due !== undefined && today !== null && saneDay(today) && note.due <= today ? { came: true } : {}),
    },
  }
}

// A plan put aside: its own note says so until the day of that note has come, or nobody changed it for {7} days. Never this chat's
// plan and never one a live chat holds. now = when the folder was read
export const ASIDE_DAYS = 7
const DAY_MS = 86_400_000
export const isAside = (r: PlanRow, now: number, mine: string | null): boolean =>
  r.file !== mine && r.live !== true && r.came !== true && (r.note !== undefined || r.due !== undefined || now - r.at >= ASIDE_DAYS * DAY_MS)
// what the window shows: the plans in work, the plan of a live chat first, and the ones put aside for its fold; the order is kept
export function splitPlans(rows: readonly PlanRow[], now: number, mine: string | null): { main: PlanRow[]; aside: PlanRow[] } {
  const main = rows.filter(r => !isAside(r, now, mine))
  return { main: [...main.filter(r => r.live === true), ...main.filter(r => r.live !== true)], aside: rows.filter(r => isAside(r, now, mine)) }
}

// a plan that waits for the person first, then this chat's, then the newest; the name breaks a tie
export function orderPlans(rows: readonly PlanRow[], mine: string | null): PlanRow[] {
  const rank = (r: PlanRow) => (waits(r) ? 0 : 2) + (r.file === mine ? 0 : 1)
  return [...rows].sort((a, b) => rank(a) - rank(b) || b.at - a.at || (a.file < b.file ? -1 : 1))
}

// the rows the window has room for, in that order. This chat's plan is always one of them
// now = when the folder was read: with it the plans put aside stand after all the others, so a cap drops them first
export function topPlans(rows: readonly PlanRow[], mine: string | null, now: number | null = null): PlanRow[] {
  const all = orderPlans(rows, mine)
  const part = (list: PlanRow[]) => [...list.filter(waits).slice(0, MAX_WAITING_ROWS), ...list.filter(r => !waits(r))]
  const aside = now === null ? [] : all.filter(r => isAside(r, now, mine))
  return [...part(all.filter(r => !aside.includes(r))), ...part(aside)].slice(0, MAX_PLAN_ROWS)
}

const isText = (v: unknown, max: number): v is string => typeof v === 'string' && v !== '' && v.length <= max && !/[\u0000-\u001f\u007f]/.test(v)
function saneRow(v: any): PlanRow | null {
  if (v === null || typeof v !== 'object' || !isPlanFile(v.file)) return null
  if (!isUint(v.done, MAX_COUNT) || !isUint(v.total, MAX_COUNT) || v.done > v.total || !(typeof v.at === 'number' && Number.isFinite(v.at) && v.at >= 0)) return null
  for (const key of ['ask', 'next', 'hold']) if (v[key] !== undefined && !isText(v[key], MAX_TASK_CHARS)) return null
  if (v.note !== undefined && !isText(v.note, MAX_TASK_CHARS)) return null
  if (v.due !== undefined && !saneDay(v.due)) return null
  // came is said only of a day, and only as true
  if (v.came !== undefined && (v.came !== true || v.due === undefined)) return null
  return {
    file: v.file, done: v.done, total: v.total, at: v.at,
    ...(v.ask !== undefined ? { ask: v.ask } : {}), ...(v.next !== undefined ? { next: v.next } : {}), ...(v.hold !== undefined ? { hold: v.hold } : {}),
    ...(v.note !== undefined ? { note: v.note } : {}), ...(v.due !== undefined ? { due: v.due } : {}), ...(v.came === true ? { came: true } : {}),
  }
}
// what the script printed, or null: a value out of its bounds makes the whole answer none
export function sanePlans(v: any): Omit<PlansView, 'mine' | 'error'> | null {
  if (v === null || typeof v !== 'object' || !Array.isArray(v.rows) || v.rows.length > MAX_PLAN_ROWS || typeof v.cut !== 'boolean') return null
  for (const key of ['open', 'waiting', 'plans', 'files', 'read', 'bad']) if (!isUint(v[key], MAX_COUNT)) return null
  if (!(typeof v.at === 'number' && Number.isFinite(v.at) && v.at >= 0)) return null
  const rows = v.rows.map(saneRow)
  if (rows.includes(null) || rows.length > v.open || v.open > v.plans) return null
  return { at: v.at, rows, open: v.open, waiting: v.waiting, plans: v.plans, files: v.files, read: v.read, bad: v.bad, cut: v.cut }
}

// the entry that opens the window: with the count once a read gave one. The count costs a whole read, so nothing reads for it alone
export const plansLabel = (v: Pick<PlansView, 'open' | 'error'> | null): string => (v === null || v.error !== null ? 'Open plans' : `Open plans ${v.open}`)
