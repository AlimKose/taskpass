// What the first page lists of a plan: what is due, what waits for the person, what comes on a day and what is on hold
import { dayOf } from '../src/waits.ts'

// a step's own name: "16b.", "F-30", "S1b-4". With no letter in front only a point or a colon makes it one, "767 the fee" has none
const ID = /^(?!\d{4}-)(?:([A-Z]{1,3}-?\d+[a-z]?\d*(?:[.-]\d+[a-z]?)*)[.:]?|(\d+[a-z]?\d*(?:\.\d+)*)[.:])\s+/
// a sentence ends with a word: after a digit the point may be the one of a number or a day
const MIN = 12, MAX = 100
// A text in parts: { id, title, full, check }. title = its first sentence, full = what the title leaves out
export function wordsOf(text) {
  let rest = text.replace(/\[([^\]]*)\]\([^)]*\)/g,'$1').replace(/\*\*|`/g,'').replace(/\s+/g,' ').trim()
  const m = ID.exec(rest), id = m?.[1] ?? m?.[2]
  if (m) rest = rest.slice(m[0].length)
  const at = /(?:^|\s)(?:Check|Done when):\s+/.exec(rest), check = at ? rest.slice(at.index+at[0].length) : ''
  if (at?.index) rest = rest.slice(0,at.index)
  const aside = /^(\([^()]{1,80}\))[.:]?\s+(?=\S)/.exec(rest)
  const said = aside ? rest.slice(aside[0].length) : rest
  const end = [...said.slice(0,MAX+1).matchAll(/(?<!\d)[.!?](?=\s)/g)].find(x => x.index >= MIN)?.index
  let title = said, full = ''
  if (end !== undefined) { title = said.slice(0,end+1); full = said.slice(end+1).trim() }
  else if (said.length > MAX) { title = said.slice(0,MAX-1).replace(/\s+\S*$/,'')+'…'; full = said }
  if (aside) full = [aside[1],full].filter(Boolean).join(' ')
  return {...(id ? {id} : {}),title,...(full ? {full} : {}),...(at?.index && check ? {check} : {})}
}
// the day a text waits for. One of today that is only named is what was counted or said today, no day to act on
const waitDay = (days,today) => dayOf((days ?? []).filter(d => d.sure || d.day > today),today)
// A step marked [ask] is a decision, but not yet while it waits for another step.
// g = due, word (a decision of the person), next (a day to come) or hold
export function itemsOf(info,today) {
  const {plan,handoff} = info
  if (!plan) return []
  const out = []
  const place = (day,word) => day ? (day <= today ? 'due' : 'next') : word ? 'word' : 'hold'
  if (handoff?.question) out.push({g:'word',...wordsOf(handoff.question),ask:true})
  for (const h of plan.held ?? []) {
    const day = waitDay(h.days,today)
    out.push({g:place(day,h.live || (h.mode === 'ask' && !/^after /i.test(h.hold))),...wordsOf(h.text),hold:h.hold,...(h.mode ? {mode:h.mode} : {}),...(day ? {day} : {}),...(h.live ? {live:true} : {}),...(h.finding ? {finding:true} : {})})
  }
  // the next step may be one of these in other words
  const next = plan.waits?.find(w => w.from === 'the next step')
  if (next) {
    const day = waitDay(next.days,today)
    if (day ? !out.some(i => i.day === day) : next.live && !out.some(i => i.g === 'word')) out.push({g:place(day,next.live),...wordsOf(handoff?.next ?? plan.next),step:true,...(day ? {day} : {}),...(next.live ? {live:true} : {})})
  }
  return out
}
