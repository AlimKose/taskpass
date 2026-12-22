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

// null = no plan (no box). row = null for a plan with nothing open: every step and every finding closed
export function planRow(file: string, text: string, at: number): { row: PlanRow | null } | null {
  if (!isPlanFile(file) || !ANY_BOX.test(text)) return null
  const s = readSteps(file, text)
  if (s === null || s.open + s.done + (s.findings?.total ?? 0) === 0) return null
  if (s.open === 0 && (s.findings?.open ?? 0) === 0) return { row: null }
  const ask = shown(openAsk(text) ?? '')
  const next = shown(s.next ?? '')
  return {
    row: {
      file,
      done: s.done,
      total: s.done + s.open,
      at,
      ...(ask !== '' ? { ask } : {}),
      ...(next !== '' ? { next } : s.hold !== undefined ? { hold: shown(s.hold) } : {}),
    },
  }
}

// a plan that waits for the person first, then this chat's, then the newest; the name breaks a tie
export function orderPlans(rows: readonly PlanRow[], mine: string | null): PlanRow[] {
  const rank = (r: PlanRow) => (r.ask !== undefined ? 0 : 2) + (r.file === mine ? 0 : 1)
  return [...rows].sort((a, b) => rank(a) - rank(b) || b.at - a.at || (a.file < b.file ? -1 : 1))
}

// the rows the window has room for, in that order. This chat's plan is always one of them
export function topPlans(rows: readonly PlanRow[], mine: string | null): PlanRow[] {
  const all = orderPlans(rows, mine)
  const waiting = all.filter(r => r.ask !== undefined).slice(0, MAX_WAITING_ROWS)
  return [...waiting, ...all.filter(r => r.ask === undefined)].slice(0, MAX_PLAN_ROWS)
}

const isText = (v: unknown, max: number): v is string => typeof v === 'string' && v !== '' && v.length <= max && !/[\u0000-\u001f\u007f]/.test(v)
function saneRow(v: any): PlanRow | null {
  if (v === null || typeof v !== 'object' || !isPlanFile(v.file)) return null
  if (!isUint(v.done, MAX_COUNT) || !isUint(v.total, MAX_COUNT) || v.done > v.total || !(typeof v.at === 'number' && Number.isFinite(v.at) && v.at >= 0)) return null
  for (const key of ['ask', 'next', 'hold']) if (v[key] !== undefined && !isText(v[key], MAX_TASK_CHARS)) return null
  return { file: v.file, done: v.done, total: v.total, at: v.at, ...(v.ask !== undefined ? { ask: v.ask } : {}), ...(v.next !== undefined ? { next: v.next } : {}), ...(v.hold !== undefined ? { hold: v.hold } : {}) }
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
