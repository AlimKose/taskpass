import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { scan } from './scan.mjs'
import { personalPage } from './taskpass.mjs'
import { projectMaps, readBranches } from './tree.mjs'

const plan = (id, parent, body) => `# p\n\nID: ${id}\n${parent ? `Parent: ${parent}\n` : ''}\n## Steps\n\n${body}`
function root(t, projects) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'board-tree-'))
  t.after(() => fs.rmSync(base, { recursive: true, force: true }))
  for (const [name, files] of Object.entries(projects)) {
    fs.mkdirSync(path.join(base, 'root', name, '.task'), { recursive: true })
    for (const [f, text] of Object.entries(files)) fs.writeFileSync(path.join(base, 'root', name, '.task', f), text)
  }
  return { read: old => scan(path.join(base, 'config'), path.join(base, 'root'), old), dir: path.join(base, 'root') }
}
const files = {
  'goals.md': '- GOAL-A: the first aim.\n',
  'top.md': plan('T1', 'GOAL-A', '- [x] a\n'),
  'sub.md': plan('T2', 'T1', '- [ ] a (on hold: a key)\n'),
  'words.md': plan('T3', 'GOAL-A', 'no boxes\n'),
  'old.md': plan('T4', null, '- [ ] a\n'),
}
test('a closed upper plan and one with no boxes are in the tree, a plan waits with its reason, a plan with no parent is left out', t => {
  const maps = projectMaps(root(t, { alpha: files, beta: { 'x.md': '# x\n\n- [ ] a\n' } }).read())
  assert.deepEqual(maps.map(x => x.project), ['alpha'])
  assert.deepEqual(maps[0].nodes.map(n => [n.label ?? n.name, n.parent, n.tone]), [['a0', undefined, undefined], ['A', 'root', undefined], ['T1', 'branch:GOAL-A', 'done'], ['T2', 'plan:top.md', 'hold'], ['T3', 'branch:GOAL-A', 'open']])
  const sub = maps[0].nodes.find(n => n.file === 'sub.md')
  assert.equal(sub.state, 'on hold: a key')
  assert.match(sub.row, /^plan:.*sub\.md$/)
  assert.match(sub.code, /^vscode:\/\/file\/.*sub\.md$/)
})
const branches = readBranches({ alpha: [{ id: 'ar', name: 'repricer', words: ['repric'] }, { id: 'arw', name: 'walmart', words: ['walmart'] }, { id: 'as', name: 'security', words: ['^scan'] }] })
test('a plan that names no parent is placed by its file name, a part of a work under the largest one, and the page says it is a guess', t => {
  const step = (code, n) => `# p\n\nCode: ${code}\n\n## Steps\n\n${'- [ ] a\n'.repeat(n)}`
  const r = root(t, { alpha: { 'repricer-a-2026-12-01.md': step('w7', 1), 'repricer-b.md': step('w7', 3), 'walmart-repricer.md': step('k4', 1), 'scan-one.md': step('b8', 1), 'rescan.md': step('c9', 1), 'words.md': 'none' } })
  const [map] = projectMaps(r.read(), branches)
  assert.deepEqual(map.nodes.map(n => [n.kind, n.name, n.parent]), [['root', 'alpha', undefined], ['branch', 'repricer', 'root'], ['plan', 'repricer-a', 'plan:repricer-b.md'], ['plan', 'repricer-b', 'branch:ar'],
    ['sub', 'walmart', 'branch:ar'], ['plan', 'walmart-repricer', 'branch:arw'], ['branch', 'security', 'root'], ['plan', 'scan-one', 'branch:as'], ['branch', 'no branch', 'root'], ['plan', 'rescan', 'branch:?']])
  assert.ok(map.nodes.filter(n => n.kind === 'plan').every(n => n.guess))
  const later = projectMaps(r.read(), branches, Date.now() + 31 * 86_400_000)[0]
  assert.deepEqual([later.older, later.nodes.filter(n => n.kind === 'plan').length], [5, 0])
})
test('open plans that a project with no branches leaves out are counted, closed ones and plans on the map are not', t => {
  const more = { 'old-two.md': '# x\n\n- [ ] a\n', 'over.md': '# x\n\n- [x] a\n', 'note.md': 'no boxes\n' }
  const [map] = projectMaps(root(t, { alpha: { ...files, ...more } }).read())
  assert.ok(!map.nodes.some(n => ['old.md', 'old-two.md'].includes(n.file)))
  assert.deepEqual([map.unplaced, map.older], [2, 0])
  const [guessed] = projectMaps(root(t, { alpha: { ...files, ...more } }).read(), branches)
  assert.equal(guessed.unplaced, 0)
})
test('a Parent line counts more than a guess, and one that cannot be read does not lose the plan', t => {
  const r = root(t, { alpha: { 'goals.md': '- GOAL-A: aim\n', 'repricer.md': plan('T1', 'GOAL-A', '- [ ] a\n'), 'repricer-old.md': plan('T2', 'see .task/x.md', '- [ ] a\n'), 'notes.md': plan('T3', 'see .task/x.md', 'none\n') } })
  const [map] = projectMaps(r.read(), branches)
  assert.deepEqual(map.nodes.filter(n => n.kind === 'plan').map(n => [n.file, n.parent, !!n.guess]), [['repricer.md', 'branch:GOAL-A', false], ['repricer-old.md', 'branch:ar', true]])
})
test('the main plan is the centre with its aim, never guessed into a branch, and what hangs right under it with no branch stands apart', t => {
  const r = root(t, { alpha: { 'a0.md': '# a\n\nGoal: the aim.\n\n- [ ] repricer\n', 'a1·repricer.md': '# p\n\nParent: a0\n\n- [ ] a\n' } })
  const [map] = projectMaps(r.read(), branches)
  const [centre] = map.nodes
  assert.deepEqual([centre.kind, centre.label, centre.text, centre.file], ['root', 'a0', 'the aim.', 'a0.md'])
  assert.match(centre.code, /^vscode:\/\/file\/.*a0\.md$/)
  assert.equal(map.nodes.filter(n => n.label === 'a0').length, 1)
  assert.deepEqual(map.nodes.filter(n => n.kind === 'plan').map(n => [n.file, n.name, n.parent]), [['a1·repricer.md', 'a1', 'branch:?']])
})
test('the branch plans under the main plan are the branches of the map, a part of one inside it, and a guess hangs on them too', t => {
  const p = (parent, body = '- [ ] a\n') => `# p\n\nParent: ${parent}\n\n${body}`
  const files = { 'a0.md': '# a\n\nGoal: the aim.\n', 'ar·repricer.md': p('a0', '- [x] a\n'), 'arw·walmart.md': p('ar'), 'ar1·floor.md': p('ar'), 'arw1·park.md': p('arw'), 'ar2·more.md': p('ar1'), 'repric-old.md': '# o\n\n- [ ] a\n', 'scan-one.md': '# o\n\n- [ ] a\n' }
  const [map] = projectMaps(root(t, { alpha: files }).read(), branches)
  const at = Object.fromEntries(map.nodes.map(n => [n.file ?? n.id, [n.kind, n.label ?? n.name, n.parent]]))
  assert.deepEqual(at, {
    'a0.md': ['root', 'a0', undefined],
    'ar·repricer.md': ['branch', 'ar', 'root'],
    'arw·walmart.md': ['sub', 'arw', 'plan:ar·repricer.md'],
    'ar1·floor.md': ['plan', 'ar1', 'plan:ar·repricer.md'],
    'arw1·park.md': ['plan', 'arw1', 'plan:arw·walmart.md'],
    'ar2·more.md': ['plan', 'ar2', 'plan:ar1·floor.md'],
    'repric-old.md': ['plan', 'repric-old', 'plan:ar·repricer.md'],
    'branch:as': ['branch', 'as', 'root'],
    'scan-one.md': ['plan', 'scan-one', 'branch:as'],
  })
  const branch = map.nodes.find(n => n.label === 'ar')
  assert.deepEqual([branch.name, branch.state, branch.tone, branch.done, branch.total], ['repricer', 'closed', 'done', 1, 1])
})
test('branches.json is taken whole or not at all', () => {
  assert.equal(readBranches(undefined).size, 0)
  const one = { id: 'ar', name: 'a', words: ['x'] }
  for (const bad of [null, [], { a: [] }, { a: [{ ...one, more: 1 }] }, { a: [{ ...one, id: 'A' }] }, { a: [one, one] }, { a: [{ ...one, id: 'arw' }] }, { a: [{ ...one, words: [] }] }, { a: [{ ...one, words: ['(x+)+'] }] }, { a: [{ ...one, name: 'x'.repeat(41) }] }])
    assert.equal(readBranches(bad), null, JSON.stringify(bad))
})
test('a second scan with the cache gives the same tree and sees a new goal; a cache of an older board is read again', t => {
  const r = root(t, { alpha: files })
  const one = r.read()
  const cache = JSON.parse(JSON.stringify(one.cache))
  assert.deepEqual(projectMaps(r.read(cache)), projectMaps(one))
  for (const f of Object.values(cache.files)) delete f.tree
  assert.deepEqual(projectMaps(r.read({ ...cache, boardVersion: 1 })), projectMaps(one))
  fs.appendFileSync(path.join(r.dir, 'alpha', '.task', 'goals.md'), '- GOAL-B: the second aim.\n')
  assert.deepEqual(projectMaps(r.read(cache))[0].nodes.filter(n => n.kind === 'branch').map(n => n.id), ['branch:GOAL-A', 'branch:GOAL-B'])
})
test('the page carries the tree as data, never as markup', t => {
  const maps = projectMaps(root(t, { alpha: { ...files, 'goals.md': '- GOAL-A: aim </script><img src=x>\n' } }).read())
  const html = personalPage({ rows: [], warnings: [], maps }, 0)
  assert.ok(!html.includes('<img'))
  assert.match(html, /id="treeOpen"/)
  assert.equal(JSON.parse(/id="data">(.*?)<\/script>/s.exec(html)[1]).maps[0].nodes[1].text, 'aim </script><img src=x>')
})
