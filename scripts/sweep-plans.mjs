#!/usr/bin/env node
// Closed plans leave .task, so the folder does not grow for ever; their text stays in git. By hand, and a list first:
//   node scripts/sweep-plans.mjs --dir <project>/.task [--notes]               lists what may go
//   node scripts/sweep-plans.mjs --dir <project>/.task [--notes] --delete <n>  deletes it, n = the count the list ended on
// A plan may go 30 days after the last commit that touched it, when every box is closed and git has its text as it is now. The main plan,
// open work, and what open work hangs under, waits for or names stay. A closed plan that a file of the project names as .task/<file>, or
// whose newest block has an open question, stays too: it is listed apart with that reason and is not in the count. --notes adds files with
// no box that no open plan and no file of the project names and that ask nothing. Each deleted file leaves one line in
// closed-archive.md: name, date, a commit that has the text, goal. That list also keeps its number taken (top-number.mjs). Get one back:
// git show <commit>:.task/<file>
// It commits nothing. Run it on the main branch: the commit it names is the one checked out. Needs Node.js 22.18 or newer, as open-plans.mjs.
// Exit 0 when listed or deleted, 1 when anything was not read or the count is another one, 2 on a bad argument.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { CLOSED_FILE, closedNames, taskRefs } from '../src/names.mjs'
import { closedLine, SWEEP_DAYS, sweepable } from '../src/sweep.ts'
import { planFacts } from '../src/tree-check.ts'
import { anyPlan } from '../src/tree.ts'
// on load: no git.exe of the project's own folder is run
import { MAX_PLAN_BYTES, planStat } from './guard.mjs'
import { walkPlans } from './open-plans.mjs'

const MAX_PATH_CHARS = 1_024
// a folder too full for the Open plans window (2,000 files, 48 MB) is the one that needs this: files {1..9,999}, bytes {1..200 MB}, 60 s
const MAX_FILES = 9_999
const CAPS = { maxNames: MAX_FILES, maxFiles: MAX_FILES, maxBytes: 200_000_000, maxMs: 60_000 }
// 2.8 s and 0.4 MB for the log of the largest folder measured, 1,195 files
const GIT_MS = 30_000
const GIT_BYTES = 64_000_000
const MARK = '<!-- taskpass closed plans: written by sweep-plans.mjs, one line for each deleted file -->'

function fail(msg) {
  console.error(`sweep-plans: ${msg}`)
  process.exit(2)
}

function parseArgs(argv) {
  const out = { notes: false }
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--notes') out.notes = true
    else if (argv[i] === '--dir') {
      const v = argv[++i]
      if (typeof v !== 'string' || v === '' || v.length > MAX_PATH_CHARS) fail('--dir needs a value')
      out.dir = v
    } else if (argv[i] === '--delete') {
      const v = argv[++i] ?? ''
      if (!/^[1-9][0-9]{0,3}$/.test(v)) fail(`--delete needs the count of the list, 1 to ${MAX_FILES}`)
      out.count = Number(v)
    } else fail(`unknown argument: ${String(argv[i]).slice(0, 80)}`)
  }
  if (out.dir === undefined) fail('--dir is required')
  return out
}

const git = (cwd, ...args) =>
  execFileSync('git', ['-c', 'core.fsmonitor=false', '-c', 'log.showSignature=false', '-c', 'core.quotepath=off', ...args], { cwd, encoding: 'utf8', timeout: GIT_MS, maxBuffer: GIT_BYTES, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })

// the files whose text on disk is HEAD's, with the time of the newest commit that touched each
function committed(dir) {
  const head = git(dir, 'rev-parse', '--short=10', 'HEAD').trim()
  const changed = new Set(git(dir, 'diff', '--no-ext-diff', '--name-only', '--relative', '-z', 'HEAD', '--', '.').split('\0'))
  const tracked = new Set(git(dir, 'ls-files', '-z', '--', '.').split('\0').filter((f) => f !== '' && !changed.has(f)))
  const at = new Map()
  let ms = 0
  for (const line of git(dir, 'log', '--format=%x00%ct', '--name-only', '--no-renames', '--relative', '--', '.').split('\n')) {
    if (line.startsWith('\0')) ms = Number(line.slice(1)) * 1_000
    else if (tracked.has(line)) at.set(line, Math.max(at.get(line) ?? 0, ms))
  }
  return { head, at }
}

// the .task files the project's own files name. A project with no git cannot say so: that throws
function toldOutside(dir) {
  try {
    return new Set(taskRefs(git(path.dirname(path.resolve(dir)), 'grep', '-hoIE', '[.]task[\\/][^[:space:]]{1,90}', '--', '.', ':(exclude).task')))
  } catch (e) {
    // git grep ends with 1 when nothing matches
    if (e?.status === 1) return new Set()
    throw e
  }
}

export function findSweep({ dir, notes = false, now = Date.now() }) {
  const plans = []
  const texts = new Map()
  const { cut, bad } = walkPlans({ dir, ...CAPS }, (name, text) => {
    const p = anyPlan(name, text)
    if (p === null) return
    plans.push({ ...p, facts: planFacts(text) })
    texts.set(name, text)
  })
  // an open plan that was not read could need one of these
  if (cut || bad > 0) throw new Error('not every plan file was read')
  const { head, at } = committed(dir)
  const isOld = (file) => at.has(file) && now - at.get(file) >= SWEEP_DAYS * 86_400_000
  const found = sweepable(plans, isOld, toldOutside(dir))
  // the longest closed first
  const row = (p) => ({ file: p.file, at: at.get(p.file), text: texts.get(p.file), line: closedLine(p.file, texts.get(p.file), at.get(p.file), head) })
  const list = (all) => all.map(row).sort((a, b) => a.at - b.at || (a.file < b.file ? -1 : 1))
  return { closed: list(found.closed), notes: notes ? list(found.notes) : [], kept: found.kept.sort((a, b) => (a.file < b.file ? -1 : 1)) }
}

// the list first, through a file of its own and a rename, then the files: a stop in between leaves a file that is still there and listed,
// and the next run takes it again
export function sweep(dir, rows) {
  const to = path.join(dir, CLOSED_FILE)
  let was = `${MARK}\n\n# Closed plans\n\n`
  if (fs.lstatSync(to, { throwIfNoEntry: false }) !== undefined) {
    was = planStat(to) === null ? '' : fs.readFileSync(to, 'utf8').replace(/\r\n/g, '\n')
    if (!was.startsWith(MARK)) throw new Error(`${CLOSED_FILE} is not a list this program wrote`)
  }
  const again = new Set(rows.map((r) => r.file))
  const kept = was.split('\n').filter((l) => !closedNames(l).some((f) => again.has(f))).join('\n')
  const text = `${kept.replace(/\n*$/, kept.includes('\n- ') ? '\n' : '\n\n')}${rows.map((r) => r.line).join('\n')}\n`
  if (Buffer.byteLength(text) > MAX_PLAN_BYTES) throw new Error(`${CLOSED_FILE} would pass ${MAX_PLAN_BYTES} bytes`)
  const tmp = path.join(dir, `.closed-${process.pid}.tmp`)
  try {
    fs.writeFileSync(tmp, text, { flag: 'wx' })
    fs.renameSync(tmp, to)
  } catch (e) {
    fs.rmSync(tmp, { force: true })
    throw e
  }
  const left = []
  for (const { file, text: read } of rows) {
    const p = path.join(dir, file)
    try {
      // another chat may have opened the plan again since it was read
      if (planStat(p) === null || fs.readFileSync(p, 'utf8') !== read) left.push(file)
      else fs.unlinkSync(p)
    } catch {
      left.push(file)
    }
  }
  return left
}

// run as a program only
if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { dir, notes, count } = parseArgs(process.argv.slice(2))
  try {
    const found = findSweep({ dir, notes })
    const rows = [...found.closed, ...found.notes]
    if (count === undefined) {
      const say = (head, all) => (all.length === 0 ? [] : [`${head}: ${all.length}`, ...all.map((r) => r.line.replace(/`/g, ''))])
      const apart = found.kept.length === 0 ? [] : [`Closed, but they stay: ${found.kept.length}`, ...found.kept.map((k) => `  ${k.file}: ${k.why}`), '']
      console.log([...apart, ...say('Closed plans', found.closed), ...say('Files with no box', found.notes), rows.length === 0 ? 'Nothing to delete.' : `Delete them: add --delete ${rows.length}`].join('\n'))
    } else if (count !== rows.length) throw new Error(`the list has ${rows.length} now, not ${count}: nothing deleted, look at it again`)
    else {
      const left = sweep(dir, rows)
      console.log(`${rows.length - left.length} deleted, listed in ${CLOSED_FILE}. Not committed yet.`)
      if (left.length > 0) throw new Error(`still there, changed or locked: ${left.join(', ')}`)
    }
  } catch (e) {
    console.error(`sweep-plans: ${e instanceof Error ? e.message.split('\n')[0] : 'failed'}`)
    process.exitCode = 1
  }
}
