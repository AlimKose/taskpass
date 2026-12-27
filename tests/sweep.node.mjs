// Closed plans leave .task: what the list holds, what stays, and that a number of a deleted plan is not given again.
// scripts/sweep-plans.mjs on real folders and real git; run with node --test tests/sweep.node.mjs.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const at = (p) => fileURLToPath(new URL(`../scripts/${p}`, import.meta.url))
const LIST = 'closed-archive.md'
let base
let n = 0
before(() => (base = realpathSync.native(mkdtempSync(join(tmpdir(), 'sweep-')))))
after(() => rmSync(base, { recursive: true, force: true }))
const DAY = 86_400_000
const git = (cwd, days, ...args) => {
  const date = new Date(Date.now() - days * DAY).toISOString()
  return execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } })
}
// the files as committed {days} ago
function commit(root, files, days) {
  mkdirSync(join(root, '.task'), { recursive: true })
  for (const [name, text] of Object.entries(files)) writeFileSync(join(root, '.task', name), text)
  git(root, days, 'add', '-A')
  git(root, days, 'commit', '-q', '-m', 'x')
}
function shop(files, days = 40) {
  const root = join(base, `p${n++}`, 'shop')
  mkdirSync(root, { recursive: true })
  git(root, days, 'init', '-q')
  commit(root, files, days)
  return root
}
const run = (root, ...more) => spawnSync(process.execPath, [at('sweep-plans.mjs'), '--dir', join(root, '.task'), ...more], { encoding: 'utf8' })
const listed = (root, ...more) => {
  const r = run(root, ...more)
  assert.equal(r.status, 0, r.stderr)
  return [...r.stdout.matchAll(/^- (\S+\.md)/gm)].map((m) => m[1]).sort()
}
const plan = (parent, body = '- [x] 1. a\n', more = '') => `# p\n\nGoal: sell more\n${parent === null ? '' : `Parent: ${parent}\n`}${more}\n## Steps\n\n${body}`
const OPEN = '- [x] 1. a\n- [ ] 2. b\n'
const names = (root) => readdirSync(join(root, '.task')).sort()

test('the list holds what closed 30 days ago: no main plan, no open work, no held step, no open finding, nothing younger', () => {
  const root = shop({
    's0·shop.md': plan(null), 'sr·repricer.md': plan('s0'), 's1·done.md': plan('s0'), 'old.md': plan(null),
    's2·open.md': plan('s0', OPEN), 's3·held.md': plan('s0', '- [x] 1. a\n- [ ] 2. b (on hold: key)\n'),
    's4·crack.md': plan('s0', '- [x] 1. a\n\n## Findings\n\n- [ ] a crack\n'), 'note.md': '# words only\n', 'goals.md': '- GOAL-A: aim\n', 'handoff-archive.md': '- [x] old\n',
  })
  commit(root, { 's5·young.md': plan('s0') }, 29)
  const before = names(root)
  assert.deepEqual(listed(root), ['old.md', 's1·done.md', 'sr·repricer.md'])
  assert.deepEqual(names(root), before)
})

test('a closed plan stays while a plan that stays hangs under it, waits for it or names its file', () => {
  const root = shop({
    's0.md': plan(null), 's1·top.md': plan('s0'), 's2·mid.md': plan('s1'), 's3·leaf.md': plan('s2', OPEN),
    's4·waited.md': plan('s0'), 's5·waits.md': plan('s0', OPEN, 'Blocked-by: s4\n'),
    's6·named.md': plan('s0'), 's7·names.md': plan('s0', '- [ ] 1. read .task/s6·named.md\n'),
    's8·parent.md': plan('s0'), 's9·child.md': plan('s8'),
  })
  assert.deepEqual(listed(root), ['s8·parent.md', 's9·child.md'])
})

test('only a text git has is deleted: an edited, a staged and an untracked plan stay', () => {
  const root = shop({ 's1·edited.md': plan('s0'), 's2·staged.md': plan('s0'), 's3·gone.md': plan('s0') })
  writeFileSync(join(root, '.task', 's1·edited.md'), plan('s0', '- [x] 1. a\n- [x] 2. b\n'))
  writeFileSync(join(root, '.task', 's2·staged.md'), plan('s0', '- [x] 1. c\n'))
  git(root, 0, 'add', '.task/s2·staged.md')
  writeFileSync(join(root, '.task', 's4·new.md'), plan('s0'))
  assert.deepEqual(listed(root), ['s3·gone.md'])
  // a folder no git knows: nothing to list, and it is said
  const bare = join(base, `p${n++}`)
  mkdirSync(join(bare, '.task'), { recursive: true })
  writeFileSync(join(bare, '.task', 's1·a.md'), plan('s0'))
  assert.equal(run(bare).status, 1)
})

test('--delete with the count of the list deletes those files, keeps one line of each and gives no number back', () => {
  const root = shop({ 's0.md': plan(null), 's1·open.md': plan('s0', OPEN), 's8·a.md': plan('s0'), 's9·b.md': plan('s0') })
  const hash = git(root, 0, 'rev-parse', '--short=10', 'HEAD').trim()
  const wrong = run(root, '--delete', '3')
  assert.equal(wrong.status, 1)
  assert.deepEqual(names(root), ['s0.md', 's1·open.md', 's8·a.md', 's9·b.md'])
  assert.equal(run(root, '--delete', '2').status, 0)
  assert.deepEqual(names(root), [LIST, 's0.md', 's1·open.md'])
  const lines = readFileSync(join(root, '.task', LIST), 'utf8').split('\n').filter((l) => l.startsWith('- '))
  assert.equal(lines.length, 2)
  assert.match(lines[0], new RegExp(`^- \`s8·a\\.md\` \\d{4}-\\d\\d-\\d\\d ${hash} sell more$`))
  // the text comes back from the commit the line names
  assert.equal(git(root, 0, 'show', `${hash}:.task/s8·a.md`), plan('s0'))
  const top = (...more) => JSON.parse(spawnSync(process.execPath, [at('top-number.mjs'), '--dir', join(root, '.task'), ...more], { encoding: 'utf8' }).stdout)
  assert.deepEqual(top().tops, { '': 9 })
  assert.equal(top('--name', 's8·again.md').twin, 's8·a.md')
  // the list is no plan of the tree, and a second run has nothing to do
  assert.doesNotMatch(spawnSync(process.execPath, [at('plan-tree.mjs'), '--dir', join(root, '.task'), '--check'], { encoding: 'utf8' }).stdout, /closed-archive/)
  assert.deepEqual(listed(root), [])
  // the next round adds to the list
  git(root, 0, 'add', '-A')
  git(root, 0, 'commit', '-q', '-m', 'swept')
  commit(root, { 's10·c.md': plan('s0') }, 35)
  assert.equal(run(root, '--delete', '1').status, 0)
  assert.equal(readFileSync(join(root, '.task', LIST), 'utf8').split('\n').filter((l) => l.startsWith('- ')).length, 3)
})

const asks = (q, field = 'Open question') => `${plan('s0')}\n## HANDOFF 2026-01-02T10:00Z · abc1234\nWhere: done\nNext: -\nPitfall: -\n${field}: ${q}\n`
// the rows of the list that stand apart: file and reason
const apart = (root, ...more) => [...run(root, ...more).stdout.matchAll(/^ {2}(\S+\.md): (.+)$/gm)].map((m) => [m[1], m[2]])

test('a closed plan the project names, or with a question still open, stands apart with its reason and is not deleted', () => {
  const root = shop({
    's0.md': plan(null), 's1·free.md': asks('-'), 's2·told.md': plan('s0'), 's3·asks.md': asks('ship \u001b[31mit?'), 's4·soru.md': asks('kalsın mı?', 'Açık soru'),
    's5·both.md': asks('which?'), 's6·up.md': plan('s0'), 's7·down.md': plan('s6'), 'note.md': '# n\n', 'asks.md': asks('and this?').replace('- [x] 1. a\n', ''),
  })
  writeFileSync(join(root, 'main.ts'), '// why: .task/s2·told.md, .task/s5·both.md and .task/s7·down.md\n')
  git(root, 40, 'add', '-A')
  git(root, 40, 'commit', '-q', '-m', 'x')
  // s6 stays as well: s7, which stays, hangs under it
  assert.deepEqual(listed(root), ['s1·free.md'])
  const rows = [
    ['s2·told.md', 'named by a file of the project'],
    ['s3·asks.md', 'open question: ship [31mit?'],
    ['s4·soru.md', 'open question: kalsın mı?'],
    ['s5·both.md', 'named by a file of the project; open question: which?'],
    ['s7·down.md', 'named by a file of the project'],
  ]
  assert.deepEqual(apart(root), rows)
  assert.match(run(root).stdout, /^Closed, but they stay: 5$/m)
  assert.deepEqual(listed(root, '--notes'), ['note.md', 's1·free.md'])
  assert.equal(run(root, '--delete', '6').status, 1)
  assert.equal(run(root, '--delete', '1').status, 0)
  assert.deepEqual(names(root), ['asks.md', LIST, 'note.md', 's0.md', 's2·told.md', 's3·asks.md', 's4·soru.md', 's5·both.md', 's6·up.md', 's7·down.md'])
  // nothing left to delete, and the ones that stay are still said
  assert.match(run(root).stdout, /Nothing to delete/)
  assert.deepEqual(apart(root), rows)
})

test('a plan folder with a git of its own: the project around it is asked, and with none there nothing is listed', () => {
  const root = join(base, `p${n++}`, 'shop')
  const task = join(root, '.task')
  mkdirSync(task, { recursive: true })
  for (const f of ['s1·free.md', 's2·told.md']) writeFileSync(join(task, f), plan('s0'))
  git(task, 40, 'init', '-q')
  git(task, 40, 'add', '-A')
  git(task, 40, 'commit', '-q', '-m', 'x')
  const alone = run(root, '--delete', '2')
  assert.equal(alone.status, 1)
  assert.deepEqual(names(root).filter((f) => f.endsWith('.md')), ['s1·free.md', 's2·told.md'])
  git(root, 40, 'init', '-q')
  writeFileSync(join(root, '.gitignore'), '.task\n')
  writeFileSync(join(root, 'main.ts'), '// .task/s2·told.md\n')
  git(root, 40, 'add', '-A')
  git(root, 40, 'commit', '-q', '-m', 'x')
  assert.deepEqual(listed(root), ['s1·free.md'])
  assert.deepEqual(apart(root), [['s2·told.md', 'named by a file of the project']])
})

test('--notes adds old files with no box, not one that a plan or a file of the project names', () => {
  const root = shop({ 's0.md': plan(null), 's1·open.md': plan('s0', `${OPEN}see .task/used.md\n`), 'used.md': '# u\n', 'free.md': '# Report <b>\n', 'told.md': '# t\n', 'goals.md': '- GOAL-A: a\n', 's2·words.md': '# w\n', 's3·done.md': plan('s0') })
  writeFileSync(join(root, 'README.md'), 'see .task/told.md\n')
  git(root, 40, 'add', '-A')
  git(root, 40, 'commit', '-q', '-m', 'x')
  assert.deepEqual(listed(root), ['s3·done.md'])
  assert.deepEqual(listed(root, '--notes'), ['free.md', 's3·done.md'])
  assert.equal(run(root, '--delete', '1', '--notes').status, 1)
  assert.equal(run(root, '--delete', '2', '--notes').status, 0)
  assert.ok(!existsSync(join(root, '.task', 'free.md')) && existsSync(join(root, '.task', 'used.md')))
})

test('a list someone else wrote, or one that is a link’s or a folder’s, is not touched and nothing is deleted', () => {
  const root = shop({ 's1·a.md': plan('s0') })
  writeFileSync(join(root, '.task', LIST), '# my own notes\n')
  assert.equal(run(root, '--delete', '1').status, 1)
  assert.ok(existsSync(join(root, '.task', 's1·a.md')))
  rmSync(join(root, '.task', LIST))
  mkdirSync(join(root, '.task', LIST))
  assert.equal(run(root, '--delete', '1').status, 1)
  assert.ok(existsSync(join(root, '.task', 's1·a.md')))
})

test('a bad argument ends with exit 2', () => {
  const root = shop({ 's1·a.md': plan('s0') })
  for (const bad of [['--delete'], ['--delete', '0'], ['--delete', '-1'], ['--delete', '1.5'], ['--delete', '10000'], ['--all']]) assert.equal(run(root, ...bad).status, 2, bad.join(' '))
  assert.equal(spawnSync(process.execPath, [at('sweep-plans.mjs')]).status, 2)
})
