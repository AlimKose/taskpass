// The plan tree: goals.md and the Parent and Blocked-by lines of the plans in, one page out. scripts/plan-tree.mjs on real folders;
// run with node --test tests/tree.node.mjs.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readTree } from '../scripts/plan-tree.mjs'
import { planLinks } from '../src/plans.ts'
import { TREE_FILE, TREE_MARK, treePage, treeView } from '../src/tree.ts'
import { checkTree } from '../src/tree-check.ts'
import { OLD_STEP } from '../src/legacy.mjs'

const SCRIPT = fileURLToPath(new URL('../scripts/plan-tree.mjs', import.meta.url))
let base
let n = 0
before(() => (base = mkdtempSync(join(tmpdir(), 'plan-tree-'))))
after(() => rmSync(base, { recursive: true, force: true }))

const GOALS = '# Main goals\n\n- GOAL-A: the first aim.\n- GOAL-B: the second aim.\n'
const plan = (id, parent, body = '- [x] 1. a\n- [ ] 2. do it\n', more = '') => `# p\n\nID: ${id}\n${parent === null ? '' : `Parent: ${parent}\n`}${more}\n## Steps\n\n${body}`
const ask = q => `\n## HANDOFF 2026-12-10T10:00Z · x\nWhere: a\nNext: b\nPitfall: -\nOpen question: ${q}\n`
function folder(files) {
  const dir = join(base, `p${n++}`, '.task')
  mkdirSync(dir, { recursive: true })
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text)
  return dir
}
const page = files => treePage(readTree({ dir: folder(files) }))
const line = (text, part) => text.split('\n').find(l => l.includes(part)) ?? ''
const run = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', timeout: 20_000 })

test('planLinks reads the head only, trims, splits Blocked-by and names a line it cannot read', () => {
  assert.deepEqual(planLinks('# p\r\n\r\nID: T1-A\r\nParent: GOAL-A\r\nBlocked-by: T2-B, T3-C\r\n'), { id: 'T1-A', parent: 'GOAL-A', waits: ['T2-B', 'T3-C'], bad: [] })
  assert.deepEqual(planLinks('# p\n\n## Steps\nID: T1\nParent: GOAL-A\n'), { waits: [], bad: [] })
  assert.deepEqual(planLinks('ID: two words\nParent: ../x\nBlocked-by: T1, <b>\n'), { waits: ['T1'], bad: ['ID', 'Parent', 'Blocked-by'] })
  assert.deepEqual(planLinks(`Parent: ${'x'.repeat(65)}\n`), { waits: [], bad: ['Parent'] })
  assert.deepEqual(planLinks(`Blocked-by: ${Array.from({ length: 11 }, (_, i) => `T${i}`).join(', ')}\n`).bad, ['Blocked-by'])
})

test('a plan stands under its goal and a plan under a plan, one level in', () => {
  const p = page({ 'goals.md': GOALS, 'top.md': plan('T1', 'GOAL-A'), 'sub.md': plan('T2', 'T1'), 'other.md': plan('T3', 'GOAL-B') })
  const at = s => p.indexOf(s)
  assert.ok(at('## GOAL-A') < at('- T1 ') && at('- T1 ') < at('  - T2 ') && at('  - T2 ') < at('## GOAL-B') && at('## GOAL-B') < at('- T3 '), p)
  assert.match(p, /the first aim\./)
  assert.match(line(p, '- T1 '), /open · 1\/2 steps · \[top\.md\]\(top\.md\)$/)
  assert.match(p, /Next: 2\. do it/)
  assert.ok(!p.includes('No place in the tree'))
})

test('the state is computed: closed, findings left, on hold, a question, no steps', () => {
  const p = page({
    'goals.md': GOALS,
    'closed.md': plan('C1', 'GOAL-A', '- [x] a\n'),
    'left.md': plan('C2', 'GOAL-A', '- [x] a\n\n## Findings\n\n- [ ] a crack\n- [x] mended\n'),
    'held.md': plan('C3', 'GOAL-A', '- [ ] a (on hold: a key)\n'),
    'asks.md': plan('C4', 'GOAL-A', undefined, '') + ask('ship it?'),
    'empty.md': plan('C5', 'GOAL-A', 'words\n'),
  })
  assert.match(line(p, '- C1 '), /· closed ·/)
  assert.match(line(p, '- C2 '), /· steps done, 1 finding open ·/)
  assert.match(line(p, '- C3 '), /· on hold: a key ·/)
  assert.match(line(p, '- C4 '), /· waits for an answer ·/)
  assert.match(p, /Question: ship it\?/)
  assert.match(line(p, '- C5 '), /· no steps yet ·/)
  assert.match(p, /1 of 5 plans closed/)
})

test('treeView: the same tree as data, with its depth; a closed upper plan and one with no boxes keep their place', () => {
  const v = treeView(readTree({ dir: folder({
    'goals.md': '- GOAL-A: aim & <b>\n',
    'done.md': plan('D1', 'GOAL-A', '- [x] a\n'),
    'kid.md': plan('K1', 'D1', '- [ ] a (on hold: a < key)\n'),
    'words.md': plan('W1', 'GOAL-A', 'words\n'),
    'kid2.md': plan('K2', 'W1'),
    'lost.md': plan('L1', 'NONE'),
  }) }))
  assert.deepEqual(v.goals[0].rows.map(r => [r.name, r.depth, r.state, r.done, r.total]), [
    ['D1', 0, 'closed', 1, 1], ['K1', 1, 'on hold: a < key', 0, 1], ['W1', 0, 'no steps yet', 0, 0], ['K2', 1, 'open', 1, 2],
  ])
  assert.equal(v.goals[0].closed, 1)
  assert.equal(v.goals[0].text, 'aim & <b>')
  assert.deepEqual(v.stray.map(r => [r.name, r.why]), [['L1', 'no goal or plan is named NONE']])
})

test('Blocked-by holds a plan until the other has no open step, and an unknown ID is said', () => {
  const files = { 'goals.md': GOALS, 'a.md': plan('A1', 'GOAL-A', undefined, 'Blocked-by: B1\n'), 'b.md': plan('B1', null) }
  assert.match(line(page(files), '- A1 '), /· waits for B1 ·/)
  assert.match(line(page({ ...files, 'b.md': plan('B1', null, '- [x] a\n\n## Findings\n\n- [ ] left\n') }), '- A1 '), /· open ·/)
  assert.match(line(page({ 'goals.md': GOALS, 'a.md': files['a.md'] }), '- A1 '), /· waits for B1 \(not found\) ·/)
})

test('no plan with a Parent line is lost: a missing parent, a loop and a line that cannot be read get their own part', () => {
  const p = page({ 'goals.md': GOALS, 'x.md': plan('X1', 'NONE'), 'l1.md': plan('L1', 'L2'), 'l2.md': plan('L2', 'L1'), 'bad.md': plan('B1', 'two words'), 'free.md': plan('F1', null) })
  const rest = p.slice(p.indexOf('## No place in the tree'))
  assert.match(line(rest, 'x.md'), /no goal or plan is named NONE/)
  assert.match(line(rest, 'l1.md'), /its parents make a loop/)
  assert.match(line(rest, 'l2.md'), /its parents make a loop/)
  assert.match(line(rest, 'bad.md'), /Parent line cannot be read/)
  // a plan that names no parent is no fault, it stands in the list after these
  assert.ok(p.indexOf('free.md') > p.indexOf('## Open plans outside the tree'))
})

test('a plan with the ID of a goal ends the walk, and what hangs on that ID is listed once, under the goal', () => {
  const names = files => treeView(readTree({ dir: folder(files) })).goals.map(g => g.rows.map(r => [r.name, r.depth]))
  assert.deepEqual(names({ 'goals.md': GOALS, 'self.md': plan('GOAL-A', 'GOAL-A') }), [[['GOAL-A', 0]], []])
  assert.deepEqual(names({ 'goals.md': GOALS, 'one.md': plan('GOAL-A', 'GOAL-B'), 'two.md': plan('GOAL-B', 'GOAL-A') }), [[['GOAL-B', 0]], [['GOAL-A', 0]]])
  assert.deepEqual(names({ 'goals.md': GOALS, 'named.md': plan('GOAL-B', 'GOAL-A'), 'under.md': plan('T1', 'GOAL-B') }), [[['GOAL-B', 0]], [['T1', 0]]])
})

test('a plan under a plan with no Parent line, and two plans with one ID, are said', () => {
  const p = page({ 'goals.md': GOALS, 'top.md': plan('T1', null), 'sub.md': plan('T2', 'T1'), 'd1.md': plan('D', 'GOAL-A'), 'd2.md': plan('D', 'GOAL-A'), 'kid.md': plan('K', 'D') })
  assert.match(line(p, 'sub.md'), /T1 has no Parent line/)
  assert.match(line(p, 'kid.md'), /more than one plan is named D/)
  assert.equal(p.split('\n').filter(l => l.startsWith('- D ')).length, 2)
})

test('text of a plan stays text: no box, no tag, no link of its own, one bounded line', () => {
  const p = page({ 'goals.md': '- GOAL-A: aim <script>x</script>\n', 'a.md': plan('A1', 'GOAL-A', `- [ ] see [the page](https://example.com/x) <!-- ${'long '.repeat(80)}\n`) })
  assert.ok(!p.includes('<script>') && !p.includes('example.com') && p.split('<!--').length === 2, p)
  assert.ok(!/^[ \t]*- \[[ xX]\] /m.test(p))
  assert.ok(p.split('\n').every(l => l.length < 400))
})

test('template.md is the form new plans are copied from, no plan; a copy with an unfilled Parent line is said', () => {
  const form = '# p\n\nID: <id>\nParent: <goal>\n\n## Steps\n\n- [ ] 1. a\n'
  const p = page({ 'goals.md': GOALS, 'template.md': form, 'copy.md': form })
  assert.doesNotMatch(p, /template/)
  assert.match(line(p, '- copy '), /its Parent line cannot be read/)
})

test('the page holds no time: the same plans give the same page, whatever order they were written in', () => {
  const files = { 'goals.md': GOALS, 'b.md': plan('T2', 'GOAL-A'), 'a.md': plan('T1', 'GOAL-A') }
  const swapped = { 'a.md': files['a.md'], 'b.md': files['b.md'], 'goals.md': GOALS }
  assert.equal(page(files), page(swapped))
})

test('no goals.md: the plans are listed with the reason, and nothing throws', () => {
  assert.match(page({ 'a.md': plan('T1', 'GOAL-A') }), /a\.md.*no goal or plan is named GOAL-A/)
})

test('the program prints and writes nothing without --write; with it, only its own page is replaced', () => {
  const dir = folder({ 'goals.md': GOALS, 'a.md': plan('T1', 'GOAL-A') })
  const out = join(dir, TREE_FILE)
  const r = run('--dir', dir)
  assert.equal(r.status, 0, r.stderr)
  assert.ok(r.stdout.startsWith(TREE_MARK) && !existsSync(out))
  assert.equal(run('--dir', dir, '--write').status, 0)
  assert.equal(readFileSync(out, 'utf8'), r.stdout)
  assert.equal(run('--dir', dir, '--write').status, 0)
  assert.equal(readFileSync(out, 'utf8'), r.stdout)
  writeFileSync(out, '# my own notes\n')
  assert.equal(run('--dir', dir, '--write').status, 1)
  assert.equal(readFileSync(out, 'utf8'), '# my own notes\n')
  assert.deepEqual(readdirSync(dir).sort(), ['a.md', 'goals.md', TREE_FILE])
})

test('a read a cap cut short is printed as such and never written', () => {
  const dir = folder({ 'goals.md': GOALS, 'a.md': plan('T1', 'GOAL-A'), 'b.md': plan('T2', 'GOAL-A') })
  const t = readTree({ dir, maxFiles: 1 })
  assert.equal(t.cut, true)
  assert.match(treePage(t), /Not every plan file was read/)
})

const check = files => checkTree(readTree({ dir: folder(files), check: true }))
const has = (list, ...parts) => assert.ok(list.some(l => parts.every(p => l.includes(p))), `${parts.join(' + ')} not in:\n${list.join('\n')}`)
const DONE = '- [x] 1. a\n'

test('check: a whole tree has nothing to say', () => {
  const r = check({
    'goals.md': GOALS,
    'a.md': plan('A1', 'GOAL-A', '- [x] P1. a\n- [ ] P2. b (on hold: P3)\n- [ ] P3. c\n'),
    'b.md': plan('B1', 'A1', undefined, 'Blocked-by: A1\n'),
    'old.md': '# no ID, no boxes\n',
  })
  assert.deepEqual(r, { must: [], notes: [] })
})

test('check 1, IDs and links: a double ID, a missing parent, a loop, a line that cannot be read, a wait for no plan', () => {
  const { must, notes } = check({
    'goals.md': GOALS,
    'd1.md': plan('D', 'GOAL-A'), 'd2.md': plan('D', null),
    'x.md': plan('X1', 'NONE'),
    'l1.md': plan('L1', 'L2'), 'l2.md': plan('L2', 'L1'),
    'w.md': plan('W1', 'GOAL-A', undefined, 'Blocked-by: GONE\n'),
    'bad.md': plan('two words', 'GOAL-A'),
    'noid.md': '# p\n\nParent: GOAL-A\n\n## Steps\n\n- [ ] 1. a\n',
    'g.md': plan('GOAL-B', 'GOAL-A'),
  })
  has(must, 'd1.md', 'd2.md', 'ID D')
  has(must, 'x.md', 'no goal or plan is named NONE')
  has(must, 'l1.md', 'loop')
  has(must, 'l2.md', 'loop')
  has(must, 'w.md', 'Blocked-by', 'GONE')
  has(must, 'bad.md', 'ID line cannot be read')
  has(must, 'noid.md', 'no ID line')
  has(must, 'g.md', 'GOAL-B', 'goal')
  assert.deepEqual(notes, [])
})

test('check 2, state: a wait for closed work, by plan or by step, and findings nobody owns', () => {
  const base = { 'goals.md': GOALS, 'done.md': plan('T7-Done', 'GOAL-A', DONE) }
  has(check({ ...base, 'a.md': plan('A1', 'GOAL-A', undefined, 'Blocked-by: T7-Done\n') }).must, 'a.md', 'Blocked-by', 'T7-Done')
  const held = why => check({ ...base, 'a.md': plan('A1', 'GOAL-A', `- [x] P1. a\n- [ ] P2. b (on hold: ${why})\n- [ ] P3. c\n`), 'o.md': plan('O1', 'GOAL-A', '- [x] Y5. a\n- [ ] Y6. b\n') })
  // free words are read as well as they can be, so they are noted and are no fault
  for (const why of ['P1', 'after T7-Done', 'T7 closes', "the build plan's Y5", 'P1 and Y5']) {
    has(held(why).notes, 'a.md', 'P2', 'on hold')
    assert.deepEqual(held(why).must, [], why)
  }
  for (const why of ['P3', 'see §P1', 'P1 and P3', 'Y6', 'Y5 and Y6', 'T8 closes', 'a key', 'until 2027-01-01']) assert.deepEqual(held(why), { must: [], notes: [] }, why)
  const left = `${DONE}\n## Findings\n\n- [ ] F1. a crack\n- [ ] F2. waits (on hold: a key)\n- [x] mended\n`
  has(check({ ...base, 'f.md': plan('F9', 'GOAL-A', left) }).must, 'f.md', '1 finding')
  // a plan with work left that names the file owns them, a closed one or one that does not name it does not
  const owner = body => check({ ...base, 'f.md': plan('F9', 'GOAL-A', left), 'own.md': plan('O2', 'GOAL-A', body) }).must
  assert.deepEqual(owner('- [ ] close [these](f.md)\n'), [])
  assert.equal(owner('- [x] close [these](f.md)\n').length, 1)
  assert.equal(owner('- [ ] close half.md\n').length, 1)
  assert.equal(owner('- [ ] close s3·f.md\n').length, 1)
  // a name with a middle dot, plain and as git escapes it
  const dotted = body => check({ ...base, 's3·f.md': plan('F9', 'GOAL-A', left), 'own.md': plan('O2', 'GOAL-A', body) }).must
  assert.deepEqual(dotted('- [ ] close s3·f.md.\n'), [])
  assert.deepEqual(dotted('- [ ] close ".task/s3\\302\\267f.md"\n'), [])
  assert.equal(dotted('- [ ] close f.md\n').length, 1)
})

test('check 2, state: a number in a hold is a step only beside the word step, not a count, a date or a batch', () => {
  const held = why => check({ 'goals.md': GOALS, 'a.md': plan('A1', 'GOAL-A', `- [x] 4. a\n- [x] 5. b\n- [ ] 6. c (on hold: ${why})\n- [ ] 7. d\n`) }).notes
  for (const why of ['step 5', 'after step 5, a read first', 'Step 5 plus 7 days', 'steps 4 and 5', 'steps 4 to 5 first', `${OLD_STEP} 5`, `5. ${OLD_STEP}`]) has(held(why), 'a.md', '6', 'closed work', '5')
  for (const why of ['until the repo has 5 stars', '5 days of use, count on 2026-12-28', 'batch 5 is frozen', '4 January', 'step 7', 'steps 5 and 7', 'steps 4, 5 and 7']) assert.deepEqual(held(why), [], why)
})

test('check: a plan with no Parent line is only noted, and a double Code is said', () => {
  const { must, notes } = check({
    'goals.md': GOALS,
    'o1.md': plan('OLD', null, '- [x] P1. a\n- [ ] P2. b (on hold: P1)\n', 'Code: p7\n'),
    'o2.md': plan('OLD', null, undefined, 'Code: p7\n'),
    'brief.md': '# a brief, no plan\n\nID: OLD\n',
    'nobox.md': '# no box, and yet taskpass gave it a code\n\nCode: k3\n',
    'box.md': plan('BX', null, undefined, 'Code: k3\n'),
    'left.md': plan('L', null, `${DONE}\n## Findings\n\n- [ ] a crack\n`),
  })
  assert.deepEqual(must, [])
  has(notes, 'o1.md', 'o2.md', 'ID OLD')
  has(notes, 'o1.md', 'o2.md', 'Code p7')
  has(notes, 'nobox.md', 'box.md', 'Code k3')
  has(notes, 'o1.md', 'P2', 'on hold')
  has(notes, 'left.md', '1 finding')
  assert.ok(!notes.some(l => l.includes('brief.md')), notes.join('\n'))
})

test('check: a plan the tree cannot show is said: a file name out of bounds, a link line below the first section', () => {
  const { must, notes } = check({
    'goals.md': GOALS,
    'plan one.md': plan('T1', 'GOAL-A'),
    'old one.md': plan('T2', null),
    'just words.md': '# a letter, no plan\n',
    'low.md': '# p\n\nID: T3\n\n## Goal\n\nParent: GOAL-A\n\n## Steps\n\n- [ ] 1. a\n',
    'wait.md': `${plan('T4', 'GOAL-A')}\nBlocked-by: T3\n`,
    'quote.md': `${plan('T5', 'GOAL-A')}\n\`\`\`\nBlocked-by: T3\n\`\`\`\n`,
    'words.md': `${plan('T6', 'GOAL-A')}\nBlocked-by: a missing key, says the log\n`,
  })
  has(must, 'plan one.md', 'name')
  has(must, 'low.md', 'Parent', 'first ## section')
  has(must, 'wait.md', 'Blocked-by', 'first ## section')
  assert.equal(must.length, 3, must.join('\n'))
  has(notes, 'old one.md', 'name')
  assert.equal(notes.length, 1, notes.join('\n'))
})

test('a note that quotes the ID of a plan is no second plan, on the page as in the check', () => {
  const files = { 'goals.md': GOALS, 'note.md': '# a brief\n\nID: T\n', 't.md': plan('T', 'GOAL-A'), 'kid.md': plan('K', 'T') }
  assert.deepEqual(treeView(readTree({ dir: folder(files) })).goals[0].rows.map(r => [r.name, r.depth]), [['T', 0], ['K', 1]])
  assert.ok(!page(files).includes('No place in the tree'))
  assert.deepEqual(check(files), { must: [], notes: [] })
})

test('check: plans that wait for each other are said, each once; a wait that leads into the loop or ends at closed work is not', () => {
  const loop = check({
    'goals.md': GOALS,
    'p.md': plan('P', 'GOAL-A', undefined, 'Blocked-by: Q\n'), 'q.md': plan('Q', 'GOAL-A', undefined, 'Blocked-by: R\n'), 'r.md': plan('R', 'GOAL-A', undefined, 'Blocked-by: P\n'),
    'self.md': plan('S', 'GOAL-A', undefined, 'Blocked-by: S\n'),
    'in.md': plan('I', 'GOAL-A', undefined, 'Blocked-by: P\n'),
  }).must
  for (const f of ['p.md', 'q.md', 'r.md', 'self.md']) assert.equal(loop.filter(l => l.startsWith(`${f}: `) && l.includes('wait for each other')).length, 1, `${f}\n${loop.join('\n')}`)
  assert.equal(loop.length, 4, loop.join('\n'))
  const done = check({ 'goals.md': GOALS, 'p.md': plan('P', 'GOAL-A', undefined, 'Blocked-by: Q\n'), 'q.md': plan('Q', 'GOAL-A', '- [x] 1. a\n', 'Blocked-by: P\n') }).must
  assert.ok(!done.some(l => l.includes('wait for each other')), done.join('\n'))
})

test('check 3, the program: exit 0 when whole, 3 when a plan or the written page is wrong, and it writes nothing', () => {
  const dir = folder({ 'goals.md': GOALS, 'a.md': plan('A1', 'GOAL-A') })
  assert.equal(run('--dir', dir, '--check').status, 0)
  assert.ok(!existsSync(join(dir, TREE_FILE)))
  assert.equal(run('--dir', dir, '--write').status, 0)
  assert.equal(run('--dir', dir, '--check').status, 0)
  // git may give the page back with CRLF line ends
  writeFileSync(join(dir, TREE_FILE), readFileSync(join(dir, TREE_FILE), 'utf8').replace(/\n/g, '\r\n'))
  assert.equal(run('--dir', dir, '--check').status, 0)
  writeFileSync(join(dir, 'a.md'), plan('A1', 'GOAL-A', DONE))
  const old = run('--dir', dir, '--check')
  assert.equal(old.status, 3)
  assert.match(old.stdout, /plan-tree\.md.*older than the plans/)
  assert.equal(run('--dir', dir, '--write').status, 0)
  writeFileSync(join(dir, 'b.md'), plan('B1', 'NONE'))
  assert.match(run('--dir', dir, '--check').stdout, /b\.md.*NONE/)
  assert.equal(run('--dir', dir, '--check', '--write').status, 2)
  assert.equal(run('--dir', base, '--check').status, 1)
})

test('check: a cut read is no clean answer', () => {
  const dir = folder({ 'goals.md': GOALS, 'a.md': plan('T1', 'GOAL-A'), 'b.md': plan('T2', 'GOAL-A') })
  has(checkTree(readTree({ dir, check: true, maxFiles: 1 })).must, 'not every plan file was read')
})

test('bad arguments are refused', () => {
  const dir = folder({ 'goals.md': GOALS })
  for (const args of [[], ['--dir'], ['--dir', dir, '--all'], ['--write']]) assert.equal(run(...args).status, 2, args.join(' '))
  assert.equal(run('--dir', join(base, 'none', '.task')).status, 1)
  assert.equal(run('--dir', base).status, 1)
})

// plans named the new way: the name is the ID, <letter>0 the root
const numbered = (parent, body = '- [x] 1. a\n- [ ] 2. do it\n') => `# p\n${parent === null ? '' : `\nParent: ${parent}\n`}\n## Steps\n\n${body}`
const NEW = {
  's0·shop.md': '# shop\n\nGoal: sell more <b>.\n',
  'sr·repricer.md': numbered('s0'),
  'sr1·parity.md': numbered('sr'),
  'sr12·parity·walmart.md': numbered('sr1'),
}
test('<letter>0 is the root: its Goal line is the aim, the plans hang under it by the names of their files, with no ID line', () => {
  const v = treeView(readTree({ dir: folder(NEW) }))
  assert.deepEqual(v.goals.map(g => [g.id, g.text]), [['s0', 'sell more <b>.']])
  assert.deepEqual(v.goals[0].rows.map(r => [r.name, r.depth]), [['sr', 0], ['sr1', 1], ['sr12', 2]])
  assert.deepEqual(v.stray, [])
  assert.deepEqual(check(NEW), { must: [], notes: [] })
  // its file may be s0.md alone, and a new plan's own ID line changes nothing
  assert.deepEqual(check({ 's0.md': 'Goal: x\n', 's1·a.md': plan('T1', 's0'), 's2·b.md': plan('two words', 's1') }), { must: [], notes: [] })
})

test('goals.md is still read beside the main plan, and an old plan may hang under either', () => {
  const v = treeView(readTree({ dir: folder({ ...NEW, 'goals.md': GOALS, 'old.md': plan('T1', 'GOAL-A'), 'old2.md': plan('T2', 'sr1'), 's3·new.md': numbered('T1') }) }))
  assert.deepEqual(v.goals.map(g => g.id), ['s0', 'GOAL-A', 'GOAL-B'])
  assert.deepEqual(v.goals[1].rows.map(r => [r.name, r.depth]), [['T1', 0], ['s3', 1]])
  assert.ok(v.goals[0].rows.some(r => r.name === 'T2' && r.depth === 2))
})

test('a new plan with no parent is said, on the page and by the check; an old one is not', () => {
  const files = { ...NEW, 's4·lost.md': numbered(null), 's5·kid.md': numbered('s4'), 's_·none.md': numbered('s0'), 'free.md': plan('F1', null) }
  const p = page(files)
  const rest = p.slice(p.indexOf('## No place in the tree'))
  assert.match(line(rest, 's4·lost.md'), /it has no Parent line/)
  assert.match(line(rest, 's5·kid.md'), /s4 has no Parent line/)
  assert.ok(p.indexOf('free.md') > p.indexOf('## Open plans outside the tree'))
  const { must, notes } = check(files)
  has(must, 's4·lost.md', 'it has no Parent line')
  has(must, 's_·none.md', 'its name has no number')
  assert.deepEqual(notes, [])
})

test('check: two main plans, two plans with one number and a main plan with no aim are said', () => {
  const { must } = check({ 's0.md': 'Goal: x\n', 's0·shop.md': '# s\n', 's1·a.md': numbered('s0'), 's1·b.md': numbered('s0') })
  has(must, 's0.md', 's0·shop.md', 'ID s0')
  has(must, 's0·shop.md', 'no Goal line')
  has(must, 's1·a.md', 's1·b.md', 'ID s1')
})

test('check: with no main plan and no goals that is said once, as a note, not at each plan', () => {
  const r = check({ 's1·a.md': numbered('s0'), 's2·b.md': '# b\n\n- [ ] 1. x\n', 's3·c.md': numbered('s1') })
  assert.deepEqual(r.must, [])
  assert.equal(r.notes.length, 1)
  has(r.notes, 'no main plan', '3 plans')
  // what is wrong beside that is still said, and a project with goals is as before
  has(check({ 's1·a.md': numbered('s7') }).must, 's1·a.md', 's7')
  has(check({ 's1·a.md': numbered('s2'), 's2·b.md': numbered('s1') }).must, 's1·a.md', 'loop')
  has(check({ 'goals.md': GOALS, 's1·a.md': numbered('s0') }).must, 's1·a.md', 's0')
})

const wait = (id, why) => `- [ ] ${id}. a (on hold: ${why})\n`
test('check, a wait on a box of another plan: closed, not there, there twice, or no such plan is a fault', () => {
  const fees = body => ({ 's0.md': 'Goal: x\n', 's7·sweep.md': numbered('s0', wait('P8', 'after s4 F-149')), 's4·fees.md': numbered('s0', body) })
  const open = '- [ ] P1. a\n\n## Findings\n\n'
  assert.deepEqual(check(fees(`${open}- [ ] F-149 (12-26) a gap\n`)), { must: [], notes: [] })
  has(check(fees(`${open}- [x] F-149 (12-26) a gap\n`)).must, 's7·sweep.md', 'P8', 's4 F-149', 'closed')
  // a finding "owned by the fee plan" that has no box there
  has(check(fees(open)).must, 's7·sweep.md', 'P8', 's4 F-149', 'no box')
  has(check(fees(`- [ ] F-149. a\n${open}- [ ] F-149 b\n`)).must, 's7·sweep.md', 'P8', 's4 F-149', 'more than one box')
  has(check({ 's0.md': 'Goal: x\n', 's7·sweep.md': numbered('s0', wait('P8', 'after s5 P1')) }).must, 's7·sweep.md', 'P8', 'no plan is named s5')
  // the box named is the one of that plan, whatever another plan has under the same id
  const two = { 's0.md': 'Goal: x\n', 's1·a.md': numbered('s0', '- [x] P4. a\n- [ ] P5. b\n'), 's2·b.md': numbered('s0', '- [ ] P4. a\n'), 's3·c.md': numbered('s0', wait('P1', 'after s2 P4')) }
  assert.deepEqual(check(two), { must: [], notes: [] })
  has(check({ ...two, 's3·c.md': numbered('s0', wait('P1', 'after s1 P4')) }).must, 's3·c.md', 's1 P4', 'closed')
})

test('check: boxes that wait for each other are said, each once; one that waits for a box in the ring is not', () => {
  const { must } = check({ 's0.md': 'Goal: x\n', 's1·a.md': numbered('s0', wait('P1', 'after s2 P2')), 's2·b.md': numbered('s0', wait('P2', 'after s1 P1')), 's3·c.md': numbered('s0', wait('P3', 'after s1 P1')) })
  assert.equal(must.length, 2, must.join('\n'))
  has(must, 's1·a.md', 'P1', 'wait for each other')
  has(must, 's2·b.md', 'P2', 'wait for each other')
})

test('check: other words with "after" are no wait on a box of a plan', () => {
  for (const why of ['after step 27', 'after the switch', 'after v1', 'after 3 days', 'after s1 is live', 'after s1 P4, a prod read first'])
    assert.deepEqual(check({ 's0.md': 'Goal: x\n', 's1·a.md': numbered('s0', '- [ ] P4. a\n'), 's3·c.md': numbered('s0', wait('P1', why)) }), { must: [], notes: [] }, why)
})

const SHOP = {
  's0·shop.md': '# shop\n\nGoal: sell more.\n\n- [ ] 1. of its own\n',
  'se·ext.md': numbered('s0', '- [x] 1. a\n- [ ] 2. its own box\n'),
  'sf·fees.md': numbered('se', 'words\n'),
  's1·a.md': numbered('sf', '- [x] 1. a\n- [ ] 2. b\n- [ ] 3. c (on hold: a key)\n- [ ] 4. d\n  - [ ] sub (on hold: a day)\n\n## Findings\n\n- [ ] F-1. free\n- [ ] F-2. held (on hold: later)\n'),
  's2·b.md': numbered('sf') + ask('ship it?'),
  's3·c.md': numbered('sf', '- [x] 1. a\n'),
  'sr·empty.md': numbered('s0', 'words\n'),
}
const below = files => {
  const v = treeView(readTree({ dir: folder(files) }))
  return Object.fromEntries([...v.goals.map(g => [g.id, g.below]), ...v.goals.flatMap(g => g.rows.map(r => [r.name, r.below]))])
}
test('a branch says what is below it over all levels, each plan once; the main plan has the sum and its own boxes', () => {
  const b = below(SHOP)
  // s1: 2 and F-1 are free, 3, 4 and F-2 wait; s2: one box free, and it waits for an answer
  assert.deepEqual(b.sf, { plans: 2, free: 3, held: 3, ask: 1 })
  assert.deepEqual(b.se, b.sf)
  assert.deepEqual(b.s0, { plans: 3, free: 5, held: 3, ask: 1 })
  assert.deepEqual([b.s1, b.sr], [undefined, undefined])
})

test('the boxes of a plan that waits for another plan are held; a goal of goals.md has the sum too', () => {
  const b = below({ 'goals.md': GOALS, 'a.md': plan('A1', 'GOAL-A', undefined, 'Blocked-by: B1\n'), 'b.md': plan('B1', 'GOAL-A') })
  assert.deepEqual(b['GOAL-A'], { plans: 2, free: 1, held: 1, ask: 0 })
  assert.deepEqual(b['GOAL-B'], { plans: 0, free: 0, held: 0, ask: 0 })
})

test('the page says it in words, and the words of the state stay as they were', () => {
  const p = page(SHOP)
  assert.match(line(p, '- sf '), /^  - sf · no steps yet · \[/)
  const at = p.split('\n')
  assert.equal(at[at.findIndex(l => l.startsWith('  - sf ')) + 1], '    - Below: 2 plans open, 3 boxes free, 3 on hold, 1 waits for an answer')
  assert.match(p, /plans closed\. Open: 3 plans, 5 boxes free, 3 on hold, 1 waits for an answer\./)
  const done = page({ 's0.md': 'Goal: x\n', 'sr·r.md': numbered('s0', 'words\n'), 's1·a.md': numbered('sr', DONE) })
  assert.match(done, /Below: nothing open/)
  assert.match(done, /plans closed\. Open: nothing\./)
  const own = page({ 's0.md': 'Goal: x\n\n- [ ] 1. a\n', 's1·a.md': numbered('s0', DONE) })
  assert.match(own, /plans closed\. Open: 0 plans, 1 box free\./)
})

const OLD = {
  'old.md': '# old\n\n- [x] 1. a\n- [ ] 2. b\n- [ ] 3. c (on hold: a key)\n',
  'ided.md': plan('T9', null) + ask('ship it?'),
  'left.md': '# left\n\n- [x] 1. a\n\n## Findings\n\n- [ ] a crack\n',
  'shut.md': '# shut\n\n- [x] 1. a\n',
  'note.md': '# a note\n\nwords\n',
  'handoff-archive.md': '- [ ] 1. a\n',
}
test('open plans outside the tree have a list at the end of the page, with their counts; closed ones and notes do not', () => {
  const p = page({ ...NEW, ...OLD })
  const rest = p.slice(p.indexOf('## Open plans outside the tree'))
  assert.match(rest, /^## Open plans outside the tree\n\nOpen: 3 plans, 3 boxes free, 1 on hold, 1 waits for an answer\.\n/)
  assert.match(line(rest, 'old.md'), /^- old · open · 1\/3 steps · \[old\.md\]/)
  assert.match(rest, /Question: ship it\?/)
  assert.match(line(rest, 'left.md'), /1 finding open/)
  for (const f of ['shut.md', 'note.md', 'archive', 's0·shop.md', 'sr1·parity.md']) assert.ok(!rest.includes(f), f)
  // they are in no sum of the tree
  assert.match(p, /plans closed\. Open: 3 plans, 3 boxes free\./)
  assert.ok(!page(NEW).includes('outside the tree'))
})

test('with no main plan and no goals every open plan is in that list, under words that say so', () => {
  const p = page({ ...OLD, 's1·a.md': numbered('s0'), 's2·b.md': numbered(null), 's3·c.md': numbered('s1'), 's4·d.md': numbered('s0', DONE), 's5·lost.md': numbered('s9') })
  const at = p.indexOf('## No main plan yet')
  assert.match(p.slice(at), /^## No main plan yet\n\nOpen: 6 plans, 6 boxes free, 1 on hold, 1 waits for an answer\.\n/)
  for (const f of ['old.md', 'ided.md', 'left.md', 's1·a.md', 's2·b.md', 's3·c.md']) assert.ok(p.slice(at).includes(`(${f})`), f)
  assert.ok(!p.includes('s4·d.md'))
  // what is wrong beside that keeps its reason
  assert.match(line(p.slice(0, at), 's5·lost.md'), /no goal or plan is named s9/)
  assert.ok(!p.slice(at).includes('s5·lost.md'))
})

test('the check takes the page as written while plans outside the tree stand on it', () => {
  const dir = folder({ ...NEW, ...OLD })
  assert.equal(run('--dir', dir, '--write').status, 0)
  assert.doesNotMatch(run('--dir', dir, '--check').stdout, /older than the plans/)
})
