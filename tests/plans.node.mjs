// The reader of the open plans: which files count, their order, the caps and what it refuses. scripts/open-plans.mjs on real
// folders; run with node --test tests/plans.node.mjs.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readPlans } from '../scripts/open-plans.mjs'
import { OLD_NO_ASK } from '../src/legacy.mjs'
import { MAX_PLAN_ROWS, MAX_WAITING_ROWS, plansLabel, sanePlans } from '../src/plans.ts'
import * as P from '../src/plans.ts'

const SCRIPT = fileURLToPath(new URL('../scripts/open-plans.mjs', import.meta.url))
// a day ago: a plan nobody changed for 7 days is put aside, and these are plans in work
const T0 = Math.floor(Date.now() / 1000) - 86_400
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

test('a field that says there is none, with a note behind it, asks nothing; a question in the note, or options, still do', () => {
  const none = ['- (Ali said yes 2026-12-01)', '-  (two spaces, a (nested) note).', 'none', 'None.', 'none (the release waits)', 'none; the next job is the test', ...OLD_NO_ASK]
  const asks = ['- (done, but ship it?)', '- (a) or (b)', '- which one', 'none of the two fits, pick one', 'none; or ship it?', 'nonexistent file', '(a) (b) with you']
  const dir = folder(Object.fromEntries([...none.map((q, i) => [`none-${i}.md`, open(q)]), ...asks.map((q, i) => [`asks-${i}.md`, open(q)])]))
  const r = readPlans({ dir })
  assert.deepEqual(r.rows.filter(x => x.ask !== undefined).map(x => x.ask).sort(), [...asks].sort())
  assert.equal(r.waiting, asks.length)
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

test('a plan that waits for another plan says so in place of its next step', () => {
  const waits = (line, more = '') => `# p\n\n${line}\n\n## Steps\n- [ ] 1. do it\n${more}`
  const files = {
    's4·first.md': '# a\n- [ ] 1. x\n', 's5·done.md': '# b\n- [x] 1. x\n\n## Findings\n- [ ] F1. left\n', 'old.md': 'ID: T4\n- [ ] 1. x\n',
    'w1.md': waits('Blocked-by: s4, s5'), 'w2.md': waits('Blocked-by: s5'), 'w3.md': waits('Blocked-by: T4, s9'), 'w4.md': waits('Blocked-by: the first plan'),
    'w5.md': waits('Blocked-by: s4', block('which one?')), 'w6.md': '# p\n\nBlocked-by: s4\n\n- [ ] 1. a (on hold: a key)\n',
  }
  const said = (caps = {}) => Object.fromEntries(readPlans({ dir: folder(files), ...caps }).rows.filter(r => r.file.startsWith('w')).map(r => [r.file.slice(0, 2), [r.next, r.hold, r.ask]]))
  const next = ['1. do it', undefined, undefined]
  assert.deepEqual(said(), {
    w1: [undefined, 'Blocked-by s4', undefined], w2: next, w3: [undefined, 'Blocked-by T4, s9 (not found)', undefined], w4: [undefined, 'its Blocked-by line cannot be read', undefined],
    w5: [undefined, 'Blocked-by s4', 'which one?'], w6: [undefined, 'a key', undefined],
  })
  // a plan left out by a cap could be the one it waits for: nobody knows, so it waits
  assert.deepEqual(said({ maxFiles: 5 }).w2, [undefined, 'Blocked-by s5, which could not be checked', undefined])
  assert.notEqual(sanePlans(readPlans({ dir: folder(files) })), null)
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

test('a Note line in the head of a plan is read: its text, its date, and whether the date has come', () => {
  const head = note => `# p\n\n${note}\n\n## Steps\n- [x] 1. a\n- [ ] 2. do it\n${block('-')}`
  const dir = folder({
    'none.md': open(),
    'low.md': '# p\n\n## Steps\n- [ ] 1. a\n\n## Notes\nNote: under a heading\n',
    'two.md': head('Note: first\nNote: second'),
    'long.md': head(`Note: ${'word '.repeat(60)}`),
    'bad.md': head('Note: 2026-13-45 · never'),
    'old.md': head('Note: 2019-12-31 · before the bounds'),
    'bare.md': head('Note: 2026-12-27'),
    'plain.md': head('Note: after the `audit`\u0007'),
    'today.md': head('Note: 2026-12-23 call the bank'),
    'due.md': head('Note: 2026-12-20: send the papers'),
    'later.md': head('Note: 2026-12-27 · wait for the supplier'),
  })
  const r = readPlans({ dir, today: '2026-12-23' })
  const by = Object.fromEntries(r.rows.map(x => [x.file, [x.note, x.due, x.came]]))
  assert.deepEqual(by['later.md'], ['wait for the supplier', '2026-12-27', undefined])
  assert.deepEqual(by['due.md'], ['send the papers', '2026-12-20', true])
  assert.deepEqual(by['today.md'], ['call the bank', '2026-12-23', true])
  assert.deepEqual(by['plain.md'], ['after the audit', undefined, undefined])
  assert.deepEqual(by['bare.md'], [undefined, '2026-12-27', undefined])
  assert.deepEqual(by['bad.md'], ['2026-13-45 · never', undefined, undefined])
  assert.deepEqual(by['old.md'], ['2019-12-31 · before the bounds', undefined, undefined])
  assert.ok(by['long.md'][0].length <= 120 && by['long.md'][0].endsWith('…'))
  assert.deepEqual(by['two.md'], ['first', undefined, undefined])
  assert.deepEqual(by['low.md'], [undefined, undefined, undefined])
  assert.deepEqual(by['none.md'], [undefined, undefined, undefined])
  // a plan whose date has come stands with the ones that wait for the person, the newest first; a later day puts its plan aside
  assert.deepEqual(names(r).slice(0, 2), ['due.md', 'today.md'])
  assert.ok(names(r).indexOf('later.md') > names(r).indexOf('none.md'))
  assert.equal(r.waiting, 2)
  const v = sanePlans(JSON.parse(JSON.stringify(r)))
  assert.deepEqual(v.rows.find(x => x.file === 'due.md'), r.rows.find(x => x.file === 'due.md'))
})

test('sanePlans refuses a note, a date or a mark out of its bounds', () => {
  const row = { file: 'a.md', done: 1, total: 2, at: 5, next: '2. x' }
  const view = over => ({ at: 9, rows: [{ ...row, ...over }], open: 1, waiting: 0, plans: 1, files: 1, read: 1, bad: 0, cut: false })
  assert.notEqual(sanePlans(view({ note: 'n', due: '2026-12-27' })), null)
  assert.notEqual(sanePlans(view({ due: '2026-12-20', came: true })), null)
  for (const over of [{ note: '' }, { note: 'x'.repeat(121) }, { note: 'a\nb' }, { note: 5 }, { due: '2026-13-45' }, { due: '2019-12-31' }, { due: '2101-01-01' }, { due: '26-12-27' }, { due: 20261227 }, { came: 'yes' }, { came: true }])
    assert.equal(sanePlans(view(over)), null, JSON.stringify(over))
})

// seen on a real machine: ~/.claude/package.json said {"type":"commonjs"}, the installed plugin sits under it, and Node.js took
// src/plans.ts for CommonJS, so the window said "Could not read the plans" with a Node.js that was new enough
test('the program runs from a folder whose parent calls its files CommonJS', () => {
  const home = join(base, 'home')
  const plugin = join(home, 'plugins', 'taskpass')
  for (const d of ['scripts', 'src']) cpSync(fileURLToPath(new URL(`../${d}`, import.meta.url)), join(plugin, d), { recursive: true })
  writeFileSync(join(home, 'package.json'), '{"type":"commonjs"}')
  const dir = folder({ 'a.md': open() })
  const r = spawnSync(process.execPath, [join(plugin, 'scripts', 'open-plans.mjs'), '--dir', dir], { encoding: 'utf8', timeout: 20_000 })
  assert.equal(r.status, 0, r.stderr.split('\n').slice(0, 4).join(' | '))
  assert.equal(sanePlans(JSON.parse(r.stdout)).open, 1)
})

test('a plan with a note, or one nobody changed for 7 days, stands after the others; this chat\'s plan and a day that has come do not', () => {
  const head = note => `# p\n\n${note}\n\n## Steps\n- [ ] 1. a\n`
  const dir = folder({ 'old.md': open(), 'noted.md': head('Note: wait'), 'later.md': head('Note: 2026-12-27 · x'), 'due.md': head('Note: 2026-12-20 · y'), 'fresh.md': open(), 'mine.md': head('Note: mine') })
  const now = Date.now() / 1000 - 60
  for (const f of ['noted.md', 'later.md', 'due.md', 'mine.md']) utimesSync(join(dir, f), now, now)
  utimesSync(join(dir, 'old.md'), now - 8 * 86_400, now - 8 * 86_400)
  // older than the two with a note, and still before them
  utimesSync(join(dir, 'fresh.md'), now - 3600, now - 3600)
  assert.deepEqual(names(readPlans({ dir, mine: 'mine.md', today: '2026-12-23' })), ['due.md', 'mine.md', 'fresh.md', 'later.md', 'noted.md', 'old.md'])
})
test('the window puts the plan of a live chat first and the plans put aside under a fold', () => {
  const now = 1e12
  const day = 86_400_000
  const row = (file, over = {}) => ({ file, done: 0, total: 1, at: now - 3_600_000, ...over })
  const rows = [row('ask.md', { ask: 'q' }), row('mine.md', { note: 'n' }), row('live-old.md', { at: now - 30 * day, live: true, chat: 'c' }), row('noted.md', { note: 'n' }), row('came.md', { due: '2026-12-01', came: true }), row('old.md', { at: now - 7 * day }), row('week.md', { at: now - 7 * day + 1 })]
  const r = P.splitPlans?.(rows, now, 'mine.md') ?? { main: [], aside: [] }
  assert.deepEqual(r.main.map(x => x.file), ['live-old.md', 'ask.md', 'mine.md', 'came.md', 'week.md'])
  assert.deepEqual(r.aside.map(x => x.file), ['noted.md', 'old.md'])
})
