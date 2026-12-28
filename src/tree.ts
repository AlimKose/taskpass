// The plan tree of one .task folder: the main plan s0 and each goal of goals.md, the plans under it and what each waits for, as data (treeView) and as one
// Markdown page (treePage). Every state is computed from the plans' own boxes, holds and questions, never read from a status line
// someone has to keep. Pure: scripts/plan-tree.mjs reads the folder and writes the page.
import { GOAL_FIELD, openAsk } from './block.ts'
import { heldCount, MAX_TASK_CHARS, readSteps } from './plan.ts'
import { isPlanFile, PLAN_ID, planLinks } from './plans.ts'
import { cutWords, isNewName, nameId, numberedName, plain } from './text.ts'

export const GOALS_FILE = 'goals.md'
export const TREE_FILE = 'plan-tree.md'
// the form new plans are copied from: its ID and Parent lines are still to be filled in
const TEMPLATE_FILE = 'template.md'
// the first line of the page: a file without it was written by someone else and is never replaced
export const TREE_MARK = '<!-- taskpass plan-tree: written from the plan files, do not edit -->'
// goals {0..20}, one sentence of {1..300} characters each
const MAX_GOALS = 20
const MAX_GOAL_CHARS = 300
const GOAL_LINE = /^- ([^\s:]+): (.+)$/

export type Goal = { id: string; text: string }
// aim = the Goal line of a main plan, <letter>0, which is a goal of the tree and no plan under one; '' = it has none. held = how many of
// the open steps and findings wait, left out when none does
export type TreePlan = { file: string; aim?: string; id?: string; parent?: string; waits: string[]; bad: string[]; open: number; done: number; found: number; held?: number; next: string | null; hold: string | null; ask: string | null }
export type Tree = { goals: Goal[]; plans: TreePlan[]; cut: boolean; bad: number }
// what is open in some plans: the plans with an open box, their boxes that can go on and those that wait, and the plans that wait for an
// answer. Boxes = outermost steps and findings
export type OpenWork = { plans: number; free: number; held: number; ask: number }
// one plan as a reader sees it. below = the plans under it, over all levels, left out when there are none.
// depth 0 = right under its goal; why = the reason it has no place in the tree
export type TreeRow = { file: string; name: string; depth: number; state: string; done: number; total: number; below?: OpenWork; ask?: string; next?: string; why?: string }
// outside = the open plans that name no parent; noMain = neither a main plan nor goals, then every open plan that only lacks those is there
export type TreeView = { goals: (Goal & { closed: number; below: OpenWork; rows: TreeRow[] })[]; stray: TreeRow[]; outside: { open: OpenWork; rows: TreeRow[] }; noMain: boolean; cut: boolean; bad: number }

// a plan's words as one line: no Markdown marks and no link of its own
const shown = (s: string, max = MAX_TASK_CHARS) => cutWords(plain(s.replace(/\[([^\][]*)\]\([^()\s]*\)/g, '$1')), max)
// and no tag, once it stands in the page
const inPage = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')

export function readGoals(text: string): Goal[] {
  const out: Goal[] = []
  for (const line of text.split(/\r?\n/)) {
    const m = GOAL_LINE.exec(line)
    if (!m || !PLAN_ID.test(m[1] as string) || out.some(g => g.id === m[1])) continue
    out.push({ id: m[1] as string, text: shown(m[2] as string, MAX_GOAL_CHARS) })
    if (out.length === MAX_GOALS) break
  }
  return out
}

// false = the file is no part of the tree and no plan can wait for it: it has no ID and no Parent line, and an old name, or it is a
// note that quotes a plan's ID and has no box of its own
const isPart = (p: TreePlan) => p.aim !== undefined || inTree(p) || (p.id !== undefined && p.open + p.done + p.found > 0)
// what a plan file says. null = no plan by its name
export function anyPlan(file: string, text: string): TreePlan | null {
  if (!isPlanFile(file) || file === GOALS_FILE || file === TREE_FILE || file === TEMPLATE_FILE) return null
  const links = planLinks(text)
  // a new plan's name is its ID, whatever an ID line says
  const id = nameId(file)
  const aim = numberedName(file)?.n === 0 ? { aim: shown(GOAL_FIELD.exec(text)?.[1] ?? '', MAX_GOAL_CHARS) } : {}
  const s = readSteps(file, text)
  const held = heldCount(text)
  return { file, ...links, ...(id !== null ? { id, bad: links.bad.filter(b => b !== 'ID') } : {}), ...aim, open: s?.open ?? 0, done: s?.done ?? 0, found: s?.findings?.open ?? 0, ...(held > 0 ? { held } : {}), next: s?.next ?? null, hold: s?.hold ?? null, ask: openAsk(text) }
}

// a plan that has, or should have, a place: one with a Parent line and every new one but the main plan
export const inTree = (p: TreePlan) => p.aim === undefined && (p.parent !== undefined || p.bad.includes('Parent') || isNewName(p.file))
// the main plan first, then goals.md; of two with one ID the first
export function allGoals(goals: Goal[], plans: TreePlan[]): Goal[] {
  const mains = plans.filter(p => p.aim !== undefined).sort(byFile).map(p => ({ id: p.id as string, text: p.aim as string }))
  return [...mains, ...goals].filter((g, i, all) => all.findIndex(x => x.id === g.id) === i)
}
export const isClosed = (p: TreePlan) => p.open === 0 && p.found === 0 && p.done > 0
const byFile = (a: TreePlan, b: TreePlan) => (a.file < b.file ? -1 : 1)
const ASKS = 'waits for an answer'
const findings = (n: number) => `${n} finding${n === 1 ? '' : 's'} open`

// of the plans a Blocked-by line names: each ID with a step still open, and each that no plan has. An open finding holds nothing
const stillOpen = (ids: string[], byId: Map<string, TreePlan[]>): string[] => ids.flatMap(id => {
  const them = byId.get(id)
  if (them === undefined) return [`${id} (not found)`]
  return them.every(x => x.open === 0 && x.done > 0) ? [] : [id]
})
// the same for what has no tree: Auto (scripts/blocked-by.mjs), the Open plans window and the board
export const blockers = (ids: string[], read: TreePlan[]): string[] => stillOpen(ids, idMap(read.filter(isPart)))

// false = by its name alone the file is none of these plans: a new plan's ID is in its name, an old one's in its ID line
export function mayBe(file: string, ids: string[]): boolean {
  const id = nameId(file)
  return id === null || ids.includes(id)
}

// what a plan waits for, the reason it cannot remove itself first
function stateOf(p: TreePlan, byId: Map<string, TreePlan[]>): string {
  if (isClosed(p)) return 'closed'
  const waits = stillOpen(p.waits, byId)
  if (waits.length > 0) return `waits for ${waits.join(', ')}`
  if (p.ask !== null) return ASKS
  if (p.open === 0) return p.done > 0 ? `steps done, ${findings(p.found)}` : p.found > 0 ? findings(p.found) : 'no steps yet'
  if (p.next === null && p.hold !== null) return `on hold: ${shown(p.hold)}`
  return p.found > 0 ? `open, ${findings(p.found)}` : 'open'
}

// computed at each read and never written into a plan. A plan that waits for another one has no free box
function openWork(plans: TreePlan[], byId: Map<string, TreePlan[]>): OpenWork {
  const sum = { plans: 0, free: 0, held: 0, ask: 0 }
  for (const p of plans) {
    const state = stateOf(p, byId)
    const boxes = p.open + p.found
    const held = state.startsWith('waits for ') && state !== ASKS ? boxes : (p.held ?? 0)
    if (boxes > 0) sum.plans++
    sum.held += held
    sum.free += boxes - held
    if (state === ASKS) sum.ask++
  }
  return sum
}
const some = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`
const openWords = (w: OpenWork) => w.plans + w.free + w.held + w.ask === 0 ? 'nothing open' : [
  `${some(w.plans, 'plan')} open`, `${w.free} box${w.free === 1 ? '' : 'es'} free`, ...(w.held > 0 ? [`${w.held} on hold`] : []), ...(w.ask > 0 ? [`${w.ask} wait${w.ask === 1 ? 's' : ''} for an answer`] : []),
].join(', ')
// after the word Open
const openSum = (w: OpenWork) => openWords(w).replace(' open', '')

// the name a Parent line has for a main plan, s0
const MAIN_ID = /^[a-z]0$/
// why a plan of the tree hangs under no goal, or null when it does. noMain = the project has neither a main plan nor goals, so a plan
// that ends there is not wrong itself
export function strayWhy(p: TreePlan, goals: Set<string>, byId: Map<string, TreePlan[]>, noMain = false): string | null {
  const seen = new Set<TreePlan>([p])
  for (let at = p; ; ) {
    const mine = at === p
    if (noMain && at.parent === undefined && !at.bad.includes('Parent')) return null
    if (at.parent === undefined) return at.bad.includes('Parent') ? (mine ? 'its Parent line cannot be read' : `the Parent line of ${at.id} cannot be read`) : `${mine ? 'it' : at.id} has no Parent line`
    if (goals.has(at.parent) || (noMain && MAIN_ID.test(at.parent))) return null
    const up = byId.get(at.parent)
    if (up === undefined) return `no goal or plan is named ${at.parent}`
    if (up.length > 1) return `more than one plan is named ${at.parent}`
    at = up[0] as TreePlan
    if (seen.has(at)) return 'its parents make a loop'
    seen.add(at)
  }
}

export function idMap<P extends TreePlan>(plans: P[]): Map<string, P[]> {
  const byId = new Map<string, P[]>()
  for (const p of plans) if (p.id !== undefined) byId.set(p.id, [...(byId.get(p.id) ?? []), p])
  return byId
}

// the whole tree as data: every plan inTree says is in it once, under its goal or in stray
export function treeView({ goals: listed, plans: read, cut, bad }: Tree): TreeView {
  const plans = read.filter(isPart)
  const goals = allGoals(listed, plans)
  const byId = idMap(plans)
  const ids = new Set(goals.map(g => g.id))
  const tree = plans.filter(inTree).sort(byFile)
  const noMain = goals.length === 0
  const stray = new Map<TreePlan, string>()
  const free = read.filter(p => !inTree(p) && p.aim === undefined && p.open + p.found > 0)
  for (const p of tree) {
    const why = strayWhy(p, ids, byId, noMain)
    if (why !== null) stray.set(p, why)
    else if (noMain && !isClosed(p)) free.push(p)
  }
  free.sort(byFile)
  const kids = new Map<string, TreePlan[]>()
  for (const p of tree) if (!stray.has(p)) kids.set(p.parent as string, [...(kids.get(p.parent as string) ?? []), p])
  const row = (p: TreePlan, depth: number, why?: string, under: TreePlan[] = []): TreeRow => {
    const state = stateOf(p, byId)
    return {
      file: p.file,
      name: p.id ?? p.file.slice(0, -3),
      depth,
      state,
      done: p.done,
      total: p.open + p.done,
      ...(under.length > 0 ? { below: openWork(under, byId) } : {}),
      ...(p.ask !== null && state !== 'closed' ? { ask: shown(p.ask) } : {}),
      ...(p.next !== null ? { next: shown(p.next) } : {}),
      ...(why !== undefined ? { why } : {}),
    }
  }
  // a placed plan's parents end at a goal, so this walk ends; what hangs on an ID that is also a goal's is that goal's, not the plan's:
  // strayWhy stops at the goal too, so a walk past it could go round for ever
  type Placed = { p: TreePlan; row: TreeRow }
  const rows = (id: string, depth: number): Placed[] => (kids.get(id) ?? []).flatMap(p => {
    const under = p.id !== undefined && !ids.has(p.id) && byId.get(p.id)?.length === 1 ? rows(p.id, depth + 1) : []
    return [{ p, row: row(p, depth, undefined, under.map(x => x.p)) }, ...under]
  })
  // of two main plans with one ID the first is the goal
  const mains = plans.filter(p => p.aim !== undefined).sort(byFile)
  return {
    goals: goals.map(g => {
      const all = rows(g.id, 0)
      const main = mains.find(p => p.id === g.id)
      const below = openWork(all.map(x => x.p), byId)
      // the main plan has no row, so its own boxes are said in its sum; it is no plan under itself
      const own = main === undefined ? null : openWork([main], byId)
      return { ...g, closed: all.filter(x => x.row.state === 'closed').length, below: own === null ? below : { plans: below.plans, free: below.free + own.free, held: below.held + own.held, ask: below.ask + own.ask }, rows: all.map(x => x.row) }
    }),
    stray: [...stray].map(([p, why]) => row(p, 0, why)),
    outside: { open: openWork(free, byId), rows: free.map(p => row(p, 0)) },
    noMain,
    cut,
    bad,
  }
}

export function treePage(tree: Tree): string {
  const { goals, stray, outside, noMain, cut, bad } = treeView(tree)
  const lines = (r: TreeRow): string[] => {
    const pad = '  '.repeat(r.depth)
    return [
      `${pad}- ${r.name} · ${inPage(r.state)}${r.total > 0 ? ` · ${r.done}/${r.total} steps` : ''} · [${r.file}](${r.file})${r.why !== undefined ? ` · ${r.why}` : ''}`,
      ...(r.below !== undefined ? [`${pad}  - Below: ${openWords(r.below)}`] : []),
      ...(r.ask !== undefined ? [`${pad}  - Question: ${inPage(r.ask)}`] : []),
      ...(r.next !== undefined ? [`${pad}  - Next: ${inPage(r.next)}`] : []),
    ]
  }
  const out = [TREE_MARK, '', '# Plan tree']
  if (cut || bad > 0) out.push('', `Not every plan file was read${bad > 0 ? `: ${bad} unreadable or too big` : ''}.`)
  for (const g of goals) {
    out.push('', `## ${g.id}`, '', inPage(g.text), '', g.rows.length === 0 ? 'No plan names this goal.' : `${g.closed} of ${g.rows.length} plans closed. Open: ${openSum(g.below)}.`)
    if (g.rows.length > 0) out.push('', ...g.rows.flatMap(lines))
  }
  if (stray.length > 0) out.push('', '## No place in the tree', '', ...stray.flatMap(lines))
  if (outside.rows.length > 0) out.push('', noMain ? '## No main plan yet' : '## Open plans outside the tree', '', `Open: ${openSum(outside.open)}.`, '', ...outside.rows.flatMap(lines))
  return `${out.join('\n')}\n`
}
