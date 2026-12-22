// A plan's box order is its run order: Auto sends the first open box (readSteps in plan.ts). A prose line that names
// another order ("Order: P1.0, P1.5, P1.2; P1.4 only after P1.5") cannot change that, so the two must agree.
// Pure, and loaded by both the plugin (src/plan.ts) and scripts/handoff-write.mjs.
//
// orderDrift(text) -> null, or "<a> before <b>": box <a> sits above box <b> in the file while the order line wants <b> first
// (the first such pair in file order). Same scan as readSteps: boxes outside code fences and handoff blocks, the outermost
// level only, open ones only (an open box on hold still counts: the marker leaves one day). An order line starts (after
// blockquote marks, a bullet or bold) with Order as a whole word; the ids it names are letters + digits + .digits + an optional
// letter (P1.4, F3.2, F3.2g), read from a box's first token. An id with no open box, a box the line does not name, and a line
// naming fewer than two open boxes take no part.

import { HEAD, ORDER } from './legacy.mjs'

const FENCE = /^[ \t]*(`{3,}|~{3,})/
const BLOCK_HEAD = new RegExp(`^## (?:${HEAD}) \\d{4}-\\d{2}-\\d{2}`)
const STEP_BOX = /^([ \t]*)- \[([ xX])\] (.+)$/
const ORDER_LINE = new RegExp(`^[ \\t]*(?:>[ \\t]*)*(?:[-*+][ \\t]+)?(?:\\*\\*|__)?(?:${ORDER})(?![\\p{L}\\p{N}])`, 'iu')
const IDS_IN_LINE = /(?<![\w.])[A-Z]{1,3}\d+(?:\.\d+)*[a-z]?(?!\w)/gu
const BOX_ID = /^(?:\d+[.)][ \t]+)?(?:\*\*|__|`)?([A-Z]{1,3}\d+(?:\.\d+)*[a-z]?)(?!\w)/u
// an id is 12 characters at most: the name travels into taskpass's notes and toasts
const MAX_ID = 12
const indentOf = (line) => (/^[ \t]*/.exec(line)?.[0] ?? '').replace(/\t/g, '    ').length

/** @param {string} text @returns {string | null} */
export function orderDrift(text) {
  const lines = text.split(/\r?\n/)
  const boxes = []
  const orders = []
  let fence = null
  let quoted = false
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? ''
    const f = FENCE.exec(line)?.[1]
    if (fence !== null) {
      if (f !== undefined && f[0] === fence[0] && f.length >= fence.length && line.trim() === f) fence = null
      continue
    }
    if (f !== undefined) {
      fence = f
      continue
    }
    if (/^#{1,6}[ \t]/.test(line)) {
      quoted = BLOCK_HEAD.test(line)
      continue
    }
    if (quoted) continue
    const m = STEP_BOX.exec(line)
    if (m) boxes.push({ indent: indentOf(line), open: m[2] === ' ', text: m[3] ?? '' })
    else if (ORDER_LINE.test(line)) orders.push(line)
  }
  if (orders.length === 0 || boxes.length === 0) return null
  const top = boxes.reduce((min, b) => Math.min(min, b.indent), Infinity)
  const open = new Set()
  for (const b of boxes) {
    if (b.indent !== top || !b.open) continue
    const id = BOX_ID.exec(b.text)?.[1]
    if (id !== undefined && id.length <= MAX_ID) open.add(id)
  }
  for (const line of orders) {
    const said = new Map([...new Set(line.match(IDS_IN_LINE) ?? [])].filter((id) => id.length <= MAX_ID).map((id, i) => [id, i]))
    // the open boxes the line names, in file order, each with its place in the line
    const named = [...open].filter((id) => said.has(id)).map((id) => ({ id, rank: said.get(id) }))
    for (let i = 1; i < named.length; i++) {
      const a = named[i - 1]
      const b = named[i]
      if (a.rank > b.rank) return `${a.id} before ${b.id}`
    }
  }
  return null
}
