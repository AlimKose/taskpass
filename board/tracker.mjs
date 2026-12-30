import { ARCHIVE_NAME } from '../src/text.ts'
// A plan survives a change of chats. A session ID survives a change of title.
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { SAFE_FILE } from '../src/names.mjs'
import { dayOf } from '../src/waits.ts'
import { folderOf, keyOf, planOfTitle } from './chats.mjs'
import { whyBlocked } from '../src/plans.ts'
import { blockers, isClosed } from '../src/tree.ts'
import { itemsOf } from './steps.mjs'
import { chatUrl, fileUrl, folderUrl } from './links.mjs'

const MAX_SESSIONS = 20_000
const validId = s => typeof s === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/i.test(s)
const label = s => typeof s === 'string' ? s.slice(0, 120) : ''

// the day of the person who reads the board, by the clock of this machine
function today(now) {
  const d = new Date(now)
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-')
}
// prod = the plan waits for a yes to prod; day = the one it waits for: what the question says, else the next step, else the nearest
// one of the steps on hold. from = which of them said it
function waitsFor(plan, day) {
  const list = plan?.waits ?? []
  const live = list.find(w => w.live)
  const days = list.map(w => ({ ...w, day: dayOf(w.days, day) })).filter(w => w.day)
  const next = days.find(w => !w.held) ?? days.sort((a, b) => (a.day < b.day ? -1 : 1))[0]
  if (!live && !next) return {}
  return { ...(live ? { prod: true } : {}), ...(next ? { day: next.day } : {}), from: { ...(live ? { prod: live.from } : {}), ...(next ? { day: next.from } : {}) } }
}
// A plan that waits for another one has no step that can go on, as Auto reads it: its next step gives way to the reason. Read at each scan and
// never kept with the plan, since the other plan's file says it. trees = the plans of the same folder
function heldBy(info, trees) {
  const { plan, handoff, tree } = info
  const why = plan && tree && (plan.next || handoff?.next) ? whyBlocked(tree, blockers(tree.waits, trees())) : null
  if (why === null) return info
  const { do: free, tell, ask, hold } = plan.boxes.modes
  return { ...info, handoff: { ...handoff, next: undefined }, plan: { ...plan, next: undefined, wait: why, waits: plan.waits.filter(w => w.from !== 'the next step'),
    list: plan.list.map(b => (b.tile === 'do' || b.tile === 'tell' ? { ...b, tile: 'hold', hold: why } : b)),
    boxes: { ...plan.boxes, modes: { do: 0, tell: 0, ask, hold: hold + free + tell } } } }
}
// what the row of a plan says of its text, the same for the page and after a change of a mark. trees = as heldBy has it
export function saidBy(read, trees, now) {
  const info = heldBy(read, trees), { plan, handoff } = info, day = today(now), items = itemsOf(info, day)
  return { left: handoff?.left, next: handoff?.next, question: handoff?.question,
    // wait = why no step is free, the reason of the first one on hold
    step: plan?.next, ...(plan?.wait ? { wait: plan.wait } : {}), ...(plan?.boxes ? { boxes: plan.boxes } : {}), ...waitsFor(plan, day), ...(items.length > 0 ? { items } : {}) }
}
export function tracker(all, previous = {}, now = Date.now()) {
  const { found, windows, bonds, cache, chats, stats } = all
  const dirs = new Map(found.map(p => [keyOf(p.dir), p]))
  const folders = new Map(found.map(p => [folderOf(p.dir), p]))
  const files = new Map()
  for (const [p, info] of Object.entries(cache.files)) {
    const home = dirs.get(keyOf(path.dirname(path.dirname(p))))
    if (!home || !SAFE_FILE.test(path.basename(p)) || ARCHIVE_NAME.test(path.basename(p))) continue
    files.set(keyOf(p), { p, info, home })
  }
  const treesOf = home => () => [...files.values()].filter(f => f.home === home && f.info.tree).map(f => f.info.tree)
  // Retain only the observed name and project, never a transcript or an old "open" flag.
  const sessions = new Map()
  const recentCutoff = Date.now() - 7 * 86400000
  for (const [id, c] of Object.entries(previous)) {
    if (!validId(id) || !dirs.has(c?.dir) || !Number.isFinite(c.at)) continue
    sessions.set(id, { dir: c.dir, name: label(c.name), at: c.at, seen: true })
  }
  for (const [f, rec] of Object.entries(cache.talks)) {
    const id = path.basename(f, '.jsonl')
    const home = folders.get(path.basename(path.dirname(f)).toLowerCase())
    if (!home || !validId(id)) continue
    const old = sessions.get(id)
    sessions.set(id, { dir: keyOf(home.dir), name: label(rec.t) || old?.name || label(rec.u), at: Math.max(rec.m, old?.at || 0), seen: old?.seen })
  }
  for (const [id, bond] of bonds) {
    if (!validId(id) || sessions.has(id) || !bond.dir || !SAFE_FILE.test(bond.file)) continue
    const f = files.get(keyOf(path.join(bond.dir, bond.file)))
    if (f) sessions.set(id, { dir: keyOf(f.home.dir), name: '', at: bond.at })
  }
  let skipped = 0
  for (const c of chats) {
    const dir = keyOf(c.cwd)
    if (!dirs.has(dir) || !validId(c.sid)) { skipped++; continue }
    sessions.set(c.sid, { dir, name: c.name || sessions.get(c.sid)?.name || '', at: c.at, seen: true, open: true, busy: c.busy })
  }
  const order = (a,b) => Number(!!b.open) - Number(!!a.open) || b.at - a.at
  const sorted = [...sessions].sort((a,b) => order(a[1], b[1]))
  const rows = new Map()
  function planRow({ p, home, info: read }) {
    const id = 'plan:' + keyOf(p)
    if (!rows.has(id)) {
      const plan = read.plan
      const file = path.basename(p)
      rows.set(id, {
        id, project: home.name, dir: home.dir, editor:folderUrl(home.dir), file, url: pathToFileURL(p).href, code: fileUrl(p),
        title: plan?.title ?? file.slice(0,-3), at: read.m, chats: [],
        ...saidBy(read, treesOf(home), now), pending: !!plan, ...(!plan && read.tree && isClosed(read.tree) ? { closed: true } : {}), note: [plan?.due,plan?.note].filter(Boolean).join(' · '),
        prompt: 'Continue from .task/' + file + ' in ' + home.dir + '. First verify the project folder and read the latest handoff block in this file. Check the current files and open steps. Summarize where we left off and continue with the next unblocked step. Respect holds and ask before any action requiring approval. If the plan is complete, stop.'
      })
    }
    return rows.get(id)
  }
  for (const f of files.values()) if (f.info.plan) planRow(f)
  const observed = []
  for (const [id, c] of sorted.slice(0, MAX_SESSIONS)) {
    if (c.seen) observed.push([id, { dir: c.dir, name: c.name, at: c.at }])
    const home = dirs.get(c.dir)
    const bond = bonds.get(id)
    const atHome = name => keyOf(path.join(home.dir, '.task', name))
    const titled = planOfTitle(c.name, home.names)
    const key = bond ? SAFE_FILE.test(bond.file) && keyOf(path.join(bond.dir ?? path.join(home.dir, '.task'), bond.file)) : titled && atHome(titled)
    const f = files.get(key)
    if (!f && !c.seen && !bond && !c.name) continue
    const row = f ? planRow(f) : { id: 'chat:' + id, title: c.name || 'Unnamed chat', project: home.name, dir: home.dir, editor:folderUrl(home.dir), at: c.at, chats: [] }
    const win = windows.get(c.dir)
    const conflict = bond && titled && atHome(titled) !== key
    row.chats.push({ id, name: c.name || 'Unnamed chat', at: c.at, open: !!c.open, busy: !!c.busy,
      match: !f ? (bond ? 'Plan unavailable' : 'No plan linked') : bond ? 'Taskpass' : 'Title only',
      warning: conflict ? 'The title suggests ' + titled + '. Check the Taskpass link before continuing.' :
        f && f.home !== home ? 'Chat opened in ' + home.name + '. Verify the project before continuing.' : '',
      chat: chatUrl(id, win), folder: win ? null : folderUrl(home.dir) })
    row.at = Math.max(row.at, c.at)
    row.open ||= !!c.open
    row.recent ||= !!c.seen && c.at >= recentCutoff
    rows.set(row.id, row)
  }
  const warnings = []
  if (skipped) warnings.push(skipped + ' current session records outside indexed projects or missing IDs.')
  if (stats.failed.length) warnings.push(stats.failed.length + ' files could not be read.')
  if (!bonds.size) warnings.push('No Taskpass bindings found. Check the configured store.')
  if (sessions.size > MAX_SESSIONS || stats.talks >= MAX_SESSIONS || chats.length >= 500 || found.some(p => p.names.length > 5000)) warnings.push('Scan limit reached. Some records may be missing.')
  return { rows: [...rows.values()].sort(order), observed: Object.fromEntries(observed), warnings }
}
