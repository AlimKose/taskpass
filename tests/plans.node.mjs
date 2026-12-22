// The reader of the open plans: which files count, their order, the caps and what it refuses. scripts/open-plans.mjs on real
// folders; run with node --test tests/plans.node.mjs.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readPlans } from '../scripts/open-plans.mjs'
import { MAX_PLAN_ROWS, MAX_WAITING_ROWS, plansLabel, sanePlans } from '../src/plans.ts'

const SCRIPT = fileURLToPath(new URL('../scripts/open-plans.mjs', import.meta.url))
const T0 = Date.parse('2026-12-01T00:00:00Z') / 1000
let base
let n = 0
before(() => (base = mkdtempSync(join(tmpdir(), 'open-plans-'))))
after(() => rmSync(base, { recursive: true, force: true }))

const block = (ask, day = '10') => `\n## HANDOFF 2026-12-${day}T10:00Z · x\nWhere: a\nNext: b\nPitfall: -\nOpen question: ${ask}\n`
const open = (ask = '-') => `# p\n\n- [x] 1. a\n- [ ] 2. do it\n- [ ] 3. c\n${block(ask)}`
// a .task folder with these files, each a minute newer than the one before it
function folder(files) {
  const dir = join(base, `p${n++}`, '.task')
  mkdirSync(dir, { recursive: true })
  Object.entries(files).forEach(([name, text], i) => {
    writeFileSync(join(dir, name), text)
    utimesSync(join(dir, name), T0 + i * 60, T0 + i * 60)
  })
  return dir
}
const names = r => r.rows.map(x => x.file)
const link = (to, from, dir = false) => {
  try {
    symlinkSync(to, from, dir ? 'junction' : 'file')
    return true
  } catch (e) {
    if (e.code !== 'EPERM') throw e
    return false
  }
}

test('order: a plan that waits for the person, then this chat\'s, then the newest', () => {
  const dir = folder({ 'mine.md': open(), 'asks-old.md': open('which one?'), 'old.md': open(), 'asks-new.md': open('ship it?'), 'new.md': open() })
  const r = readPlans({ dir, mine: 'mine.md' })
  assert.deepEqual(names(r), ['asks-new.md', 'asks-old.md', 'mine.md', 'new.md', 'old.md'])
  assert.deepEqual(r.rows[0], { file: 'asks-new.md', done: 1, total: 3, at: (T0 + 180) * 1000, ask: 'ship it?', next: '2. do it' })
  assert.equal(r.rows[2].ask, undefined)
  assert.deepEqual([r.open, r.waiting, r.plans, r.files, r.read, r.bad, r.cut], [5, 2, 5, 5, 5, 0, false])
})

test('only the newest block asks: a question a later block closed waits for no one', () => {
  const dir = folder({ 'a.md': `${open('old one?')}${block('-', '11')}` })
  assert.equal(readPlans({ dir }).rows[0].ask, undefined)
})

test('open is a step or a finding with no [x]; a closed plan counts as a plan, a report and an archive as none', () => {
  const dir = folder({
    'closed.md': '# c\n- [x] a\n',
    'finding.md': '# f\n- [x] a\n\n## Findings\n- [ ] a crack\n',
    'held.md': '# h\n- [ ] a (on hold: a key)\n',
    'report.md': '# r\n- a line\n- one more\n',
    'handoff-archive.md': open(),
  })
  const r = readPlans({ dir })
  assert.deepEqual(names(r), ['held.md', 'finding.md'])
  assert.equal(r.rows[0].hold, 'a key')
  assert.equal(r.rows[0].next, undefined)
  assert.equal(r.rows[1].next, 'a crack')
  assert.deepEqual([r.open, r.plans, r.files], [2, 3, 4])
})

test('no open plan: no row, and the closed ones are still counted', () => {
  const r = readPlans({ dir: folder({ 'closed.md': '# c\n- [x] a\n' }) })
  assert.deepEqual([r.rows, r.open, r.plans, r.cut], [[], 0, 1, false])
  assert.equal(readPlans({ dir: folder({}) }).plans, 0)
})

test('the caps on files, bytes, names and time keep the newest and say so', () => {
  const dir = folder({ 'a.md': open(), 'b.md': open(), 'c.md': open() })
  const size = open().length
  for (const cap of [{ maxFiles: 2 }, { maxBytes: size * 2 + 10 }]) {
    const r = readPlans({ dir, ...cap })
    assert.deepEqual([names(r), r.read, r.files, r.cut], [['c.md', 'b.md'], 2, 3, true], JSON.stringify(cap))
  }
  const few = readPlans({ dir, maxNames: 2 })
  assert.deepEqual([few.read, few.files, few.cut], [2, 3, true])
  assert.deepEqual([readPlans({ dir, maxMs: -1 }).read, readPlans({ dir, maxMs: -1 }).cut], [0, true])
  assert.equal(readPlans({ dir, maxFiles: 3 }).cut, false)
})

test('one unreadable file and one too big are counted and the others still show', () => {
  const dir = folder({ 'a.md': open(), 'big.md': open() + 'x'.repeat(2_000_001), 'gone.md': open() })
  const readFile = p => {
    if (p.endsWith('gone.md')) throw new Error('EACCES')
    return readFileSync(p, 'utf8')
  }
  const r = readPlans({ dir, readFile })
  assert.deepEqual([names(r), r.bad, r.cut], [['a.md'], 2, false])
})

test('more open plans than rows: the questions leave room for this chat\'s plan and the newest', () => {
  const files = { 'mine.md': open() }
  for (let i = 0; i < 30; i++) files[`plain-${i}.md`] = open()
  for (let i = 0; i < 30; i++) files[`ask-${i}.md`] = open('which?')
  const r = readPlans({ dir: folder(files), mine: 'mine.md' })
  assert.equal(r.rows.length, MAX_PLAN_ROWS)
  assert.equal(r.rows.filter(x => x.ask !== undefined).length, MAX_WAITING_ROWS)
  assert.equal(r.rows[0].file, 'ask-29.md')
  assert.equal(r.rows[MAX_WAITING_ROWS].file, 'mine.md')
  assert.equal(r.rows[MAX_WAITING_ROWS + 1].file, 'plain-29.md')
  assert.deepEqual([r.open, r.waiting], [61, 30])
})

test('a name out of the safe alphabet is left out', () => {
  const r = readPlans({ dir: folder({ 'a b.md': open(), 'çay.md': open(), 'x;y.md': open(), 'ok.md': open(), [`${'n'.repeat(78)}.md`]: open() }) })
  assert.deepEqual([names(r), r.files], [['ok.md'], 1])
})

test('a link in .task is not followed', t => {
  const out = join(base, 'outside.md')
  writeFileSync(out, open('secret?'))
  const dir = folder({ 'ok.md': open() })
  if (!link(out, join(dir, 'l.md'))) return t.skip('no right to make a file link')
  assert.deepEqual(names(readPlans({ dir })), ['ok.md'])
})

test('a .task folder that is a link, is missing or is another folder is refused', () => {
  const dir = folder({ 'ok.md': open() })
  mkdirSync(join(base, 'linked'))
  link(dir, join(base, 'linked', '.task'), true)
  for (const d of [join(base, 'linked', '.task'), join(base, 'none', '.task'), base]) {
    const r = spawnSync(process.execPath, [SCRIPT, '--dir', d], { encoding: 'utf8', timeout: 20_000 })
    assert.equal(r.status, 1, d)
    assert.equal(r.stdout, '')
  }
})

test('the program prints one line the plugin accepts; text from a file is one bounded line', () => {
  const dir = folder({ 'a.md': `# a\n- [ ] ${'long '.repeat(100)}\n${block('`b`\u0007 \u001b[31mred?')}`, 'b.md': open() })
  const r = spawnSync(process.execPath, [SCRIPT, '--dir', dir, '--mine', 'b.md'], { encoding: 'utf8', timeout: 20_000 })
  assert.equal(r.status, 0, r.stderr)
  const v = sanePlans(JSON.parse(r.stdout))
  assert.deepEqual(v.rows.map(x => x.file), ['a.md', 'b.md'])
  assert.equal(v.rows[0].ask, 'b [31mred?')
  assert.ok(v.rows[0].next.length <= 120 && v.rows[0].next.endsWith('…'))
  for (const args of [[], ['--dir'], ['--dir', dir, '--mine', '../x.md'], ['--dir', dir, '--all', 'x']]) assert.equal(spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', timeout: 20_000 }).status, 2, args.join(' '))
})

test('sanePlans takes nothing out of its bounds', () => {
  const row = { file: 'a.md', done: 1, total: 2, at: 5, next: 'x' }
  const ok = { at: 9, rows: [row], open: 1, waiting: 0, plans: 1, files: 1, read: 1, bad: 0, cut: false }
  assert.deepEqual(sanePlans({ ...ok, more: 1 }), ok)
  const rows = [{ ...row, file: '../a.md' }, { ...row, file: 'a b.md' }, { ...row, done: 3 }, { ...row, at: Infinity }, { ...row, next: 'a\nb' }, { ...row, ask: 'x'.repeat(121) }, { ...row, hold: 7 }, null]
  for (const bad of rows) assert.equal(sanePlans({ ...ok, rows: [bad] }), null, JSON.stringify(bad))
  for (const more of [{ rows: Array(41).fill(row), open: 41, plans: 41 }, { open: -1 }, { open: 2 }, { cut: 1 }, { read: 100_001 }, { at: -1 }, { rows: 'x' }]) assert.equal(sanePlans({ ...ok, ...more }), null, JSON.stringify(more).slice(0, 80))
  for (const v of [null, 1, 'x', []]) assert.equal(sanePlans(v), null)
})

test('the label of the entry carries the count once it is known', () => {
  assert.equal(plansLabel(null), 'Open plans')
  assert.equal(plansLabel({ open: 6, error: null }), 'Open plans 6')
  assert.equal(plansLabel({ open: 0, error: 'x' }), 'Open plans')
})
