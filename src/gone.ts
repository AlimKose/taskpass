// Which open boxes left a plan between two versions of its text, matched by number and words. Pure.
import type { KeptBox } from '../types'
import { headOf, holdOf, ON_HOLD, scanPlan, wholeOf } from './plan.ts'
import type { PlanBox } from './plan.ts'
import { cutWords, plain } from './text.ts'

// a box's text read {1..MAX_BOX_CHARS} characters; plans over MAX_BOXES boxes, or with more than MAX_CHANGED changed ones a side,
// are not compared: pairs grow with the square
const MAX_BOX_CHARS = 600
export const MAX_GONE_CHARS = 120
const MAX_BOXES = 2_000
const MAX_CHANGED = 200
// the same work in other words: this share of the shorter box's words, {0..1}. A merge needs more, since any long box holds a few
const SAME_WORDS = 0.6
const MERGED_WORDS = 0.8
// a long box cut to a line or two in other words: fewer words shared, but enough of them, and this many times the share of the next best
const CUT_WORDS = 0.33
const CUT_MIN = 8
const CUT_CLEAR = 1.5
// words every step may have
const COMMON = new Set(['the', 'and', 'for', 'with', 'its', 'from', 'that', 'this', 'also'])

const wordsOf = (s: string): string[] => {
  // "Check: tests pass" ends most steps and says nothing of which one it is
  const at = s.search(/\bcheck:/i)
  const own = at > 0 ? s.slice(0, at) : s
  return [...new Set((own.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []).filter(w => !COMMON.has(w)))]
}

// null = too many to compare
export function boxesOf(text: string): KeptBox[] | null {
  const { lines, boxes, found } = scanPlan(text)
  if (boxes.length + found.length > MAX_BOXES) return null
  const out: KeptBox[] = []
  for (const list of [boxes, found]) {
    // the boxes around the present one, from the outside in
    const around: { indent: number; i: number }[] = []
    for (const b of list as PlanBox[]) {
      while (around.length > 0 && around[around.length - 1]!.indent >= b.indent) around.pop()
      const line = plain((holdOf(b.text) !== null ? b.text.replace(ON_HOLD, '') : b.text).slice(0, MAX_BOX_CHARS))
      const { ids, rest } = headOf(line)
      const body = rest.toLowerCase().trim()
      const words = wordsOf(headOf(plain(wholeOf(lines, b).slice(0, MAX_BOX_CHARS))).rest)
      out.push({ open: b.open, ids, body: body !== '' ? body : line, words, shown: cutWords(line, MAX_GONE_CHARS), parent: around[around.length - 1]?.i ?? null })
      around.push({ indent: b.indent, i: out.length - 1 })
    }
  }
  return out
}

// "3" goes on as "3", or split as "3a" or "3.1"
const goesOn = (was: string, id: string) => id === was || (id.startsWith(was) && /^(?:[a-z]|\.\d)/.test(id.slice(was.length)))
const shares = (a: KeptBox, b: KeptBox) => {
  const has = new Set(b.words)
  return a.words.filter(w => has.has(w)).length
}

// the text of each open box of `was` that `now` has in no form: not the same words (whatever its place, tick, hold or section), not
// reworded, split or merged. In file order; a box inside one that is gone is not named apart, and one under a closed step went
// with it. When unsure a box counts as kept: a false note costs trust, and a box replaced under its own number reads as reworded
export function goneFrom(was: KeptBox[], now: KeptBox[]): string[] {
  const to = new Map<number, number>()
  const used = new Set<number>()
  const pair = (i: number, j: number) => {
    to.set(i, j)
    used.add(j)
  }
  // open boxes first, so of two with the same words the closed one is the one that left
  const order = [...was.keys()].sort((a, b) => Number(was[b]!.open) - Number(was[a]!.open))
  // unchanged: the same ids and words, then the same words under any number
  for (const keyOf of [(b: KeptBox) => `${b.open} ${b.ids.join(' ')} ${b.body}`, (b: KeptBox) => `${b.ids.join(' ')} ${b.body}`, (b: KeptBox) => b.body]) {
    const at = new Map<string, number[]>()
    now.forEach((b, j) => {
      if (used.has(j)) return
      const k = keyOf(b)
      const l = at.get(k)
      if (l === undefined) at.set(k, [j])
      else l.push(j)
    })
    for (const i of order) {
      if (to.has(i)) continue
      const j = at.get(keyOf(was[i]!))?.shift()
      if (j !== undefined) pair(i, j)
    }
  }
  const left = [...was.keys()].filter(i => !to.has(i))
  if (!left.some(i => was[i]!.open)) return []
  const fresh = [...now.keys()].filter(j => !used.has(j))
  if (left.length > MAX_CHANGED || fresh.length > MAX_CHANGED) return []
  // reworded: the closest pairs first, one to one
  const near = left.flatMap(i => fresh.flatMap(j => {
    const a = was[i]!
    const b = now[j]!
    const n = shares(a, b)
    const share = n / Math.max(1, Math.min(a.words.length, b.words.length))
    return share >= SAME_WORDS ? [{ i, j, n, score: share + (a.ids.some(id => b.ids.includes(id)) ? 1 : 0) }] : []
  }))
  near.sort((a, b) => b.score - a.score || b.n - a.n)
  for (const { i, j } of near) if (!to.has(i) && !used.has(j)) pair(i, j)
  // other words under the same number
  for (const i of left) {
    if (to.has(i)) continue
    const j = fresh.find(j => !used.has(j) && was[i]!.ids.some(id => now[j]!.ids.some(x => goesOn(id, x))))
    if (j !== undefined) pair(i, j)
  }
  // cut short: one new box is clearly the closest to it
  for (const i of left) {
    if (to.has(i)) continue
    const a = was[i]!
    const near = fresh.filter(j => !used.has(j)).map(j => {
      const n = shares(a, now[j]!)
      return { j, n, share: n / Math.max(1, Math.min(a.words.length, now[j]!.words.length)) }
    }).sort((x, y) => y.share - x.share)
    const best = near[0]
    if (best !== undefined && best.n >= CUT_MIN && best.share >= CUT_WORDS && best.share >= CUT_CLEAR * (near[1]?.share ?? 0)) pair(i, best.j)
  }
  // merged: an open box that changed now says it all
  const whole = new Set(was.map(b => b.words.join(' ')))
  const grown = now.filter(b => b.open && !whole.has(b.words.join(' ')))
  const merged = (a: KeptBox) => a.words.length > 0 && grown.some(b => shares(a, b) / a.words.length >= MERGED_WORDS)
  const out: string[] = []
  for (const i of left) {
    const a = was[i]!
    if (to.has(i) || !a.open || a.shown === '' || merged(a)) continue
    const p = a.parent
    const over = p !== null ? to.get(p) : undefined
    if (p !== null && (over === undefined || now[over]!.open === false)) continue
    out.push(a.shown)
  }
  return out
}
