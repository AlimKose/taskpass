// The reader of the numbers plans have: every worktree of a repo counts, and it says so when it did not read all.
// scripts/top-number.mjs on real folders and real git; run with node --test tests/top-number.node.mjs.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { normPath } from '../src/names.mjs'

const SCRIPT = fileURLToPath(new URL('../scripts/top-number.mjs', import.meta.url))
let base
let n = 0
before(() => (base = realpathSync.native(mkdtempSync(join(tmpdir(), 'top-number-')))))
after(() => rmSync(base, { recursive: true, force: true }))
const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const run = (dir, ...more) => spawnSync(process.execPath, [SCRIPT, '--dir', dir, ...more], { encoding: 'utf8' })
const said = (dir) => {
  const r = run(dir)
  assert.equal(r.status, 0, r.stderr)
  return JSON.parse(r.stdout)
}
function plans(root, ...names) {
  mkdirSync(join(root, '.task'), { recursive: true })
  for (const name of names) writeFileSync(join(root, '.task', name), '# p\n')
  return join(root, '.task')
}
function shop() {
  const root = join(base, `p${n++}`, 'shop')
  mkdirSync(root, { recursive: true })
  git(root, 'init', '-q')
  git(root, 'commit', '-q', '--allow-empty', '-m', 'x')
  return root
}

test('two worktrees name one repo and one top number, whichever asks', () => {
  const root = shop()
  const two = join(root, '..', 'elsewhere')
  git(root, 'worktree', 'add', '-q', two)
  const a = plans(root, 's0.md', 's3·a.md', 'sr2·b.md', 'sr·repricer.md', 'old.md', 's50·note.txt')
  const b = plans(two, 's7·c.md', 'srw1·d.md', 'e9·f.md')
  const [x, y] = [said(a), said(b)]
  assert.deepEqual(x, y)
  assert.equal(normPath(x.repo), normPath(join(root, '.git')))
  assert.deepEqual(x.tops, { '': 7, r: 2, rw: 1 })
})

test('a worktree with no .task, and one whose folder is gone, hold no plan', () => {
  const root = shop()
  git(root, 'worktree', 'add', '-q', join(root, '..', 'bare'))
  git(root, 'worktree', 'add', '-q', join(root, '..', 'gone'))
  rmSync(join(root, '..', 'gone'), { recursive: true, force: true })
  assert.deepEqual(said(plans(root, 's4·a.md')).tops, { '': 4 })
})

test('a project below the top of its repo is looked for at the same place in the other worktree', () => {
  const root = shop()
  const two = join(root, '..', 'two')
  git(root, 'worktree', 'add', '-q', two)
  const a = plans(join(root, 'apps', 'web'), 's1·a.md')
  plans(join(two, 'apps', 'web'), 's6·b.md')
  assert.deepEqual(said(a).tops, { '': 6 })
})

test('no .task folder yet: the repo and the numbers of the other worktrees', () => {
  const root = shop()
  const two = join(root, '..', 'two')
  git(root, 'worktree', 'add', '-q', two)
  plans(two, 's6·b.md')
  assert.deepEqual(said(join(root, '.task')).tops, { '': 6 })
})

test('no git: the folder of the project stands for the repo', () => {
  const root = join(base, `p${n++}`, 'garden')
  const r = said(plans(root, 'g2·a.md'))
  assert.equal(normPath(r.repo), normPath(root))
  assert.deepEqual(r.tops, { '': 2 })
})

test('not read to the end: exit 1 and no line', () => {
  // git that fails for another reason than no repo
  const root = shop()
  const dir = plans(root, 's1·a.md')
  writeFileSync(join(root, '.git', 'config'), '[core\n')
  const r = run(dir)
  assert.equal(r.status, 1)
  assert.equal(r.stdout, '')
  // a folder that is a link
  const far = join(base, `p${n++}`)
  mkdirSync(far)
  symlinkSync(plans(join(base, `p${n++}`), 's9·a.md'), join(far, '.task'), 'junction')
  assert.equal(run(join(far, '.task')).status, 1)
})

test('--name says the plan that has the same front, in any worktree; the same file is no twin', () => {
  const root = shop()
  const two = join(root, '..', 'two')
  git(root, 'worktree', 'add', '-q', two)
  const a = plans(root, 'sr·repricer.md')
  plans(two, 's7·far.md', 's70·x.md')
  const twin = (name) => JSON.parse(run(a, '--name', name).stdout).twin
  assert.deepEqual(['s7·near.md', 's7·far.md', 's8·near.md', 'sr·other.md', 'plain.md'].map(twin), ['s7·far.md', null, null, 'sr·repricer.md', null])
  assert.equal(said(a).twin, null)
  assert.equal(run(a, '--name', '../s7·x.md').status, 2)
  assert.equal(run(a, '--name').status, 2)
})

test('main says whether the project has a main plan, in any worktree; another letter is none', () => {
  const root = shop()
  const two = join(root, '..', 'two')
  git(root, 'worktree', 'add', '-q', two)
  const a = plans(root, 's1·a.md', 'x0·b.md')
  assert.equal(said(a).main, false)
  plans(two, 's0·shop.md')
  assert.equal(said(a).main, true)
})

test('a bad argument ends with exit 2', () => {
  assert.equal(run('').status, 2)
  assert.equal(run('x'.repeat(1_025)).status, 2)
  assert.equal(run(join(base, '.task'), 'more').status, 2)
  assert.equal(run(join(base, 'docs')).status, 1)
})
