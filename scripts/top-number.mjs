#!/usr/bin/env node
// The numbers a project's plans have, for the next free one: git's common folder of the repo and the highest number of each branch, read
// from the file names in the .task folder of every worktree. It runs once for each new plan that asks for a number or has one. It reads names
// and the list of closed plans, opens no plan, follows no link.
//   node scripts/top-number.mjs --dir <project>/.task [--name <plan>.md]   ->   {"repo":"C:/dev/shop/.git","tops":{"":36,"r":12},"twin":null,"main":true}
// twin = another plan with the front of that name, s12·one.md for s12·two.md; main = the project has a main plan, s0·shop.md.
// The plugin keeps the last number given in its store (src/number.ts); the names say what it was not told of: a plan made in a shell, one
// that came by git, a lost store. Not seen here: a plan of a branch no worktree has out.
// Exit 0 with the line, 1 when anything was not read to its end (a number missed is a number given twice), 2 on a bad argument.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { CLOSED_FILE, closedNames, mainThere, planTwin, projectLetter, SAFE_FILE, topNumbers } from '../src/names.mjs'
// on load: no git.exe of the project's own folder is run
import { planStat } from './guard.mjs'

// worktrees {1..200}, names in one folder {0..10,000}, each of two git calls 5 s
const MAX_TREES = 200
const MAX_NAMES = 10_000
const GIT_MS = 5_000
const MAX_PATH_CHARS = 1_024
const isShare = (p) => /^[\\/]{2}/.test(p)

function git(cwd, ...args) {
  // the words of an error are read, so they come in English
  return execFileSync('git', ['-c', 'core.fsmonitor=false', ...args], { cwd, encoding: 'utf8', timeout: GIT_MS, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, LC_ALL: 'C', LANGUAGE: 'C' } })
}
// the common folder and where the project is in its worktree; null = no repo. Any other failure of git throws
function repoOf(root) {
  try {
    // --path-format: git 2.31 or newer; an older one prints the option back, and that is no path
    const [common, inside, ...rest] = git(root, 'rev-parse', '--path-format=absolute', '--git-common-dir', '--show-prefix').split(/\r?\n/)
    if (common === undefined || !path.isAbsolute(common) || inside === undefined || rest.join('') !== '') throw new Error('git said no folder')
    return { common, inside }
  } catch (e) {
    if (/not a git repository/.test(String(e?.stderr ?? ''))) return null
    throw e
  }
}
// a folder that is not there holds no plan: a worktree with no .task, a project before its first plan. A link is not followed
function namesIn(dir, own) {
  const st = fs.lstatSync(dir, { throwIfNoEntry: false })
  if (st === undefined) return []
  if (!st.isDirectory()) {
    if (own) throw new Error('not a .task folder')
    return []
  }
  const names = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name)
  if (names.length > MAX_NAMES) throw new Error('too many files')
  if (!names.includes(CLOSED_FILE)) return names
  // a deleted plan's number stays taken
  const list = path.join(dir, CLOSED_FILE)
  if (planStat(list) === null) throw new Error('the list of closed plans is too big')
  return [...names, ...closedNames(fs.readFileSync(list, 'utf8'))]
}

export function readNumbers({ dir, name = '' }) {
  if (path.basename(dir) !== '.task') throw new Error('not a .task folder')
  const root = path.dirname(path.resolve(dir))
  const names = namesIn(dir, true)
  const repo = repoOf(root)
  if (repo !== null) {
    const trees = git(root, 'worktree', 'list', '--porcelain').split(/\r?\n/).filter((l) => l.startsWith('worktree ')).map((l) => l.slice(9))
    if (trees.length > MAX_TREES) throw new Error('too many worktrees')
    for (const tree of trees) {
      // asking another machine would sign in there
      if (isShare(tree) && !isShare(root)) throw new Error('a worktree on another machine')
      names.push(...namesIn(path.join(tree, repo.inside, '.task'), false))
    }
  }
  const at = (repo?.common ?? root).split('\\').join('/')
  const letter = projectLetter(at) ?? ''
  return { repo: at, tops: topNumbers(names, letter), twin: planTwin(names, name), main: mainThere(names, letter) }
}

// run as a program only: the tests import readNumbers()
if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [flag, dir, also, name, ...rest] = process.argv.slice(2)
  const named = also === undefined || (also === '--name' && typeof name === 'string' && SAFE_FILE.test(name))
  if (flag !== '--dir' || typeof dir !== 'string' || dir === '' || dir.length > MAX_PATH_CHARS || !named || rest.length > 0) {
    console.error('top-number: --dir <folder> is required, --name <plan>.md may follow, and nothing else')
    process.exit(2)
  }
  try {
    console.log(JSON.stringify(readNumbers({ dir, name })))
  } catch (e) {
    console.error(`top-number: ${e instanceof Error ? e.message.split('\n')[0] : 'failed'}`)
    process.exit(1)
  }
}
