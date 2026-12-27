// The plan map of each project: its goals or branches, the plans under them and what each waits for, as src/tree.ts computes it.
// The main plan, <letter>0, is the centre, and the branch plans under it, sr·repricer.md, are the branches.
import path from 'node:path'
import { isNewName } from '../src/names.mjs'
import { treeView } from '../src/tree.ts'
import { keyOf, stem } from './chats.mjs'
import { fileUrl } from './links.mjs'

// a plan that names no parent is placed by a word of its file name, while it was touched in the last {30} days
const DAYS = 30
const MAX_BRANCHES = 60
const NONE = '?'
const isBranch = p => isNewName(p.file) && /^[a-z]{2,3}$/.test(p.id ?? '')
const text = (s, max) => typeof s === 'string' && s.trim() === s && s.length >= 1 && s.length <= max && !/[\u0000-\u001f]/.test(s)
const keys = (o, want) => o !== null && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).sort().join() === want

// branches.json next to the board's own state: { "<project folder>": [{ "id": "sr", "name": "repricer", "words": ["repric", "^walmart"] }] }.
// Two letters are a branch, a third one a branch inside it. A word is looked for in the file name, with ^ at its start only.
// null = the file does not hold that, and none of it is used
export function readBranches(value) {
  if (value === undefined) return new Map()
  if (value === null || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length > 500) return null
  const out = new Map()
  for (const [project, list] of Object.entries(value)) {
    if (!text(project, 255) || !Array.isArray(list) || list.length < 1 || list.length > MAX_BRANCHES) return null
    const ids = new Set()
    for (const b of list) {
      if (!keys(b, 'id,name,words') || !/^[a-z]{2,3}$/.test(b.id) || ids.has(b.id) || !text(b.name, 40)) return null
      if (!Array.isArray(b.words) || b.words.length < 1 || b.words.length > 40 || !b.words.every(w => typeof w === 'string' && /^\^?[a-z0-9._-]{1,40}$/.test(w))) return null
      ids.add(b.id)
    }
    if (list.some(b => b.id.length === 3 && !ids.has(b.id.slice(0, 2)))) return null
    out.set(project, list)
  }
  return out
}
function branchOf(list, file) {
  const f = file.toLowerCase()
  const fits = b => b.words.some(w => (w.startsWith('^') ? f.startsWith(w.slice(1)) : f.includes(w)))
  const top = list.find(b => b.id.length === 2 && fits(b))
  return top === undefined ? NONE : (list.find(b => b.id.length === 3 && b.id.startsWith(top.id) && fits(b)) ?? top).id
}
const tone = s => (s === 'closed' ? 'done' : s === 'waits for an answer' ? 'ask' : s.startsWith('waits for ') || s.startsWith('on hold') ? 'hold' : 'open')
// GOAL-Ml-Inputs: MI on the map, Ml Inputs beside it
const goalName = id => id.replace(/^GOAL[-_.]?/i, '').split(/[-_.]+/).filter(Boolean)

// { project, nodes, older, unplaced }: a flat list, each node with the id of the one above it. older = open plans left out for their
// age, unplaced = those left out because they name no parent and the project has no branches to guess from. A project with no goal, no
// branch and no plan that names a parent has no map
export function projectMaps({ found, cache }, branches = new Map(), now = Date.now()) {
  const homes = new Map(found.map(p => [keyOf(path.join(p.dir, '.task')), { p, plans: [] }]))
  for (const [file, info] of Object.entries(cache.files)) if (info.tree) homes.get(keyOf(path.dirname(file)))?.plans.push({ ...info.tree, at: info.m, code: info.code })
  const out = []
  for (const { p, plans } of homes.values()) {
    // a branch that has a plan of its own is that plan, no guess beside it
    const own = new Set(plans.filter(x => isBranch(x) && x.parent !== undefined).map(x => x.id))
    const guesses = branches.get(p.name) ?? []
    const list = guesses.filter(b => !own.has(b.id))
    const facts = new Map(plans.map(x => [x.file, x]))
    const guessed = new Set()
    let older = 0
    const placed = plans.map(x => {
      if (guesses.length === 0 || x.parent !== undefined || x.aim !== undefined) return x
      // a Parent line of an older form, a path or a sentence, is none
      const bad = x.bad.filter(b => b !== 'Parent')
      if (x.open + x.done + x.found === 0) return { ...x, bad }
      if (now - x.at > DAYS * 86_400_000) { if (x.open + x.found > 0) older++; return { ...x, bad } }
      guessed.add(x.file)
      return { ...x, parent: branchOf(guesses, x.file), bad }
    })
    const goals = [...(p.goals ?? []), ...list.map(b => ({ id: b.id, text: '' })), { id: NONE, text: '' }]
    const view = treeView({ goals, plans: placed, cut: false, bad: 0 })
    if (view.goals.every(g => g.rows.length === 0) && view.stray.length === 0 && goals.length === 1 && guesses.length === 0) continue
    const letter = /[a-z]/.exec(p.name.toLowerCase())?.[0] ?? 'p'
    const place = file => { const at = path.join(p.dir, '.task', file); return { file, row: 'plan:' + keyOf(at), code: fileUrl(at) } }
    const main = plans.filter(x => x.aim !== undefined).sort((a, b) => (a.file < b.file ? -1 : 1))[0]
    const nodes = [{ id: 'root', kind: 'root', label: main?.id ?? letter + '0', name: p.name, ...(main ? { text: main.aim, ...place(main.file) } : {}) }]
    // as = { kind, label } of a branch plan
    const add = (r, parent, as) => {
      const x = facts.get(r.file)
      const guess = guessed.has(r.file)
      nodes.push({ id: 'plan:' + r.file, kind: 'plan', parent, ...place(r.file), name: guess ? stem(r.file) : as ? stem(r.file).slice(as.label.length + 1) : r.name, tone: tone(r.state), state: r.state, done: r.done, total: r.total, at: x.at, ...as,
        ...(guess ? { guess } : {}), ...(r.ask ? { ask: r.ask } : {}), ...(r.next ? { next: r.next } : {}), ...(r.why ? { why: r.why } : {}) })
    }
    // what hangs under the main plan: a branch plan is a branch, one inside another a part of it, the rest is of no branch
    const loose = []
    let inBranch = false
    const over = []
    for (const r of view.goals.find(g => g.id === main?.id)?.rows ?? []) {
      over.length = r.depth
      const x = facts.get(r.file), up = over[r.depth - 1]
      if (r.depth === 0) inBranch = isBranch(x)
      if (!inBranch) loose.push(r)
      else if (r.depth === 0) add(r, 'root', { kind: 'branch', label: x.id })
      else add(r, 'plan:' + up.file, isBranch(x) && isBranch(up) && up.id.length === 2 ? { kind: 'sub', label: x.id } : undefined)
      over.push(x)
    }
    for (const goal of view.goals) {
      if (goal.id === main?.id) continue
      const g = goal.id === NONE ? { ...goal, rows: [...loose, ...goal.rows] } : goal
      const b = list.find(b => b.id === g.id)
      if (g.id === NONE && g.rows.length === 0) continue
      const words = goalName(g.id)
      nodes.push({ id: 'branch:' + g.id, kind: g.id.length === 3 && b ? 'sub' : 'branch', parent: g.id.length === 3 && b ? 'branch:' + g.id.slice(0, 2) : 'root',
        label: b || g.id === NONE ? g.id : words.map(w => w[0].toUpperCase()).join('').slice(0, 2) || '?', name: b ? b.name : g.id === NONE ? 'no branch' : words.join(' ') || g.id, ...(g.text ? { text: g.text } : {}) })
      // plans that share a code are parts of one work: the one with the most steps stands above the others
      const top = new Map()
      for (const r of g.rows) { const c = facts.get(r.file).code; if (guessed.has(r.file) && c && !(top.get(c)?.total >= r.total)) top.set(c, r) }
      const above = []
      for (const r of g.rows) {
        above.length = r.depth
        const most = guessed.has(r.file) ? top.get(facts.get(r.file).code) : undefined
        add(r, r.depth > 0 ? above[r.depth - 1] : most && most !== r ? 'plan:' + most.file : 'branch:' + g.id)
        above.push('plan:' + r.file)
      }
    }
    if (view.stray.length > 0) {
      nodes.push({ id: 'branch:stray', kind: 'branch', parent: 'root', label: '!', name: 'no place', text: 'Their Parent line is missing or leads to no goal.' })
      for (const r of view.stray) add(r, 'branch:stray')
    }
    const drawn = new Set(nodes.map(n => n.file))
    const unplaced = guesses.length > 0 ? 0 : plans.filter(x => x.open + x.found > 0 && !drawn.has(x.file)).length
    out.push({ project: p.name, nodes, older, unplaced })
  }
  return out.sort((a, b) => (a.project < b.project ? -1 : 1))
}
