// What is wrong with the plans of one .task folder: IDs and links that lead nowhere, waits for work that is closed, findings nobody
// owns. must = a plan of the tree is wrong; notes = the same faults in old plans with no Parent line, which nobody has to mend, and
// what is only read out of free words. Pure:
// scripts/plan-tree.mjs --check reads the folder, compares the written page and prints both lists.
import { STEP } from './legacy.mjs'
import { saidCode, SANE_CODE } from './names.mjs'
import { headOf, holdOf, lineKinds, outermost, type PlanBox, scanPlan, whyHeld, wholeOf } from './plan.ts'
import { PLAN_ID, planLinks } from './plans.ts'
import { cutWords, isNewName, NAME_CHARS, plain, unescapeDots } from './text.ts'
import { allGoals, idMap, inTree, strayWhy, type Tree, type TreePlan } from './tree.ts'

// a box another plan's box can wait for; why = its hold
type NamedBox = { open: boolean; why: string | null }
// steps = each step's own id ("P4", "Y9b") and whether every box that starts with it is closed; ids = the boxes, findings too, that
// start with each id; holds = the open boxes on hold;
// loose = the open findings with no hold; names = the plan files the text names; low = the ID, Parent and Blocked-by lines that stand
// below the first ## section, where planLinks does not look, and that the head does not have
export type PlanFacts = { boxes: boolean; code?: string; steps: Map<string, boolean>; ids: Map<string, NamedBox[]>; holds: { box: string; why: string; at: NamedBox }[]; loose: number; names: Set<string>; low: string[] }

// a file whose name no reader takes, with a box or a Parent line in it
export type LostPlan = { name: string; parent: boolean }

const MAX_BOX_CHARS = 60
const MAX_NAME_CHARS = 80
const LINK_LINE = /^(ID|Parent|Blocked-by):(.*)$/
const FILE_NAME = new RegExp(`[${NAME_CHARS}]{1,77}\\.md(?![A-Za-z0-9])`, 'g')
// the words of a hold's reason that can name a plan or a step; "§S7" is a section
const WORD = /(?<![\p{L}\p{N}._§-])[A-Za-z0-9][A-Za-z0-9._-]*/gu
// a number alone is a step only beside the word: "step 5", "steps 23 to 26", "5. step". "7 days", "batch 2" and a date are none
const NUMBER = /^\d+$/
const STEP_BEFORE = new RegExp(`(?<![\\p{L}\\p{N}])(?:${STEP})s? (?:\\d+(?:, ?| and | or | to ))*$`, 'iu')
const STEP_AFTER = new RegExp(`^\\. (?:${STEP})`, 'iu')
// the number a plan's ID starts with, "T37" of "T37-Feed"
const PLAN_NUMBER = /^[A-Z]{1,3}\d{1,4}$/
// a hold that waits for one box of another plan, the whole reason: "after s4 F-149". The id has a digit, as a box's id has
const AFTER = /^after ([A-Za-z][A-Za-z0-9._-]{0,63}) ((?=[A-Za-z.-]*\d)[A-Za-z0-9._-]{1,12})$/
// a name a plan could have, so "after step 27" stays free words
const PLAN_NAME = /^(?:[a-z]{1,3}\d{1,3}|[A-Z]{1,3}\d{1,4})$/

function lowLinks(text: string, lines: string[]): string[] {
  const kinds = lineKinds(lines)
  const at = lines.findIndex(l => l.startsWith('## '))
  const { id, parent, waits, bad } = planLinks(text)
  const said = new Set([...(id !== undefined ? ['ID'] : []), ...(parent !== undefined ? ['Parent'] : []), ...(waits.length > 0 ? ['Blocked-by'] : []), ...bad])
  const low = at === -1 ? [] : lines.slice(at).flatMap((l, i) => {
    const k = kinds[at + i]
    const m = k === undefined || k.fenced || k.quoted ? null : LINK_LINE.exec(l)
    // words after the colon are prose, only IDs make it a link line
    return m !== null && !said.has(m[1] as string) && (m[2] as string).split(',').every(x => PLAN_ID.test(x.trim())) ? [m[1] as string] : []
  })
  return [...new Set(low)]
}

export function planFacts(text: string): PlanFacts {
  const { lines, boxes, found } = scanPlan(text)
  const steps = new Map<string, boolean>()
  for (const b of boxes) for (const id of headOf(b.text).ids) steps.set(id, !b.open && steps.get(id) !== false)
  const hold = (b: PlanBox) => holdOf(b.text) ?? holdOf(wholeOf(lines, b))
  const ids = new Map<string, NamedBox[]>()
  const holds = [...boxes, ...found].flatMap(b => {
    const why = b.open ? hold(b) : null
    const at = { open: b.open, why }
    const own = headOf(b.text).ids
    for (const id of own) ids.set(id, [...(ids.get(id) ?? []), at])
    return why === null ? [] : [{ box: own[0] ?? cutWords(plain(b.text), MAX_BOX_CHARS), why, at }]
  })
  const code = saidCode(text)
  return {
    boxes: boxes.length + found.length > 0,
    ...(code !== undefined && SANE_CODE.test(code) ? { code } : {}),
    steps,
    ids,
    holds,
    loose: outermost(found).filter(b => b.open && whyHeld(lines, b) === null).length,
    names: new Set(unescapeDots(text).match(FILE_NAME) ?? []),
    low: lowLinks(text, lines),
  }
}

export type CheckedPlan = TreePlan & { facts: PlanFacts }
const stepsDone = (p: TreePlan) => p.open === 0 && p.done > 0

const plansNamed = (w: string, byId: Map<string, CheckedPlan[]>) => byId.get(w) ?? (PLAN_NUMBER.test(w) ? [...byId].flatMap(([id, them]) => (id.startsWith(`${w}-`) ? them : [])) : [])

// the one box a hold of the exact form waits for, or what is wrong with it; null = the hold is in other words
function waitOf(why: string, byId: Map<string, CheckedPlan[]>): { box: NamedBox } | { fault: string } | null {
  const [, plan, id] = AFTER.exec(why) ?? []
  if (plan === undefined || id === undefined) return null
  const them = plansNamed(plan, byId)
  if (them.length === 0) return PLAN_NAME.test(plan) ? { fault: `no plan is named ${plan}` } : null
  if (them.length > 1) return { fault: `more than one plan is named ${plan}` }
  const boxes = them[0]?.facts.ids.get(id) ?? []
  const [box] = boxes
  if (box === undefined) return { fault: 'no box there has that id' }
  return boxes.length > 1 ? { fault: 'more than one box there has that id' } : { box }
}
// whether the box waits, over any number of boxes, for itself
function boxInRing(at: NamedBox, byId: Map<string, CheckedPlan[]>): boolean {
  const seen = new Set<NamedBox>()
  for (let b: NamedBox | null = at; b !== null && !seen.has(b); ) {
    seen.add(b)
    const w: ReturnType<typeof waitOf> = b.why === null ? null : waitOf(b.why, byId)
    b = w !== null && 'box' in w ? w.box : null
    if (b === at) return true
  }
  return false
}

// the closed work a hold's reason names in free words, or null while anything it names is open or it names no plan and no step
function closedIn(why: string, p: CheckedPlan, tree: CheckedPlan[], byId: Map<string, CheckedPlan[]>): string | null {
  const said: string[] = []
  for (const { 0: raw, index } of why.matchAll(WORD)) {
    const w = raw.replace(/[._-]+$/, '')
    if (NUMBER.test(w) && !STEP_BEFORE.test(why.slice(0, index)) && !STEP_AFTER.test(why.slice(index + w.length))) continue
    const plans = plansNamed(w, byId)
    // a step of the plan itself first, then a plan, then a step of the other plans in the tree
    const own = p.facts.steps.get(w)
    const states = own !== undefined ? [own] : plans.length > 0 ? plans.map(stepsDone) : tree.flatMap(o => o.facts.steps.get(w) ?? [])
    if (states.length === 0) continue
    if (states.includes(false)) return null
    said.push(w)
  }
  return said.length > 0 ? said.join(', ') : null
}

// whether what p waits for waits, over any number of plans, for p. Closed work ends a wait
function waitsForItself(p: CheckedPlan, byId: Map<string, CheckedPlan[]>): boolean {
  const seen = new Set<CheckedPlan>()
  const todo = [p]
  for (let at = todo.pop(); at !== undefined; at = todo.pop())
    for (const x of at.waits.flatMap(id => byId.get(id) ?? [])) {
      if (stepsDone(x) || seen.has(x)) continue
      if (x === p) return true
      seen.add(x)
      todo.push(x)
    }
  return false
}

export function checkTree({ goals: listed, plans, cut, bad, lost = [] }: Omit<Tree, 'plans'> & { plans: CheckedPlan[]; lost?: LostPlan[] }): { must: string[]; notes: string[] } {
  const must: string[] = []
  const notes: string[] = []
  const say = (them: TreePlan[], what: string) => (them.some(p => inTree(p) || p.aim !== undefined) ? must : notes).push(`${them.map(p => p.file).join(', ')}: ${what}`)
  if (cut || bad > 0) must.push('not every plan file was read')
  for (const f of lost) (f.parent ? must : notes).push(`"${cutWords(plain(f.name), MAX_NAME_CHARS)}": no part of taskpass reads a file with this name (letters, digits, . _ - and the middle dot, 80 characters at most)`)
  plans = [...plans].sort((a, b) => (a.file < b.file ? -1 : 1))

  // a file with no box and no Parent line is a note that quotes a plan's ID, not a second plan
  const real = plans.filter(p => p.facts.boxes || inTree(p) || p.aim !== undefined)
  const tree = real.filter(inTree)
  const byId = idMap(real)
  const goals = allGoals(listed, plans)
  const ids = new Set(goals.map(g => g.id))
  for (const [id, them] of byId) {
    if (them.length > 1) say(them, `more than one plan has the ID ${id}`)
    if (ids.has(id) && them.every(p => p.aim === undefined)) say(them, `the ID ${id} is a goal's`)
  }
  const noMain = goals.length === 0
  if (noMain && tree.length > 0) notes.push(`no main plan and no goals: ${tree.length} plan${tree.length === 1 ? ' hangs' : 's hang'} under nothing`)
  const byCode = new Map<string, CheckedPlan[]>()
  for (const p of plans) if (p.facts.code !== undefined) byCode.set(p.facts.code, [...(byCode.get(p.facts.code) ?? []), p])
  for (const [code, them] of byCode) if (them.length > 1) say(them, `more than one plan has the Code ${code}`)

  for (const p of real) {
    if (p.aim === '') say([p], 'the main plan has no Goal line')
    for (const name of p.bad) if (name !== 'Parent') say([p], `its ${name} line cannot be read`)
    if (inTree(p)) {
      if (p.id === undefined && !p.bad.includes('ID')) say([p], isNewName(p.file) ? 'its name has no number' : 'it has a Parent line and no ID line')
      const why = strayWhy(p, ids, byId, noMain)
      if (why !== null) say([p], why)
    }
    // a Parent line down there means the plan for the tree, though nothing else of it is in one
    if (p.facts.low.length > 0) (p.facts.low.includes('Parent') || inTree(p) || p.aim !== undefined ? must : notes).push(`${p.file}: its ${p.facts.low.join(' and ')} line stands below the first ## section, where it is not read`)
    if (waitsForItself(p, byId)) say([p], 'it is in a ring of plans that wait for each other')
    for (const id of p.waits) {
      const them = byId.get(id)
      if (them === undefined) say([p], `Blocked-by names ${id}, and no plan has that ID`)
      else if (them.every(stepsDone)) say([p], `Blocked-by names ${id}, whose steps are all closed`)
    }
    for (const h of p.facts.holds) {
      const wait = waitOf(h.why, byId)
      if (wait === null) {
        // free words are a guess, so no fault
        const closed = closedIn(h.why, p, tree, byId)
        if (closed !== null) notes.push(`${p.file}: "${h.box}" is on hold for closed work: ${closed}`)
      } else if ('fault' in wait) say([p], `"${h.box}" is on hold ${h.why}: ${wait.fault}`)
      else if (!wait.box.open) say([p], `"${h.box}" is on hold ${h.why}: that box is closed`)
      else if (boxInRing(h.at, byId)) say([p], `"${h.box}" is on hold ${h.why}: the boxes wait for each other`)
    }
    // an owner is another plan of the tree with work left that names this file
    const n = p.facts.loose
    if (n > 0 && p.open === 0 && !tree.some(o => o !== p && o.open > 0 && o.facts.names.has(p.file)))
      say([p], `${n} finding${n === 1 ? '' : 's'} open with no step left, and no open plan of the tree names the file`)
  }
  return { must, notes }
}
