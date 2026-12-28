// Shared by every module: the checks on names, paths and numbers, and short display text. Pure.
import { ARCHIVE } from './legacy.mjs'
import { normPath } from './names.mjs'
export { asksNumber, isNewName, MAX_NO, MAX_TITLE_CHARS, NAME_CHARS, nameId, namesPlan, normPath, numberedName, plainName, planName, projectLetter, SAFE_FILE, SANE_TITLE, TASK_REF, taskRefs, unescapeDots } from './names.mjs'

export const NL = '\n'
export const ARCHIVE_NAME = new RegExp(ARCHIVE, 'i')
const MAX_RUN_LABEL = 80

// one word of a POSIX shell, whatever characters the path holds
export const shQuote = (s: string) => `'${s.replace(/'/g, "'\\''")}'`

export function k(n: number): string {
  if (n < 1_000) return `${n}`
  if (n < 1_000_000) return `${Math.round(n / 1_000)}k`
  return `${(n / 1_000_000).toFixed(1)}M`
}

export function age(ms: number): string {
  const m = Math.floor(ms / 60_000)
  if (m < 1) return '<1m'
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  if (h < 48) return m % 60 ? `${h}h ${m % 60}m` : `${h}h`
  return `${Math.floor(h / 24)}d`
}

export function since(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1_000))
  return s < 60 ? `${s}s` : age(ms)
}

export function oneLine(v: unknown): string {
  return typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, MAX_RUN_LABEL) : ''
}

// display text: markdown marks out (backticks, **, __, ~~), control characters and runs of spaces to one space
export function plain(s: string): string {
  return s.replace(/`+|\*\*|__|~~/g, '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/ {2,}/g, ' ').trim()
}
// a cut on the last space past half the length, else mid-word; … marks it
export function cutWords(s: string, max: number): string {
  if (s.length <= max) return s
  const head = s.slice(0, Math.max(1, max - 1))
  const sp = head.lastIndexOf(' ')
  return `${(sp >= max / 2 ? head.slice(0, sp) : head).trimEnd()}…`
}
// a row of a status line: SGR colours and OSC 8 links take no cell, a wide sign takes two
const MARKS = /\u001b\[[0-9;:]*m|\u001b\]8;[^\u0007\u001b]*(?:\u0007|\u001b\\)/
const NO_CELL = /[\p{M}\u200d]/u
const TWO_CELLS = /[\p{Extended_Pictographic}\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]/u
const cellOf = (c: string) => (NO_CELL.test(c) ? 0 : TWO_CELLS.test(c) ? 2 : 1)
export const cellsOf = (s: string): number => [...s.replace(new RegExp(MARKS, 'g'), '')].reduce((n, c) => n + cellOf(c), 0)
// cut at that many cells, … as the last one; a colour or a link that is open there is closed
export function cutCells(s: string, max: number): string {
  if (cellsOf(s) <= max) return s
  if (max < 1) return ''
  let out = ''
  let left = max - 1
  for (const part of s.match(new RegExp(`${MARKS.source}|.`, 'gsu')) ?? []) {
    if (!MARKS.test(part) && (left -= cellOf(part)) < 0) break
    out += part
  }
  return `${out}…${out.includes('\u001b]8;') ? '\u001b]8;;\u0007' : ''}${out.includes('\u001b[') ? '\u001b[0m' : ''}`
}
export const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10)
export const samePath = (a: string, b: string) => normPath(a) === normPath(b)
// the project a .task folder is in
export const rootOf = (dir: string) => dir.replace(/[\\/]\.task$/, '')
export const isUint = (v: unknown, max: number) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max
export const count = (v: unknown, max: number): number | null => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max ? (v as number) : null)
