// Shared by every module: the checks on names, paths and numbers, and short display text. Pure.
import { ARCHIVE } from './legacy.mjs'
export { SAFE_FILE } from './names.mjs'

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
export const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10)
export const normPath = (p: string) => p.split(String.fromCharCode(92)).join('/').replace(/\/+$/, '').toLowerCase()
export const samePath = (a: string, b: string) => normPath(a) === normPath(b)
export const isUint = (v: unknown, max: number) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max
export const count = (v: unknown, max: number): number | null => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max ? (v as number) : null)
