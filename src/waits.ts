// What a text of a plan waits for, read from its words alone: a yes of the person to prod, or a day.
import { DAY_WORD, DOC_READ, DOC_RUN, LATEST, LIVE, LIVE_NOW, MONTHS } from './legacy.mjs'
import { saneDay } from './plans.ts'

// a step that names prod waits for the person: word-bounded, so "product" passes
export const RUN_PROD = new RegExp(`\\bprod(?:uction)?\\b|\\b${LIVE}|\\bdeploy`, 'i')
// the name of a document a step only reads or edits is no prod step: "read docs/prod-x.md" goes. Only a local .md path is left out,
// and only when a reading word governs it and nothing says to carry it out: a step in doubt waits. A script, a remote path
// (prod:/x.md, a URL) and every other word of the step still count
export const DOC = /(?<![^\s"'`()[\],;|])(?:[a-z]:)?[^\s"'`()[\],;|:]*\.md(?![\w-]|[./\\]\w)/gi
const READS = 'read|reread|reading|grep|rg|cat|head|tail|sed|view|see|look|check|review|compare|search|summari[sz]e|update|edit|write|rewrite|fix|correct|add|create|draft|commit|rename|link|translate'
const DOES = 'run|running|follow|following|execute|apply|perform|carry|do|go|work|walk|step|complete|finish|start|begin|use|using|per'
const READ_BEFORE = new RegExp(`\\b(?:${READS})\\b`, 'i')
const DO_BEFORE = new RegExp(`\\b(?:${DOES})\\b`, 'i')
// "run grep -n x docs/prod-x.md" reads
const RUN_READ = new RegExp(`\\brun\\s+(?=(?:${READS})\\b)`, 'gi')
const READ_AFTER = new RegExp(`^[^.;,]{0,40}?[^\\p{L}\\p{N}](?:${DOC_READ})`, 'iu')
// "then run the tests" is other work; "carry it out" is not
const DO_AFTER = new RegExp(`\\b(?:${DOES})\\s+(?:out\\s+|through\\s+)?(?:it|them|each|every|all|its|those|these|that|this|what|the\\s+(?:steps?|runbook|checklist|commands?|procedure))\\b|(?:${DOC_RUN})`, 'iu')
const GOES_LIVE = /\b(?:ship|releas|launch|publish|migrat|roll(?:ing)?[ -]?out|cut[ -]?over|go(?:es|ing)?[ -]live)/i
const CLAUSE = /[.;,]\s|\b(?:then|and)\b/i
function onlyRead(before: string, after: string): boolean {
  const clause = (before.replace(/"[^"]*"/g, ' ').split(CLAUSE).pop() ?? '').replace(RUN_READ, ' ')
  if (DO_BEFORE.test(clause) || DO_AFTER.test(after)) return false
  return READ_BEFORE.test(clause) || READ_AFTER.test(after)
}
// the plan's own name, bare or under .task/, never counts, whatever stands before it: the plan is what Auto runs
export const namesProd = (step: string, file: string | null): boolean => {
  const name = file === null ? null : file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const rest = name === null ? step : step.replace(new RegExp(`(?:(?<![\\w.-])\\.task[\\\\/]|(?<![\\w.\u00b7/\\\\-]))${name}(?![\\w\u00b7-]|[./\\\\]\\w)`, 'g'), ' ')
  if (!RUN_PROD.test(rest)) return false
  if (GOES_LIVE.test(rest.replace(DOC, ' '))) return true
  return RUN_PROD.test(rest.replace(DOC, (doc: string, at: number) => (onlyRead(rest.slice(0, at), rest.slice(at + doc.length)) ? ' ' : doc)))
}
// prod as the first part of a longer name, "tools/prod-pending/x.mjs" or "--by prod-ops": what a thing is called, not where the step acts
export const IN_NAME = /(?<![\w-])prod(?:uction)?(?=[-_][a-z])/gi
const STATE = new RegExp(LIVE_NOW, 'gi')
// what the board marks as a wait for a yes to prod. Narrower than namesProd, by which Auto stands still in doubt: a tool or a plan
// named after prod, and a word that says what is live, would mark half of the plans
export const asksProd = (text: string, file: string | null): boolean => namesProd(text.replace(IN_NAME, ' ').replace(STATE, ' '), file)

// A day as plans write it: 2026-12-30, also with a time behind it, 30.12.2026, 30 Dec 2026. One inside a file name, a path or an
// address names a thing, not a day to wait for. With no year, as in 30 Dec, the month is a whole word and no other number follows
const EN = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const EN_LONG = ['january', 'february', 'march', 'april', 'june', 'july', 'august', 'sept', 'september', 'october', 'november', 'december']
const DAY = new RegExp(`(?<![\\w./\\\\-])(?:(\\d{4}-\\d\\d-\\d\\d)(?=T\\d\\d:\\d\\d|(?![\\w/\\\\-]|\\.\\w))|(\\d{1,2})(?:\\.(\\d{1,2})\\.| (${EN.join('|')}|${MONTHS.join('|')})[a-z]{0,6} )(\\d{4})(?![\\w/\\\\-]|\\.\\w)|(\\d{1,2}) (${EN.join('|')}|${EN_LONG.join('|')}|${MONTHS.join('|')})(?![\\p{L}\\p{N}_/\\\\-]|\\.[\\p{L}\\p{N}_]|,? ?\\d{2,}(?![:\\d])))`, 'giu')
const monthOf = (name: string): number => MONTHS.indexOf(name) + 1 || EN.indexOf(name.slice(0, 3)) + 1
// the year a day with none was meant in: the one that puts it nearest to the day its text was written
function withYear(month: number, day: string, wrote: string): string | null {
  const far = (d: string): number => Math.abs(Date.parse(d) - Date.parse(wrote))
  const near = [-1, 0, 1].map(n => `${Number(wrote.slice(0, 4)) + n}-${String(month).padStart(2, '0')}-${day.padStart(2, '0')}`).filter(saneDay)
  return near.sort((a, b) => far(a) - far(b))[0] ?? null
}
// right before a day these say that it is waited for, as does a day that opens the text
const WAITS = new RegExp(`(?:^|~|(?<![\\p{L}\\p{N}])(?:after|from|by|until|till|before|due|look|${DAY_WORD}|${LATEST}):?)\\s*$`, 'iu')
// days {0..8} of a text, its first {600} characters
const MAX_DAYS = 8
const MAX_CHARS = 600
export type WaitDay = { day: string; sure?: true }
// sure = the text waits for that day; the others are only named, and may be what was: "put off on 2026-12-24". One with no year
// counts only when it is sure, and only with wrote, the day the text was written: "asked 3 May" is no wait for the next May
export function daysIn(text: string, wrote?: string): WaitDay[] {
  const said = text.slice(0, MAX_CHARS).replace(/`[^`]*`/g, ' _ ')
  const out: WaitDay[] = []
  for (const m of said.matchAll(DAY)) {
    const sure = WAITS.test(said.slice(0, m.index))
    let day: string | null
    if (m[7] !== undefined) {
      // "after 3 may ..." is the verb
      day = sure && saneDay(wrote) && m[7] !== 'may' ? withYear(monthOf(m[7].toLowerCase()), m[6] as string, wrote) : null
    } else {
      const month = m[4] === undefined ? Number(m[3]) : monthOf(m[4].toLowerCase())
      day = m[1] ?? `${m[5]}-${String(month).padStart(2, '0')}-${(m[2] as string).padStart(2, '0')}`
    }
    if (!saneDay(day)) continue
    out.push({ day, ...(sure ? { sure: true as const } : {}) })
    if (out.length === MAX_DAYS) break
  }
  return out
}
// the day that counts on the reader's own day today: the first one the text waits for, come or not, else the first one named that
// has not passed
export function dayOf(days: readonly WaitDay[], today: string): string | null {
  const sure = days.filter(d => d.sure)
  const list = (sure.length > 0 ? sure : days.filter(d => d.day >= today)).map(d => d.day)
  return list.sort()[0] ?? null
}
// the first day a hold's reason waits for, in {8..15} characters: "until 4 Jan", or "due 4 Jan" from that day on, since no hold lifts by
// itself. The year stands there when the day is more than half a year away; null = the reason waits for no day
const FAR_MS = 180 * 86_400_000
export function holdDay(reason: string, today: string): string | null {
  const sure = daysIn(reason, today).filter(d => d.sure)
  const day = dayOf(sure, today)
  if (day === null) return null
  const [y, m, d] = day.split('-').map(Number) as [number, number, number]
  const name = EN[m - 1] as string
  const year = Math.abs(Date.parse(day) - Date.parse(today)) > FAR_MS ? ` ${y}` : ''
  return `${day <= today ? 'due' : 'until'} ${d} ${name[0]!.toUpperCase()}${name.slice(1)}${year}`
}
