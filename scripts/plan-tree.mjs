#!/usr/bin/env node
// The plan tree of one .task folder: the main plan s0 and the goals of goals.md, the plans whose Parent line hangs them under one, and what each waits for.
//   node scripts/plan-tree.mjs --dir <project>/.task [--write | --check]
// Prints the page. With --write it also puts it in <dir>/plan-tree.md, and replaces only a page it wrote itself. It reads the folder
// as open-plans.mjs does, with the same caps, and needs the same Node.js: 22.18 or newer.
// --check prints what is wrong instead of the page and writes nothing: IDs and links, waits for closed work, findings with no owner,
// and a written page older than the plans. A fault of an old plan with no Parent line is only noted.
// Exit 0 with the page or a clean check, 1 when the folder is none or the page was not written, 2 on a bad argument, 3 when a plan of
// the tree or the written page is wrong.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { isPlanFile, planLinks } from '../src/plans.ts'
import { ARCHIVE_NAME } from '../src/text.ts'
import { anyPlan, GOALS_FILE, readGoals, TREE_FILE, TREE_MARK, treePage } from '../src/tree.ts'
import { checkTree, planFacts } from '../src/tree-check.ts'
import { planStat } from './guard.mjs'
import { walkPlans } from './open-plans.mjs'

const MAX_PATH_CHARS = 1_024
// lines printed of each list {1..50}
const MAX_SAID = 50
// files with a name no reader takes, looked at by --check {0..50}
const MAX_LOST = 50

function fail(msg) {
  console.error(`plan-tree: ${msg}`)
  process.exit(2)
}

function parseArgs(argv) {
  const out = { write: false, check: false }
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--write') out.write = true
    else if (argv[i] === '--check') out.check = true
    else if (argv[i] === '--dir') {
      const v = argv[++i]
      if (typeof v !== 'string' || v === '' || v.length > MAX_PATH_CHARS) fail('--dir needs a value')
      out.dir = v
    } else fail(`unknown argument: ${String(argv[i]).slice(0, 80)}`)
  }
  if (out.dir === undefined) fail('--dir is required')
  if (out.write && out.check) fail('--check writes nothing: leave --write out')
  return out
}

// the files --check names because every reader passes them by: .md, with a box or a Parent line, and a name isPlanFile refuses
function lostPlans(dir) {
  const names = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile() && /\.md$/i.test(e.name) && !isPlanFile(e.name) && !ARCHIVE_NAME.test(e.name)).map((e) => e.name).sort()
  const lost = names.slice(0, MAX_LOST).flatMap((name) => {
    if (planStat(path.join(dir, name)) === null) return []
    const text = fs.readFileSync(path.join(dir, name), 'utf8')
    const parent = planLinks(text).parent !== undefined
    return parent || planFacts(text).boxes ? [{ name, parent }] : []
  })
  return { lost, more: names.length > MAX_LOST }
}

// every plan file, those outside the tree too; check = with the facts checkTree needs
// throws when dir is no real .task folder
export function readTree({ dir, check = false, ...caps }) {
  const plans = []
  const { cut, bad } = walkPlans({ dir, ...caps }, (name, text) => {
    const p = anyPlan(name, text)
    if (p !== null) plans.push(check ? { ...p, facts: planFacts(text) } : p)
  })
  const goals = path.join(dir, GOALS_FILE)
  const tree = { goals: planStat(goals) === null ? [] : readGoals(fs.readFileSync(goals, 'utf8')), plans, cut, bad }
  if (!check) return tree
  const { lost, more } = lostPlans(dir)
  return { ...tree, cut: cut || more, lost }
}

// what is wrong with the written page, or null: none is written, or it is what the plans give now. Git may have changed its line ends
function pageFault(dir, page) {
  const at = path.join(dir, TREE_FILE)
  if (fs.lstatSync(at, { throwIfNoEntry: false }) === undefined) return null
  const was = planStat(at) === null ? '' : fs.readFileSync(at, 'utf8').replace(/\r\n/g, '\n')
  if (!was.startsWith(TREE_MARK)) return `${TREE_FILE}: not a page this program wrote`
  return was === page ? null : `${TREE_FILE}: older than the plans, write it again with --write`
}

function sayCheck(dir, tree) {
  const { must, notes } = checkTree(tree)
  const fault = pageFault(dir, treePage(tree))
  if (fault !== null) must.push(fault)
  const list = (head, all) => all.length === 0 ? [] : [`${head}: ${all.length}`, ...all.slice(0, MAX_SAID).map((l) => `- ${l}`), ...(all.length > MAX_SAID ? [`- and ${all.length - MAX_SAID} more`] : [])]
  console.log([...(must.length === 0 ? ['The tree is whole.'] : list('To mend', must)), ...list('Noted', notes)].join('\n'))
  if (must.length > 0) process.exitCode = 3
}

// through a file of its own and a rename, so a reader never meets half a page
function writePage(dir, page) {
  const to = path.join(dir, TREE_FILE)
  const was = fs.lstatSync(to, { throwIfNoEntry: false })
  if (was !== undefined && (planStat(to) === null || !fs.readFileSync(to, 'utf8').startsWith(TREE_MARK))) throw new Error(`${TREE_FILE} is not a page this program wrote`)
  const tmp = path.join(dir, `.plan-tree-${process.pid}.tmp`)
  try {
    fs.writeFileSync(tmp, page, { flag: 'wx' })
    fs.renameSync(tmp, to)
  } catch (e) {
    fs.rmSync(tmp, { force: true })
    throw e
  }
}

// run as a program only: the tests import readTree()
if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = parseArgs(process.argv.slice(2))
  try {
    const tree = readTree(args)
    if (args.check) sayCheck(args.dir, tree)
    else {
      const page = treePage(tree)
      process.stdout.write(page)
      // a page with plans missing would hide them under a whole one's name
      if (args.write && tree.cut) throw new Error('not every plan file was read, nothing written')
      if (args.write) writePage(args.dir, page)
    }
  } catch (e) {
    console.error(`plan-tree: ${e instanceof Error ? e.message : 'failed'}`)
    process.exitCode = 1
  }
}
