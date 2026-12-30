#!/usr/bin/env node
// The open plans of one .task folder, for the Open plans window: one JSON line of names, counts and one line of text each
// (PlansView in types/index.d.ts, with no mine and no error). It runs once a press, reads only and follows no link.
//   node scripts/open-plans.mjs --dir <project>/.task [--mine <name>.md]
// Why a program and not $.fs: in a .task folder of 1,857 entries, on a machine at 100 % CPU, $.fs.list alone took 7 to 26 s and the
// plugin's host parsed 2.3 MB in 1.6 to 1.9 s. This program lists, reads (21 MB) and parses that whole folder in 1.7 to 5.0 s, median
// 2.2 s of 10 runs from the plugin. It loads the plugin's own parser, so it needs a Node.js that runs TypeScript: 22.18 or newer.
// Exit 0 with the line, 1 when the folder is none, 2 on a bad argument.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { isPlanFile, planLinks, planRow, saneDay, topPlans, waits, whyBlocked } from '../src/plans.ts'
import { anyPlan, blockers, mayBe } from '../src/tree.ts'
import { planStat } from './guard.mjs'

// about twice the largest folder measured (1,126 plan files, 21 MB): names looked at {1..10,000}, files read {1..2,000}, bytes read
// {1..48 MB}, wall time 10 s, under the 15 s the plugin gives the process. One file is 2 MB at most (planStat)
const MAX_NAMES = 10_000
const MAX_FILES = 2_000
const MAX_BYTES = 48_000_000
const MAX_MS = 10_000
const MAX_PATH_CHARS = 1_024

function fail(msg) {
  console.error(`open-plans: ${msg}`)
  process.exit(2)
}

function parseArgs(argv) {
  const out = { mine: null }
  for (let i = 0; i < argv.length; i += 2) {
    const [name, v] = [argv[i], argv[i + 1]]
    if (name !== '--dir' && name !== '--mine') fail(`unknown argument: ${String(name).slice(0, 80)}`)
    if (typeof v !== 'string' || v === '' || v.length > MAX_PATH_CHARS) fail(`${name} needs a value`)
    if (name === '--mine' && !isPlanFile(v)) fail('--mine is the name of a plan file')
    out[name.slice(2)] = v
  }
  if (out.dir === undefined) fail('--dir is required')
  return out
}

// the day of this machine's own clock and zone, YYYY-MM-DD: a note's "come back on" day is the person's day, not UTC's
const localDay = (ms) => {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// hands each plan file's text to each(name, text, at), newest first, so a cap drops the plans nobody touched for longest. Throws when
// dir is no real .task folder. only = the names to look at
export function walkPlans({ dir, only = () => true, maxNames = MAX_NAMES, maxFiles = MAX_FILES, maxBytes = MAX_BYTES, maxMs = MAX_MS, readFile = (p) => fs.readFileSync(p, 'utf8') }, each) {
  const at = Date.now()
  const late = () => Date.now() - at > maxMs
  if (path.basename(dir) !== '.task' || !fs.lstatSync(dir).isDirectory()) throw new Error('not a .task folder')
  const names = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile() && isPlanFile(e.name) && only(e.name)).map((e) => e.name)
  let cut = names.length > maxNames
  let bad = 0
  const files = []
  for (const name of names.slice(0, maxNames)) {
    if (late()) {
      cut = true
      break
    }
    const st = planStat(path.join(dir, name))
    if (st === null) bad++
    else files.push({ name, size: st.size, at: Math.max(0, st.mtimeMs) })
  }
  files.sort((a, b) => b.at - a.at)
  let read = 0
  let bytes = 0
  for (const f of files) {
    if (read >= maxFiles || bytes + f.size > maxBytes || late()) {
      cut = true
      break
    }
    let text
    try {
      text = readFile(path.join(dir, f.name))
    } catch {
      bad++
      continue
    }
    read++
    bytes += f.size
    each(f.name, text, f.at)
  }
  return { at, files: names.length, read, bad, cut }
}

// A plan that waits for another says so in place of its next step, as Auto reads it. Only a folder with such a line pays for the look.
// cut = the plan it waits for could be among those left out
function holdBlocked(rows, texts, cut) {
  const linked = rows.filter((r) => r.next !== undefined).map((row) => ({ row, links: planLinks(texts.get(row.file)) })).filter((x) => x.links.waits.length > 0 || x.links.bad.includes('Blocked-by'))
  const ids = linked.flatMap((x) => x.links.waits)
  const read = ids.length === 0 ? [] : [...texts].filter(([name]) => mayBe(name, ids)).map(([name, text]) => anyPlan(name, text)).filter((p) => p !== null)
  for (const { row, links } of linked) {
    const hold = whyBlocked(links, cut ? null : blockers(links.waits, read))
    if (hold === null) continue
    delete row.next
    row.hold = hold
  }
}

export function readPlans({ mine = null, today = null, ...from }) {
  const day = today ?? localDay(Date.now())
  if (!saneDay(day)) throw new Error('today is no day')
  let plans = 0
  const rows = []
  const texts = new Map()
  const { at, files, read, bad, cut } = walkPlans(from, (name, text, changed) => {
    texts.set(name, text)
    const plan = planRow(name, text, changed, day)
    if (plan === null) return
    plans++
    if (plan.row !== null) rows.push(plan.row)
  })
  holdBlocked(rows, texts, cut)
  return { at, rows: topPlans(rows, mine, at), open: rows.length, waiting: rows.filter(waits).length, plans, files, read, bad, cut }
}

// run as a program only: the tests and plan-tree.mjs import from here
if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = parseArgs(process.argv.slice(2))
  try {
    console.log(JSON.stringify(readPlans(args)))
  } catch (e) {
    console.error(`open-plans: ${e instanceof Error ? e.message : 'failed'}`)
    process.exit(1)
  }
}
