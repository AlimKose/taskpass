// A chat's title and a plan's 2-character code. Pure.

// an old file's id line; only its T number is read (planCode), taskpass writes no such line any more
const ID_LINE = /^ID:(.*)$/m
// chats of one file, {1..9999}
export const MAX_CHATS = 9_999
// the title reaches /rename: at most 48 characters (2 + 1 + 40 + 1 + 4), a code of the 961 or an old T<n>, then [a-z0-9-]
const MAX_STEM_CHARS = 40
export const MAX_TITLE_CHARS = 48
export const SANE_TITLE = /^(?:(?:[a-hjkmnp-z2-9]{2}|T[1-9][0-9]{0,5})-)?[a-z0-9]+(?:-[a-z0-9]+)*-[1-9][0-9]{0,3}$/
// security-audit_v2.1.md -> security-audit-v2-1: lower case, [a-z0-9-] only, cut to MAX_STEM_CHARS. A date that ends the name
// stays in the file name only
export function stemOf(file: string): string {
  const words = file.replace(/\.md$/i, '').replace(/[-_.]\d{4}-\d{2}-\d{2}$/, '').toLowerCase().split(/[^a-z0-9]+/).filter(w => w !== '')
  const stem = words.join('-').slice(0, MAX_STEM_CHARS).replace(/-+$/, '')
  return stem === '' ? 'task' : stem
}
// <code>-<stem>-<n>, or <stem>-<n> once the 961 codes are gone; the stem gives way so a T code's title keeps its bound
export function titleOf(code: string | null, file: string, n: number): string | null {
  if (!Number.isInteger(n) || n < 1 || n > MAX_CHATS) return null
  // checked here too: a bad code would pass SANE_TITLE as part of the stem
  if (code !== null && !SANE_CODE.test(code) && !/^T[1-9][0-9]{0,5}$/.test(code)) return null
  const head = code === null ? '' : `${code}-`
  const stem = stemOf(file).slice(0, MAX_TITLE_CHARS - head.length - String(n).length - 1).replace(/-+$/, '')
  const title = `${head}${stem === '' ? 'task' : stem}-${n}`
  return title.length <= MAX_TITLE_CHARS && SANE_TITLE.test(title) ? title : null
}
// A plan's code: 2 characters of a-z 2-9 without the look-alikes o l i (0 and 1 are out too), so 31 x 31 = 961 codes per
// project, never reused. Index n {1..961} is handed out spread: n maps to j = ((n - 1) * CODE_STEP + CODE_START) mod 961, first
// character j div 31, second j mod 31. CODE_STEP = 31 * 11 + 7 moves the second character by 7 and the first by 11 or 12, so
// neighbouring codes differ in both; it is prime to 961, so the map is a bijection and CODE_BACK undoes it.
const CODE_CHARS = 'abcdefghjkmnpqrstuvwxyz23456789'
const CODE_BASE = CODE_CHARS.length
export const CODE_COUNT = CODE_BASE * CODE_BASE
const CODE_STEP = CODE_BASE * 11 + 7
const CODE_START = 400
const CODE_BACK = (() => {
  for (let x = 1; x < CODE_COUNT; x++) if ((CODE_STEP * x) % CODE_COUNT === 1) return x
  throw new Error('taskpass: CODE_STEP shares a factor with CODE_COUNT')
})()
const SANE_CODE = /^[a-hjkmnp-z2-9]{2}$/
// the head of a plan: the lines before its first ## section, where taskpass writes its line and reads it
const CODE_LINE = /^Code:(.*)$/m
// an old file's id, read leniently: T and its number whatever follows; T0, a leading zero or 7 digits are out of bounds
const T_CODE = /^T([0-9]+)(?![0-9])/
const headOf = (text: string) => {
  const at = text.search(/^## /m)
  return at === -1 ? text : text.slice(0, at)
}
export function codeAt(n: number): string | null {
  if (!Number.isInteger(n) || n < 1 || n > CODE_COUNT) return null
  const j = ((n - 1) * CODE_STEP + CODE_START) % CODE_COUNT
  return CODE_CHARS.charAt(Math.floor(j / CODE_BASE)) + CODE_CHARS.charAt(j % CODE_BASE)
}
export function codeIndex(code: string): number | null {
  if (!SANE_CODE.test(code)) return null
  const j = CODE_CHARS.indexOf(code.charAt(0)) * CODE_BASE + CODE_CHARS.indexOf(code.charAt(1))
  return ((((j - CODE_START) * CODE_BACK) % CODE_COUNT) + CODE_COUNT) % CODE_COUNT + 1
}
// the plan's code: its Code: line, else the T number of its ID: line; bad when either is out of its bounds (the person
// fixes it, nothing is titled from it and no line is written over it); null when it has none yet
export function planCode(text: string): { code: string } | { bad: true } | null {
  const line = CODE_LINE.exec(headOf(text))
  const said = line?.[1]?.trim()
  if (said !== undefined) return SANE_CODE.test(said) ? { code: said } : { bad: true }
  const id = ID_LINE.exec(text)?.[1]?.trim()
  const t = id === undefined ? undefined : T_CODE.exec(id)?.[1]
  if (t === undefined) return null
  return /^[1-9][0-9]{0,5}$/.test(t) ? { code: `T${t}` } : { bad: true }
}
// the Code: line, once, under the heading; null when the code is not one of the 961 or the file already has a code or a bad line
export function withCode(text: string, code: string): string | null {
  return SANE_CODE.test(code) && planCode(text) === null ? withLine(text, `Code: ${code}`) : null
}
// a file a bound chat creates takes the bound plan's code (decision "Group"); an old plan's T code goes in as the ID: line
// it is read from. None when the text already holds a code or a bad line: what the chat wrote is its own
export function inheritedCode(text: string, code: string): string | null {
  if (planCode(text) !== null) return null
  if (SANE_CODE.test(code)) return withLine(text, `Code: ${code}`)
  return /^T[1-9][0-9]{0,5}$/.test(code) ? withLine(text, `ID: ${code}`) : null
}
function withLine(text: string, line: string): string {
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  const end = text.indexOf(eol)
  if (text.startsWith('# ') && end !== -1) return `${text.slice(0, end)}${eol}${eol}${line}${text.slice(end)}`
  // a file that is its heading alone, as a Write may leave it
  if (text.startsWith('# ')) return `${text}${eol}${eol}${line}${eol}`
  return `${line}${eol}${eol}${text}`
}
