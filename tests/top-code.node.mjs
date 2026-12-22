// The reader of a folder's plan codes: which line counts, what it leaves out, and that it says so when it did not read all.
// scripts/top-code.mjs on real folders; run with node --test tests/top-code.node.mjs.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readCodes } from '../scripts/top-code.mjs'

const SCRIPT = fileURLToPath(new URL('../scripts/top-code.mjs', import.meta.url))
let base
let n = 0
before(() => (base = mkdtempSync(join(tmpdir(), 'top-code-'))))
after(() => rmSync(base, { recursive: true, force: true }))
function folder(files, name = '.task') {
  const dir = join(base, `p${n++}`, name)
  mkdirSync(dir, { recursive: true })
  for (const [f, text] of Object.entries(files)) writeFileSync(join(dir, f), text)
  return dir
}
const run = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' })

test('the Code: line of each head, once each, with either line ending', async () => {
  const dir = folder({ 'a.md': '# a\n\nCode: k7\n', 'b.md': '# b\r\n\r\nCode: p2\r\n\r\nx\r\n', 'c.md': '# c\n\nCode: k7\n', 'd.md': 'Code: z9\n\ntext\n' })
  assert.deepEqual(await readCodes({ dir }), ['k7', 'p2', 'z9'])
})

test('no code: a line in a section, a bad line, an old T id, another kind of file, a file name out of its bounds', async () => {
  const dir = folder({ 'a.md': '# a\n\n## Steps\nCode: k7\n', 'b.md': '# b\n\nCode: o1\n', 'c.md': '# c\n\nID: T93-x\n', 'd.txt': 'Code: k7\n', 'e f.md': 'Code: k7\n', 'g.md': '' })
  assert.deepEqual(await readCodes({ dir }), [])
})

test('only the head of a long file is read, and the next short one does not see its rest', async () => {
  const dir = folder({ 'a.md': `# a\n\nCode: k7\n${'x'.repeat(100_000)}\n`, 'b.md': '# b\n', 'c.md': `# c\n${'x'.repeat(9_000)}\nCode: p2\n` })
  assert.deepEqual(await readCodes({ dir }), ['k7'])
})

test('more files than are open at once: every code is found', async () => {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789'
  const all = Array.from({ length: 100 }, (_, i) => chars[Math.floor(i / 31)] + chars[i % 31])
  const dir = folder(Object.fromEntries(all.map((c, i) => [`p${i}.md`, `# p\n\nCode: ${c}\n${'x'.repeat(i % 7 === 0 ? 20_000 : i)}\n`])))
  assert.deepEqual(await readCodes({ dir }), [...all].sort())
})

test('past a cap it fails and names no code: a code missed would be given twice', async () => {
  const dir = folder({ 'a.md': 'Code: k7\n', 'b.md': 'Code: p2\n' })
  await assert.rejects(readCodes({ dir, maxNames: 1 }), /too many files/)
  await assert.rejects(readCodes({ dir, maxMs: -1 }), /out of time/)
})

test('a linked plan is not followed, nor a linked .task folder', async (t) => {
  const out = folder({ 'far.md': 'Code: k7\n' })
  const dir = folder({ 'a.md': 'Code: p2\n' })
  const linked = join(base, `p${n++}`)
  mkdirSync(linked)
  symlinkSync(out, join(linked, '.task'), 'junction')
  await assert.rejects(readCodes({ dir: join(linked, '.task') }), /not a .task folder/)
  try {
    symlinkSync(join(out, 'far.md'), join(dir, 'b.md'), 'file')
  } catch (e) {
    if (e.code !== 'EPERM') throw e
    return t.skip('this Windows account may not make a file link')
  }
  assert.deepEqual(await readCodes({ dir }), ['p2'])
})

test('as a program: one JSON line; exit 1 for no folder, 2 for a bad argument', async () => {
  const dir = folder({ 'a.md': 'Code: k7\n' })
  const r = run('--dir', dir)
  assert.deepEqual([r.status, r.stdout, r.stderr], [0, '["k7"]\n', ''])
  assert.equal(run('--dir', join(base, 'none', '.task')).status, 1)
  assert.equal(run('--dir', folder({}, 'tasks')).status, 1)
  for (const args of [[], ['--dir'], ['--dir', ''], ['--dir', 'x'.repeat(1_025)], ['--dir', dir, 'more'], ['--mine', dir]]) assert.equal(run(...args).status, 2)
})
