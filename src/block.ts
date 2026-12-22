// The handoff block and the turn-end line as text: read, cut out of the answer, shown; the questions an answer ends on. Pure.
import type { Reading, Seen, TaskItem } from '../types'
import { GOAL, HEAD, LIVE, NEXT, PITFALL, QUESTION, TAG } from './legacy.mjs'
import { MAX_STEP_CHARS, MAX_TASK_CHARS, paneList, scanPlan } from './plan.ts'
import { ARCHIVE_NAME, SAFE_FILE } from './text.ts'

const HEADER = new RegExp(`^## (?:${HEAD}) (\\d{4}-\\d{2}-\\d{2})(?:T(\\d{2}):(\\d{2})Z)?`, 'gm')
// a header carries the minute it was written and its commit lands after it: a block this close to HEAD's move is its own
const FRESH_SLACK_MS = 3 * 60_000
// the last line of an answer, nothing after it: a block quoted in the text is not a block. A comment, so a surface that shows the
// raw answer before the hook runs renders nothing
const TURN_HEAD = new RegExp(`<!--\\s*(?:${TAG})\\s+\\.task[\\\\/]([A-Za-z0-9._-]{1,80}\\.md)\\s+(?=\\S)`, 'g')
const MAX_BODY_CHARS = 6_000
const NEXT_FIELD = new RegExp(`^(?:${NEXT}):[ \\t]*(.*)$`, 'm')
const QUESTION_FIELD = new RegExp(`^(?:${QUESTION}):[ \\t]*(.*)$`, 'm')
const GOAL_FIELD = new RegExp(`^(?:${GOAL}):[ \\t]*(.*)$`, 'm')
// "Next step" is read on this line alone: in the handoff line the field is "Next:", which the writer script asks for by that name
const NEXT_LINE = new RegExp(`^[ \\t]*(?:\\u27a1\\ufe0f?\\s*)?(?:Next step|${NEXT}):[ \\t]*(.+)$`, 'gmu')
const MAX_BLOCK_CHARS = 7_000
// the Turkish field names are the old form, still read so blocks in other projects keep working
const BLOCK_FIELD = new RegExp(` (?=(?:${NEXT}|${PITFALL}|${QUESTION}):)`)
// the ProposeGoal tool's bound, a condition a person reads whole; a longer line sets no goal, a cut one would change its meaning
const MAX_GOAL_CHARS = 500
// what starts a question line of an answer: the question_mark option, and person_mark for a question only the person can answer.
// Both are set once as the plugin registers. Bounds {1..16} characters on one line, none that would end the code span or a comment
// around it in the system prompt; else the default. The first release's "Question:" is always read
const ASK_DEFAULT = '❗'
const PERSON_DEFAULT = '❓'
const ASK_WORD = 'Question:'
const MAX_MARK_CHARS = 16
// ❗ and ❓ come with or without U+FE0F
const plain = (t: string) => t.replace(/\ufe0f/g, '')
export function saneMark(v: unknown, fallback = ASK_DEFAULT): string {
  const t = typeof v === 'string' ? v.trim() : ''
  return plain(t) !== '' && t.length <= MAX_MARK_CHARS && !/[\u0000-\u001f\u007f`<>]/.test(t) ? t : fallback
}
let mark = ASK_DEFAULT
let ownMark = PERSON_DEFAULT
export const askMark = () => mark
export const personMark = () => ownMark
export function setAskMarks(ask: unknown, person: unknown): void {
  mark = saneMark(ask)
  ownMark = saneMark(person, PERSON_DEFAULT)
}
// the sign a line starts with and what follows it; null for a line that is no question. The longer
// sign is tried first, and one sign set for both says nothing about who answers: the tag decides
function signOf(line: string): { person: boolean; rest: string } | null {
  const text = plain(line)
  const signs = [
    { sign: plain(mark), person: false },
    { sign: plain(ownMark), person: plain(ownMark) !== plain(mark) },
    { sign: ASK_WORD, person: false },
  ].sort((a, b) => b.sign.length - a.sign.length)
  const hit = signs.find(s => s.sign !== '' && text.startsWith(s.sign))
  return hit === undefined ? null : { person: hit.person, rest: text.slice(hit.sign.length) }
}
// the tail an answer's questions fit in; the question protocol keeps them last
const MAX_ASK_CHARS = 4_000
// a false hit only hides the button; prod-approve.js wants the word in the person's own sentence, so this text can never pass that gate
const PROD_WORD = new RegExp(`prod|${LIVE}|deploy`, 'i')
// the tag the model puts on a question line; any other tag, or none, counts as untagged and waits
const ASK_TAG = /^\s*\[(reversible|prod|outward|money|secret|delete|person)\]/i
type AskKind = 'reversible' | 'person' | 'protected' | 'untagged'
// what an answer with questions allows: reversible only when every line is tagged so and none names prod; person when one needs the
// person. The stricter of sign and tag wins: the person's sign makes a reversible, unknown or missing tag the person's
export function askKind(lines: readonly string[]): AskKind | null {
  if (lines.length === 0) return null
  const tags = lines.map(l => {
    const s = signOf(l)
    const tag = ASK_TAG.exec(s?.rest ?? l)?.[1]?.toLowerCase() ?? null
    return s?.person === true && (tag === null || tag === 'reversible') ? 'person' : tag
  })
  if (tags.includes('person')) return 'person'
  if (tags.some(t => t !== null && t !== 'reversible') || lines.some(l => PROD_WORD.test(l))) return 'protected'
  return tags.every(t => t === 'reversible') ? 'reversible' : 'untagged'
}
// the new chat opens on the old chat's last answer as the screen showed it, word for word, so it goes on from what that chat
// said and not from taskpass's reading of the plan. Only an answer that ends on a handoff line for the bound file is carried;
// the hidden line itself stays out, its block is in the file. Bounds {1..MAX_LAST_CHARS} chars, the tail kept: the Next and the
// question lines close the answer
const MAX_LAST_CHARS = 6_000
// anyEnd: the person's [New chat] also carries an answer with no handoff line; one naming another file is never carried
export function lastAnswer(answer: unknown, file: string | null, anyEnd = false): string | null {
  if (file === null || typeof answer !== 'string') return null
  const named = turnBlock(answer)?.file
  if (anyEnd ? named !== undefined && named !== file : named !== file) return null
  const shown = withoutBlock(answer).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]+/g, ' ').trim()
  if (shown === '') return null
  return shown.length > MAX_LAST_CHARS ? `…${shown.slice(-(MAX_LAST_CHARS - 1))}` : shown
}
const MAX_SEEN_ASKS = 20
export function saneSeen(v: any): Seen | null {
  if (v === null || typeof v !== 'object' || typeof v.last !== 'string' || v.last.length > MAX_LAST_CHARS) return null
  const next = typeof v.next === 'string' && v.next !== '' && v.next.length <= MAX_STEP_CHARS ? (v.next as string) : null
  if (v.last === '' && next === null) return null
  const asks = Array.isArray(v.asks) ? v.asks.filter((x: unknown): x is string => typeof x === 'string' && x !== '' && x.length <= MAX_ASK_CHARS).slice(0, MAX_SEEN_ASKS) : []
  return { last: v.last, next, asks }
}
// what an answer leaves for the next chat: its words as shown, its Next (the handoff line's, else its ➡️ line's) and its question
// lines in order; none for an answer whose handoff line names another file, or one with neither words nor a Next
export function seenOf(answer: unknown, file: string | null): Seen | null {
  if (file === null || typeof answer !== 'string') return null
  const named = turnBlock(answer)?.file
  if (named !== undefined && named !== file) return null
  const last = lastAnswer(answer, file, true) ?? ''
  const next = nextOf(answer, file) ?? (last !== '' ? arrowNext(answer) : null)
  return saneSeen({ last, next, asks: askLines(withoutBlock(answer)).reverse() })
}
// the last answer of a chat's transcript as the screen showed it: the text blocks of the last main-chain assistant message, when no
// prompt came after it. A prompt, a tool result or the start of the file before any text is none. Reads at most
// MAX_TAIL_LINES {1..5000} lines from the end; a line that is no JSON is skipped
const MAX_TAIL_LINES = 5_000
export function lastTurnAnswer(text: unknown): string | null {
  if (typeof text !== 'string') return null
  const lines = text.split('\n')
  let id: string | null = null
  const parts: string[] = []
  for (let i = lines.length - 1; i >= 0 && i >= lines.length - MAX_TAIL_LINES; i--) {
    const line = lines[i]?.trim() ?? ''
    if (line === '') continue
    let x: any
    try {
      x = JSON.parse(line)
    } catch {
      continue
    }
    if (x === null || typeof x !== 'object' || x.isSidechain === true) continue
    if (x.type === 'user' && x.isMeta !== true) break
    if (x.type !== 'assistant' || x.message?.model === '<synthetic>' || !Array.isArray(x.message?.content)) continue
    const mid = typeof x.message.id === 'string' ? x.message.id : ''
    const texts = x.message.content.filter((b: any) => b?.type === 'text' && typeof b.text === 'string' && b.text.trim() !== '').map((b: any) => b.text as string)
    if (texts.length === 0) {
      if (id !== null) break
      continue
    }
    if (id !== null && mid !== id) break
    id = mid
    parts.unshift(...texts)
  }
  return parts.length > 0 ? parts.join('\n\n') : null
}

// the comment that ends a text: where it starts, the file it names, its body {1..6000} characters. The end is found first and
// the head after it, so the time is linear; one pattern over both took 2.5 s on a comment of 2000 spaces that never closed
function endBlock(text: string): { at: number; file: string; body: string } | null {
  const all = text.trimEnd()
  if (!all.endsWith('-->')) return null
  const from = Math.max(0, all.length - MAX_BLOCK_CHARS)
  const inner = all.slice(from, -3).trimEnd()
  for (const m of inner.matchAll(TURN_HEAD)) {
    const body = inner.slice(m.index + m[0].length)
    if (body.length <= MAX_BODY_CHARS) return { at: from + m.index, file: m[1] ?? '', body }
  }
  return null
}
export function withoutBlock(text: string): string {
  const block = endBlock(text)
  return block === null ? text : text.slice(0, block.at)
}
// what the screen shows where the line was: the file it went to, so a saved handoff is never silent. "saved", not "handover":
// the line saves a block and the chat goes on
export const HANDOVER_LABEL = (file: string) => `saved: .task/${file}`
// displayContent is plain markdown with no colour: a red mark and bold are what it can carry, and only past the threshold,
// where a new chat is due; below it the label stays plain. A line saved to another file than the bound one leaves the bond: the
// screen says both files
const HANDOVER_SHOWN = (file: string, loud: boolean, held: string | null = null) => {
  const label = held !== null && held !== file && SAFE_FILE.test(held) ? `${HANDOVER_LABEL(file)}, this chat stays on .task/${held}` : HANDOVER_LABEL(file)
  return loud ? `🔴 **${label}**` : label
}
export function shownWithout(text: string, loud: boolean, held: string | null = null): string {
  const block = turnBlock(text)
  const rest = withoutBlock(text)
  if (block === null) return rest
  const body = rest.trimEnd()
  return `${body}${body === '' ? '' : '\n\n'}${HANDOVER_SHOWN(block.file, loud, held)}`
}
export function turnBlock(text: unknown): { file: string; body: string } | null {
  if (typeof text !== 'string') return null
  const block = endBlock(text)
  if (block === null || !SAFE_FILE.test(block.file) || ARCHIVE_NAME.test(block.file)) return null
  return { file: block.file, body: block.body.replace(/\s+/g, ' ').trim().split(BLOCK_FIELD).join('\n') }
}

// the Next of the handoff line this answer ends on, when the line names the bound file: what the chat just said it does next
// goes before the first open box. One line, control characters out, MAX_STEP_CHARS at most; '-' or empty is none
export function nextOf(answer: unknown, file: string): string | null {
  const block = turnBlock(answer)
  if (block === null || block.file !== file) return null
  const next = NEXT_FIELD.exec(block.body)?.[1] ?? ''
  const one = next.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/ {2,}/g, ' ').trim()
  if (one === '' || one === '-') return null
  return one.length > MAX_STEP_CHARS ? `${one.slice(0, MAX_STEP_CHARS - 1)}…` : one
}

// the "➡️ Next: <job>" line of an answer with no handoff line for the bound file: what the chat said it does next. The last
// such line counts
export function arrowNext(answer: unknown): string | null {
  if (typeof answer !== 'string') return null
  const all = [...withoutBlock(answer).slice(-MAX_ASK_CHARS).matchAll(NEXT_LINE)]
  const one = (all.at(-1)?.[1] ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/ {2,}/g, ' ').trim()
  if (one === '' || one === '-') return null
  return one.length > MAX_STEP_CHARS ? `${one.slice(0, MAX_STEP_CHARS - 1)}…` : one
}

// the question lines the answer ends on, last first. A next-step line under them is stepped over: it must not hide a question from Auto
export function askLines(text: unknown): string[] {
  if (typeof text !== 'string') return []
  const all = text.slice(-MAX_ASK_CHARS).split('\n').map(l => l.trim()).filter(l => l !== '').reverse()
  const lines = all.slice(Math.max(0, all.findIndex(l => l.search(NEXT_LINE) === -1)))
  const end = lines.findIndex(l => signOf(l) === null)
  return end === -1 ? lines : lines.slice(0, end)
}

// the answer ends on question lines and none of them names prod
export function isAsk(text: unknown): boolean {
  const asks = askLines(text)
  return asks.length > 0 && !asks.some(l => PROD_WORD.test(l))
}

// ts = header time of the newest block; null for a bound file that has none yet (its checkboxes still show)
// items = the step rows of the pane (paneList); done/total count the outermost steps
// findingRows = the Findings rows the pane shows; hidden = step rows past the MAX_TASKS cap; title = the plan's heading
export type Block = { ts: number | null; clear: boolean; file: string; goal: string | null; items: TaskItem[]; findingRows?: TaskItem[]; hidden?: number; title?: string | null; done: number; total: number; next: string | null; anyOpen: boolean }

// the newest block's header time and body; the first of two with the same minute
function newestBody(text: string): { ts: number; body: string } | null {
  let latest: { ts: number; from: number } | null = null
  for (const m of text.matchAll(HEADER)) {
    const ts = Date.parse(`${m[1]}T${m[2] ? `${m[2]}:${m[3]}` : '23:59'}:00Z`)
    if (Number.isNaN(ts) || (latest !== null && ts <= latest.ts)) continue
    latest = { ts, from: m.index + m[0].length }
  }
  if (latest === null) return null
  const rest = text.slice(latest.from)
  const end = rest.search(/^#{1,2} /m)
  return { ts: latest.ts, body: end === -1 ? rest : rest.slice(0, end) }
}

// clear = the block names a next step and no open question; anything else is a person's call; next = that step's raw text, null when empty or '-'
export function newestBlock(text: string, file: string): Block | null {
  const latest = newestBody(text)
  if (latest === null) return null
  const next = NEXT_FIELD.exec(latest.body)?.[1]?.trim() ?? ''
  const open = QUESTION_FIELD.exec(latest.body)?.[1]?.trim() ?? ''
  const named = next !== '' && next !== '-'
  return withItems(text, { ts: latest.ts, clear: named && open === '-', file, goal: null, items: [], done: 0, total: 0, next: named ? next : null, anyOpen: false })
}

// the question the newest block leaves open, as written; null for none, an empty one or '-'
export function openAsk(text: string): string | null {
  const ask = QUESTION_FIELD.exec(newestBody(text)?.body ?? '')?.[1]?.trim() ?? ''
  return ask === '' || ask === '-' ? null : ask
}

export function withItems(text: string, latest: Block): Block {
  const { boxes } = scanPlan(text)
  const goal = GOAL_FIELD.exec(text)?.[1]?.trim() ?? ''
  const anyOpen = boxes.some(b => b.open)
  const live = goal !== '' && goal !== '-' && goal.length <= MAX_GOAL_CHARS && anyOpen
  const pane = paneList(text)
  return { ...latest, anyOpen, goal: live ? goal : null, items: pane.steps, findingRows: pane.findings, hidden: pane.hidden, title: pane.title, done: pane.done, total: pane.total }
}

// every box is checked (anyOpen looks past the MAX_TASKS the pane lists) and the newest block still names a Next: the pane shows it as one more open row
export function handoffNext(block: Block): string | null {
  if (block.next === null || block.items.length === 0 || block.anyOpen) return null
  const one = block.next.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/ {2,}/g, ' ').trim()
  if (one === '') return null
  return one.length > MAX_TASK_CHARS ? `${one.slice(0, MAX_TASK_CHARS - 1)}…` : one
}
export const fresh = (r: Reading) => r.blockAt !== null && r.headAt !== null && r.blockAt + FRESH_SLACK_MS >= r.headAt
