// A .task file's plan: its "- [ ]" boxes, holds, findings and the rows the Tasks pane shows. Pure text in, values out.
import type { Steps, TaskItem } from '../types'
import { FINDINGS, HEAD, STEP } from './legacy.mjs'
import { orderDrift } from './plan-order.mjs'
import { ARCHIVE_NAME, cutWords, plain, SAFE_FILE } from './text.ts'

const MAX_TASKS = 40
export const MAX_TASK_CHARS = 120

// the pane's rows. Steps = the outermost boxes readSteps counts: open ones in full (wrapped lines joined, up to MAX_STEP_CHARS)
// with their open sub-boxes under them, held ones carry the reason, done ones after. Findings apart, open first. MAX_TASKS rows
// over both: open steps, then open findings, then the newest done steps, then done findings; file order stays inside each part;
// hidden = step rows left out. The box Auto works next is marked and always has a row.
export function paneList(text: string): { steps: TaskItem[]; findings: TaskItem[]; hidden: number; done: number; total: number; title: string | null } {
  const scan = scanPlan(text)
  const { lines, boxes, found } = scan
  const { first, stuck } = walk(scan)
  const outer = outermost(boxes)
  const top = outer[0]?.indent ?? 0
  const row = (b: PlanBox, depth: 0 | 1): TaskItem => {
    const { hold, bare } = b.open ? stateOf(lines, b, stuck) : { hold: null, bare: wholeOf(lines, b) }
    const shown = cutWords(plain(bare), b.open ? MAX_STEP_CHARS : MAX_TASK_CHARS)
    return { done: !b.open, text: shown, ...(hold !== null ? { hold } : {}), ...(depth === 1 ? { depth: 1 as const } : {}), ...(b === first ? { now: true as const } : {}) }
  }
  const open: TaskItem[] = []
  const done: TaskItem[] = []
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i] as PlanBox
    if (b.indent !== top) continue
    if (!b.open) {
      done.push(row(b, 0))
      continue
    }
    open.push(row(b, 0))
    for (let j = i + 1; j < boxes.length && (boxes[j] as PlanBox).indent > top; j++) if ((boxes[j] as PlanBox).open) open.push(row(boxes[j] as PlanBox, 1))
  }
  const fouter = outermost(found).map(b => row(b, 0))
  const fopen = fouter.filter(x => !x.done)
  const fdone = fouter.filter(x => x.done)
  let room = MAX_TASKS
  const take = (n: number) => {
    const k = Math.min(n, room)
    room -= k
    return k
  }
  const so = take(Math.min(open.length, MAX_TASKS - (fopen.some(x => x.now) ? 1 : 0)))
  nowInside(open, so)
  const fo = take(fopen.length)
  nowInside(fopen, fo)
  const sd = take(done.length)
  const fd = take(fdone.length)
  const steps = [...open.slice(0, so), ...done.slice(done.length - sd)]
  return { steps, findings: [...fopen.slice(0, fo), ...fdone.slice(0, fd)], hidden: open.length - so + done.length - sd, done: done.length, total: outer.length, title: titleText(scan.head) }
}
// the row of the box Auto works next, past the n rows that show, takes the last of them
function nowInside(rows: TaskItem[], n: number): void {
  const at = rows.findIndex(x => x.now)
  if (n > 0 && at >= n) rows.splice(n - 1, 0, ...rows.splice(at, 1))
}
// a heading line as display text: it comes from a file anyone may have written, so C1 controls and the characters that draw
// nothing or turn the text around go too
const UNSEEN = /[\u0080-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]+/g
function titleText(head: string | null): string | null {
  if (head === null) return null
  const text = plain(head.slice(0, MAX_HEAD_CHARS).replace(/^#[ \t]+/, '').replace(/[ \t]#+[ \t]*$/, '').replace(UNSEEN, ''))
  return text === '' ? null : cutWords(text, MAX_TASK_CHARS)
}

// past MAX_TASKS the pane keeps the open boxes first (the first MAX_TASKS of them), then fills up with the newest done
// ones; file order stays, the rest is the "+N more" line
function paneRows(all: TaskItem[]): TaskItem[] {
  if (all.length <= MAX_TASKS) return all
  const keep = new Set<number>()
  all.forEach((x, i) => { if (!x.done && keep.size < MAX_TASKS) keep.add(i) })
  for (let i = all.length - 1; i >= 0 && keep.size < MAX_TASKS; i--) if (all[i]?.done) keep.add(i)
  return all.filter((_, i) => keep.has(i))
}

// a plan's steps come from the file, never from what the model says: the boxes at the outermost level that has any,
// outside code fences and handoff blocks; next = the first open one with its wrapped lines, one line, capped.
// An archive is never a plan.
const STEP_BOX = /^([ \t]*)- \[([ xX])\] (.+)$/
export const FENCE = /^[ \t]*(`{3,}|~{3,})/
const BLOCK_HEAD = new RegExp(`^## (?:${HEAD}) \\d{4}-\\d{2}-\\d{2}`)
const LIST_ITEM = /^[ \t]*(?:[-*+]|\d+[.)])[ \t]/
export const MAX_STEP_CHARS = 300
// a box line ending in (on hold: <reason>), inline code left out first so a step that only quotes the marker is not held. The
// form asks for a reason of {1..80} characters with no parentheses; one that breaks it holds all the same, or Auto would send a
// step the person put off, and is shown cut
const MAX_HOLD_CHARS = 80
// where the marker that ends the text starts, and its reason: one whose bracket closes at the end, or never. A bracket that closes
// earlier makes it a part of the sentence. One pass, so the time is linear
function holdAt(text: string): { at: number; reason: string } | null {
  const all = text.trimEnd()
  if (!all.endsWith(')')) return null
  const marker = /\(on hold:/gi
  for (let m = marker.exec(all); m !== null; m = marker.exec(all)) {
    let depth = 1
    let i = marker.lastIndex
    for (; i < all.length && depth > 0; i++) depth += all[i] === '(' ? 1 : all[i] === ')' ? -1 : 0
    if (i === all.length) return { at: m.index, reason: all.slice(marker.lastIndex, -1) }
    marker.lastIndex = i
  }
  return null
}
export function holdOf(line: string): string | null {
  const reason = holdAt(line.replace(/`[^`]*`/g, ''))?.reason.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim()
  return reason === undefined ? null : reason === '' ? 'no reason given' : cutWords(reason, MAX_HOLD_CHARS)
}
// the text without the marker that ends it
export const withoutHold = (text: string): string => text.slice(0, holdAt(text)?.at)
// how the person wants a step done: do = do it, tell = do it and say so, ask = only after their yes. The mark stands anywhere in the
// box, in brackets, outside inline code and not as a link's text. Of several the strictest counts; null = no mark
export type Mode = 'do' | 'tell' | 'ask'
const MARKS = /`[^`]*`|\s*\[(do|tell|ask)\](?!\()/gi
export function modeOf(text: string): Mode | null {
  const said = new Set(Array.from(text.matchAll(MARKS), m => m[1]?.toLowerCase()))
  return (['ask', 'tell', 'do'] as const).find(m => said.has(m)) ?? null
}
const withoutMode = (text: string): string => text.replace(MARKS, (all, mark) => (mark === undefined ? all : ''))
const ASK_HOLD = 'your yes, it is marked [ask]'
// why a box waits by its own words, wrapped lines too: its hold, or its mark [ask]. Every reader of an open box asks here
export function whyHeld(lines: string[], b: PlanBox): string | null {
  const all = wholeOf(lines, b)
  return holdOf(b.text) ?? holdOf(all) ?? (modeOf(all) === 'ask' ? ASK_HOLD : null)
}
// findings are the boxes under a heading named Findings, Bulgular or Kusurlar (levels 1..4, any case, an optional colon or
// closing hashes) up to the next heading of the same or a higher level
const FINDINGS_HEAD = new RegExp(`^(#{1,4})[ \\t]+(?:${FINDINGS})[ \\t]*:?(?:[ \\t]+#+)?[ \\t]*$`, 'i')
// a longer heading line is no Findings heading: the pattern's time grows with the square of a run of spaces
const MAX_HEAD_CHARS = 200
type LineKind = { fenced: boolean; heading: boolean; quoted: boolean; finding: boolean }
// one pass over the lines: inside a code fence (fence lines included), a heading, inside a handoff block, inside a Findings section
export function lineKinds(lines: string[]): LineKind[] {
  const out: LineKind[] = []
  let fence: string | null = null
  let quoted = false
  let section: number | null = null
  for (const line of lines) {
    const f = FENCE.exec(line)?.[1]
    if (fence !== null) {
      if (f !== undefined && f[0] === fence[0] && f.length >= fence.length && line.trim() === f) fence = null
      out.push({ fenced: true, heading: false, quoted, finding: section !== null })
      continue
    }
    if (f !== undefined) {
      fence = f
      out.push({ fenced: true, heading: false, quoted, finding: section !== null })
      continue
    }
    const h = /^(#{1,6})[ \t]/.exec(line)
    if (h) {
      const level = (h[1] as string).length
      if (section !== null && level <= section) section = null
      if (line.length <= MAX_HEAD_CHARS && FINDINGS_HEAD.test(line)) section = level
      quoted = BLOCK_HEAD.test(line)
      out.push({ fenced: false, heading: true, quoted, finding: false })
      continue
    }
    out.push({ fenced: false, heading: false, quoted, finding: section !== null })
  }
  return out
}
const indentOf = (line: string) => (/^[ \t]*/.exec(line)?.[0] ?? '').replace(/\t/g, '    ').length

// work written in a form Auto does not read: list items of any kind, and headings that number a step ("## Step 1: a", "### 2. b").
// Fewer than LOOSE_MIN {2..} of them is a note, not a plan
const LOOSE_MIN = 2
const STEP_HEAD = new RegExp(`^#{1,6}[ \\t]{1,4}(?:(?:${STEP}|phase|stage|task)[ \\t]{1,4})?\\d{1,3}(?:[.):]|[ \\t]|$)`, 'iu')

export type PlanBox = { at: number; indent: number; open: boolean; text: string }
// the boxes of a plan outside fences, headings and handoff blocks: steps apart from the boxes of a Findings section
// listed = the lines outside a Findings section that list work, boxes or not; head = the first level 1 heading, Findings apart
export function scanPlan(text: string): { lines: string[]; boxes: PlanBox[]; found: PlanBox[]; listed: number; head: string | null } {
  const lines = text.split(/\r?\n/)
  const kinds = lineKinds(lines)
  const boxes: PlanBox[] = []
  const found: PlanBox[] = []
  let listed = 0
  let head: string | null = null
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? ''
    const k = kinds[i] as LineKind
    if (!k.fenced && !k.quoted && !k.finding && (k.heading ? STEP_HEAD : LIST_ITEM).test(line)) listed++
    if (head === null && k.heading && /^#[ \t]/.test(line) && !(line.length <= MAX_HEAD_CHARS && FINDINGS_HEAD.test(line))) head = line
    if (k.fenced || k.heading || k.quoted) continue
    const m = STEP_BOX.exec(line)
    if (m) (k.finding ? found : boxes).push({ at: i, indent: indentOf(line), open: m[2] === ' ', text: m[3] ?? '' })
  }
  return { lines, boxes, found, listed, head }
}
// a hash of what a chat or person wrote in the plan: the handoff blocks and the Code line, which taskpass writes, and blank lines
// are left out, so a handoff alone is no change of the plan
export function bodySig(text: string): number {
  const lines = text.split(/\r?\n/)
  const kinds = lineKinds(lines)
  return sigOf(lines.filter((l, i) => l.trim() !== '' && !(kinds[i] as LineKind).quoted && !/^Code:[ \t]/.test(l)).join('\n'))
}
// a box's text and its wrapped lines, one each
function partsOf(lines: string[], b: PlanBox): string[] {
  const parts = [b.text]
  for (let i = b.at + 1; i < lines.length; i++) {
    const line = lines[i] ?? ''
    if (line.trim() === '' || indentOf(line) <= b.indent || LIST_ITEM.test(line) || FENCE.test(line)) break
    parts.push(line.trim())
  }
  return parts
}
// the same joined by one space
export const wholeOf = (lines: string[], b: PlanBox): string => partsOf(lines, b).join(' ')
export const outermost = (bs: PlanBox[]) => {
  const top = bs.reduce((min, b) => Math.min(min, b.indent), Infinity)
  return bs.filter(b => b.indent === top)
}

// an open box as it is shown: why it waits, its mode, and its text without the hold marker, which stands at the end of the first
// line or of the whole box. A step whose sub-boxes all wait asks when the first of them does
function stateOf(lines: string[], b: PlanBox, stuck: Map<PlanBox, string>): { hold: string | null; mode: Mode | null; bare: string } {
  const all = wholeOf(lines, b)
  const hold = whyHeld(lines, b) ?? stuck.get(b) ?? null
  const bare = holdOf(b.text) !== null ? withoutHold(b.text) + all.slice(b.text.length) : holdOf(all) !== null ? withoutHold(all) : all
  return { hold, mode: hold === ASK_HOLD ? 'ask' : modeOf(all), bare }
}

// the box Auto works next, what is on hold before the plan's end, and the open sub-boxes: box order is run order.
// stuck = the open boxes with no hold of their own whose open sub-boxes all wait, with the first reason
function walk({ lines, boxes, found }: Pick<ReturnType<typeof scanPlan>, 'lines' | 'boxes' | 'found'>): { first: PlanBox | undefined; holds: string[]; subOpen: number; stuck: Map<PlanBox, string> } {
  const top = boxes.reduce((min, b) => Math.min(min, b.indent), Infinity)
  const fouter = outermost(found)
  // an open box with sub-boxes is a container: its work is its first open, unheld sub-box (depth first), it is held when every
  // open sub-box is, and it is its own work once every sub-box is checked (closing it is what is left)
  const stuck = new Map<PlanBox, string>()
  const pick = (i: number): { box: PlanBox } | { hold: string } => {
    const self = boxes[i] as PlanBox
    const own = whyHeld(lines, self)
    if (own !== null) return { hold: own }
    let end = i + 1
    while (end < boxes.length && (boxes[end] as PlanBox).indent > self.indent) end++
    const level = boxes.slice(i + 1, end).reduce((min, b) => Math.min(min, b.indent), Infinity)
    let hold: string | null = null
    for (let j = i + 1; j < end; j++) {
      const kid = boxes[j] as PlanBox
      if (kid.indent !== level || !kid.open) continue
      const r = pick(j)
      if ('box' in r) return r
      hold ??= r.hold
    }
    if (hold !== null) stuck.set(self, hold)
    return hold !== null ? { hold } : { box: self }
  }
  let first: PlanBox | undefined
  const holds: string[] = []
  let subOpen = 0
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i] as PlanBox
    if (b.indent !== top || !b.open) continue
    for (let j = i + 1; j < boxes.length && (boxes[j] as PlanBox).indent > top; j++) if ((boxes[j] as PlanBox).open) subOpen++
    const r = pick(i)
    if ('hold' in r) holds.push(r.hold)
    else first ??= r.box
  }
  // with no step left to send (every one closed or held) the first open, unheld finding goes out, in file order; a held finding
  // is skipped and counted like a held step. A finding is one box: its sub-boxes are not walked as a step's are.
  if (first === undefined) {
    for (const b of fouter) {
      if (!b.open) continue
      const h = whyHeld(lines, b)
      if (h !== null) holds.push(h)
      else first ??= b
    }
  }
  return { first, holds, subOpen, stuck }
}

// what is open in a plan: the outermost steps and findings, open and all, and those that wait: held itself, or every open sub-box is.
// readSteps counts held findings only when no step is free, as Auto needs it; here all count.
// modes = how many open ones have each tile
export type HeldBox = { text: string; hold: string; mode?: Mode; finding?: true }
export type Modes = Record<Mode | 'hold', number>
export function openWork(text: string): { steps: [number, number]; findings: [number, number]; modes: Modes; held: HeldBox[] } {
  const { boxes, found } = scanPlan(text)
  const modes: Modes = { do: 0, tell: 0, ask: 0, hold: 0 }
  const held: HeldBox[] = []
  for (const { tile, key: _, hold, ...box } of openBoxes(text)) {
    modes[tile]++
    if (hold !== undefined) held.push({ ...box, hold })
  }
  const count = (bs: PlanBox[]): [number, number] => [bs.filter(b => b.open).length, bs.length]
  return { steps: count(outermost(boxes)), findings: count(outermost(found)), modes, held }
}
// each open outermost step, then finding, in file order. tile = the mode that counts it: ask when marked so, else hold when it waits, else
// tell or do; no mark is do, as Auto sends it. key = the hash of its lines, by which its mark is set (withMode); none when the same lines
// stand twice, or when an open sub-step has a mark of its own, which one set here would not change
export type OpenBox = { text: string; tile: Mode | 'hold'; hold?: string; mode?: Mode; finding?: true; key?: number }
export function openBoxes(text: string): OpenBox[] {
  const scan = scanPlan(text)
  const { lines, boxes, found } = scan
  const { stuck } = walk({ lines, boxes, found: [] })
  const list = openTop(scan)
  const keys = list.map(({ b }) => sigOf(rawOf(lines, b).join('\n')))
  const times = new Map<number, number>()
  for (const k of keys) times.set(k, (times.get(k) ?? 0) + 1)
  return list.map(({ b, all, i: at }, i) => {
    const { hold, mode, bare } = stateOf(lines, b, stuck)
    const key = keys[i] as number
    return {
      text: cutWords(plain(withoutMode(bare)), MAX_STEP_CHARS), tile: mode === 'ask' ? 'ask' : hold !== null ? 'hold' : (mode ?? 'do'),
      ...(hold !== null ? { hold } : {}), ...(mode !== null ? { mode } : {}), ...(all === found ? { finding: true as const } : {}),
      ...(times.get(key) === 1 && !markedInside(lines, all, at) ? { key } : {}),
    }
  })
}
// where each box of openBoxes stands, in the same order: its first and last line, from 1, and its key
export function openLines(text: string): { line: number; end: number; key?: number }[] {
  const scan = scanPlan(text)
  const at = openTop(scan)
  return openBoxes(text).map(({ key }, i) => {
    const b = at[i]?.b as PlanBox
    return { line: b.at + 1, end: b.at + rawOf(scan.lines, b).length, ...(key !== undefined ? { key } : {}) }
  })
}
// the open outermost boxes with their place i in the list they stand in
const openTop = ({ boxes, found }: Pick<ReturnType<typeof scanPlan>, 'boxes' | 'found'>) => [boxes, found].flatMap(all => {
  const top = outermost(all)[0]?.indent
  return all.flatMap((b, i) => (b.open && b.indent === top ? [{ b, all, i }] : []))
})
const rawOf = (lines: string[], b: PlanBox) => lines.slice(b.at, b.at + partsOf(lines, b).length)
function markedInside(lines: string[], all: PlanBox[], at: number): boolean {
  const { indent } = all[at] as PlanBox
  for (let i = at + 1; i < all.length && (all[i] as PlanBox).indent > indent; i++) {
    const kid = all[i] as PlanBox
    if (kid.open && modeOf(wholeOf(lines, kid)) !== null) return true
  }
  return false
}
// the plan with the mark of one open box set, before its hold or at its end, and the box's new key; do takes the mark out, as none is do.
// null when no box has the key, or when the plan would not read the box as meant afterwards
export function withMode(text: string, key: number, mode: Mode): { text: string; key: number } | null {
  const before = openBoxes(text)
  const n = before.findIndex(b => b.key === key)
  if (n < 0) return null
  const scan = scanPlan(text)
  const box = openTop(scan)[n]?.b as PlanBox
  const at = box.at
  const own = rawOf(scan.lines, box)
  const raw = text.split('\n')
  const end = at + own.length
  const eol = raw[at]?.endsWith('\r') ? '\r\n' : '\n'
  const said = marked(own.join('\n'), mode).replaceAll('\n', eol) + (raw[end - 1]?.endsWith('\r') ? '\r' : '')
  const out = [...raw.slice(0, at), said, ...raw.slice(end)].join('\n')
  const after = openBoxes(out)
  const [was, now] = [before[n], after[n]] as [OpenBox, OpenBox | undefined]
  const waits = (b: OpenBox) => (b.hold === ASK_HOLD ? undefined : b.hold)
  if (after.length !== before.length || now?.key === undefined || now.text !== was.text || (now.mode ?? 'do') !== mode || (waits(was) !== undefined && waits(now) !== waits(was))) return null
  return { text: out, key: now.key }
}
function marked(box: string, mode: Mode): string {
  const bare = withoutMode(box)
  if (mode === 'do') return bare
  const first = bare.split('\n', 1)[0] as string
  const cut = holdOf(first) !== null ? holdAt(first)?.at : holdOf(bare) !== null ? holdAt(bare)?.at : undefined
  const head = bare.slice(0, cut).trimEnd()
  return `${head} [${mode}]${bare.slice(head.length)}`
}
export const heldCount = (text: string): number => openWork(text).held.length

// The plain Stop block uses the same order, sub-boxes and Findings as Auto.
export function nextBoxLine(text: string): string | null {
  return walk(scanPlan(text)).first?.text ?? null
}

// the ids a text starts with: "step 3", "3." or "3)", and letters with digits (P1.4, F-1, X-S14), alone or after a number. A bare
// number is a count ("3 tests fail"), not a step. Bounds {1..12} characters an id
const LEAD = /^[\s*_`~]{0,8}/
const VERB = /^(?:start|begin|do|continue with|go on with|move on to)[ \t]+/i
const STEP_WORD = new RegExp(`^(?:${STEP})[ \\t]+`, 'iu')
const NUMBER_ID = /^(\d{1,4}(?:\.\d{1,3}){0,3}[a-z]?)([.):]?)(?![\p{L}\p{N}])/u
const LETTER_ID = /^([A-Z]{1,3}(?:-[A-Z]{1,3})?-?\d{1,4}(?:\.\d{1,3}){0,3}[a-z]?)(?![\p{L}\p{N}]|\.\d)/u
const MAX_STEP_ID = 12
const idsOf = (text: string): string[] => headOf(text).ids
// the ids a text starts with, and the text after them
export function headOf(text: string): { ids: string[]; rest: string } {
  let t = text.slice(0, 80).replace(LEAD, '').replace(VERB, '').replace(LEAD, '')
  const named = STEP_WORD.test(t)
  t = t.replace(STEP_WORD, '')
  const out: string[] = []
  const n = NUMBER_ID.exec(t)
  if (n !== null && (named || n[2] !== '')) {
    out.push(n[1] as string)
    t = t.slice(n[0].length).replace(LEAD, '')
  }
  const l = LETTER_ID.exec(t)?.[1]
  if (l !== undefined) {
    out.push(l)
    t = t.slice(l.length)
  }
  return { ids: out.filter(id => id.length <= MAX_STEP_ID), rest: t + text.slice(80) }
}
// said = the Next of an answer. The id of the open step it starts with, when that step is not the plan's next one nor a step
// around it: a later or held step, or a finding while steps are left. null = the plan's order holds: said names the next step, work
// left over from a closed one, or no step of the plan at all
export function aheadOf(text: string, said: string): string | null {
  const ids = idsOf(said)
  if (ids.length === 0) return null
  const scan = scanPlan(text)
  // the cheap look first: most answers name no other open step, and then the plan is not walked
  const has = (b: PlanBox, id: string) => b.text.includes(id) && idsOf(b.text).includes(id)
  const open = [...scan.boxes, ...scan.found].filter(b => b.open)
  if (!ids.some(id => open.some(b => has(b, id)))) return null
  const { first } = walk(scan)
  if (first === undefined) return null
  // the next box and the boxes around it, from the inside out
  const now = new Set<PlanBox>([first])
  const list = scan.boxes.includes(first) ? scan.boxes : scan.found
  let indent = first.indent
  for (let i = list.indexOf(first) - 1; i >= 0 && indent > 0; i--) {
    const b = list[i] as PlanBox
    if (b.indent < indent) {
      now.add(b)
      indent = b.indent
    }
  }
  for (const id of ids) {
    if ([...now].some(b => has(b, id))) return null
    if (open.some(b => has(b, id))) return id
  }
  return null
}

// said = the Next of an answer. What is left of it without the clauses that name an open box on hold by its id: "step 15", "15." or
// a letter id (F-2, X-S14) at the clause's start, "step 15" or the letter id inside it. A number alone is a count, and an id that a
// free open box carries too names no held step. A clause ends at "; ", ". " or "then"; the dot after an id ends none.
// null = no clause names one, or nothing is left. The hold of that box stands in the plan: only what the Next says of it goes
const CLAUSE_END = /[.;]\s+(?:then\s+)?|,?\s+then\s+/gi
const ID_ALONE = new RegExp(`^(?:(?:${STEP})[ \\t]+)?(?=\\S*\\d)[\\p{L}\\p{N}-]{1,${MAX_STEP_ID}}$`, 'iu')
const ID_END = '(?![\\p{L}\\p{N}_/-]|\\.\\d)'
export function withoutHeld(text: string, said: string): string | null {
  const scan = scanPlan(text)
  const held = new Set<string>()
  const free = new Set<string>()
  for (const b of [...scan.boxes, ...scan.found]) {
    if (!b.open) continue
    const ids = idsOf(b.text)
    if (ids.length === 0) continue
    const to = whyHeld(scan.lines, b) !== null ? held : free
    for (const id of ids) to.add(id)
  }
  const ids = [...held].filter(id => !free.has(id) && said.includes(id))
  if (ids.length === 0) return null
  const inside = ids.map(id => {
    const name = id.replace(/\./g, '\\.')
    const byWord = new RegExp(`(?<![\\p{L}\\p{N}_-])(?:${STEP})[ \\t]+${name}${ID_END}`, 'iu')
    const byLetters = /^[A-Z]/.test(id) ? new RegExp(`(?<![\\p{L}\\p{N}_./\\\\-])${name}${ID_END}`, 'u') : null
    return (clause: string) => byWord.test(clause) || byLetters?.test(clause) === true
  })
  const names = (clause: string) => {
    const lead = idsOf(clause)
    return ids.some(id => lead.includes(id)) || inside.some(has => has(clause))
  }
  const parts: { sep: string; text: string }[] = []
  let at = 0
  let sep = ''
  for (const m of said.matchAll(CLAUSE_END)) {
    const piece = said.slice(at, m.index)
    if (m[0].startsWith('.') && ID_ALONE.test(piece.trim())) continue
    parts.push({ sep, text: piece })
    sep = m[0]
    at = m.index + m[0].length
  }
  parts.push({ sep, text: said.slice(at) })
  const kept = parts.filter(p => !names(p.text))
  if (kept.length === parts.length || kept.length === 0) return null
  const out = kept.map((p, i) => (i === 0 ? '' : p.sep) + p.text).join('').trim()
  return out === '' ? null : out
}

export function readSteps(file: string, text: string): Steps | null {
  if (!SAFE_FILE.test(file) || ARCHIVE_NAME.test(file)) return null
  const scan = scanPlan(text)
  const { lines, boxes, found } = scan
  // findings: their own outermost boxes; rows for the pane keep the open ones first, as the step rows do
  const ftop = found.reduce((min, b) => Math.min(min, b.indent), Infinity)
  const fouter = found.filter(b => b.indent === ftop)
  const fnd = fouter.length > 0
    ? { findings: { open: fouter.filter(b => b.open).length, total: fouter.length, items: paneRows(fouter.map(b => ({ done: !b.open, text: b.text.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, MAX_TASK_CHARS) }))) } }
    : {}
  const top = boxes.reduce((min, b) => Math.min(min, b.indent), Infinity)
  const steps = boxes.filter(b => b.indent === top)
  const open = steps.filter(b => b.open).length
  const { first, holds, subOpen } = walk(scan)
  const finding = first !== undefined && found.includes(first) ? { finding: true as const } : {}
  const held = holds.length > 0 ? { held: holds.length, hold: holds[0] as string } : {}
  const sub = subOpen > 0 ? { subOpen } : {}
  // box order = run order: an order line that names another order is a file error, Auto sends nothing until it is fixed
  const drift = orderDrift(text)
  const off = drift !== null ? { orderDrift: drift } : {}
  // no box anywhere, and yet a list of work: a plan Auto cannot read
  const loose = boxes.length === 0 && found.length === 0 && scan.listed >= LOOSE_MIN ? { loose: true as const } : {}
  if (first === undefined) return { open, done: steps.length - open, next: null, ...held, ...sub, ...off, ...loose, ...fnd }
  const parts = [first.text]
  for (let i = first.at + 1; i < lines.length; i++) {
    const line = lines[i] ?? ''
    if (line.trim() === '' || indentOf(line) <= first.indent || LIST_ITEM.test(line) || FENCE.test(line)) break
    parts.push(line)
  }
  const one = parts.map(p => p.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim()).join(' ').replace(/ {2,}/g, ' ')
  return { open, done: steps.length - open, next: one.length > MAX_STEP_CHARS ? `${one.slice(0, MAX_STEP_CHARS - 1)}…` : one, ...finding, ...held, ...sub, ...off, ...fnd }
}

// FNV-1a 32-bit over the UTF-16 units: a change check, not a security hash
export function sigOf(text: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
  return h >>> 0
}
