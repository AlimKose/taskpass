// What the plans of a Blocked-by line still have open. scripts/blocked-by.mjs on real folders; run with node --test tests/blocked-by.node.mjs.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT = fileURLToPath(new URL('../scripts/blocked-by.mjs', import.meta.url))
let base
let n = 0
before(() => (base = realpathSync.native(mkdtempSync(join(tmpdir(), 'blocked-by-')))))
after(() => rmSync(base, { recursive: true, force: true }))
const run = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' })
function folder(files) {
  const dir = join(base, `p${n++}`, '.task')
  mkdirSync(dir, { recursive: true })
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text)
  return dir
}
const left = (files, ...ids) => {
  const r = run('--dir', folder(files), ...ids)
  assert.equal(r.status, 0, r.stderr)
  return JSON.parse(r.stdout)
}
const OPEN = '# p\n\n- [x] 1. a\n- [ ] 2. b\n'
const DONE = '# p\n\n- [x] 1. a\n\n## Findings\n- [ ] F1. left\n'

test('an ID is left while its plan has an open step or is not there; an open finding holds nothing', () => {
  assert.deepEqual(left({ 's4·a.md': OPEN, 's5·b.md': DONE }, 's4', 's5', 's9'), ['s4', 's9 (not found)'])
})

test('an old name counts by its ID line, a new name by its name whatever its ID line says', () => {
  assert.deepEqual(left({ 'old.md': `ID: T1\n${OPEN}`, 's5·b.md': `ID: T2\n${OPEN}` }, 'T1', 'T2'), ['T1', 'T2 (not found)'])
})

test('of two plans with one ID both must be closed, and a plan with no step yet is open', () => {
  assert.deepEqual(left({ 's4·a.md': DONE, 's4·b.md': OPEN, 's6·c.md': '# p\n' }, 's4', 's6'), ['s4', 's6'])
})

test('a file that only quotes an ID and has no box is no plan', () => {
  assert.deepEqual(left({ 'note.md': 'ID: T1\n' }, 'T1'), ['T1 (not found)'])
})

test('a bad argument ends on 2, a folder that is none on 1', () => {
  const dir = folder({ 's4·a.md': DONE })
  for (const args of [[], ['--dir', dir], ['--dir', dir, 'two words'], ['--dir', dir, '../x'], ['--dir', dir, ...Array.from({ length: 11 }, (_, i) => `s${i + 1}`)]]) assert.equal(run(...args).status, 2, args.join(' '))
  assert.equal(run('--dir', join(base, 'none', '.task'), 's4').status, 1)
  assert.equal(run('--dir', base, 's4').status, 1)
})
