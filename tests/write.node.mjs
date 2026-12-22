// Not a plugin test (hooks modules may not import node:*): run with node --test tests/write.node.mjs. handoff-write.mjs refuses
// to write while an Order line and the open boxes' order disagree. Each run is a real process in a throwaway git repo.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const WRITER = resolve(fileURLToPath(new URL('.', import.meta.url)), '../scripts/handoff-write.mjs')
const BODY = 'Where: a\nNext: b\nPitfall: -\nOpen question: -\n'
const DRIFT = ['# w', '', 'Order: P1.5, P1.4', '', '- [ ] P1.4 d', '- [ ] P1.5 e', ''].join('\n')

function run(plan) {
  const root = mkdtempSync(join(tmpdir(), 'handoff-write-'))
  try {
    spawnSync('git', ['init', '-q'], { cwd: root })
    mkdirSync(join(root, '.task'))
    const file = join(root, '.task', 'w.md')
    writeFileSync(file, plan)
    const r = spawnSync('node', [WRITER, '.task/w.md'], { cwd: root, input: BODY, encoding: 'utf8' })
    return { code: r.status, err: r.stderr, after: readFileSync(file, 'utf8'), archive: existsSync(join(root, '.task', 'handoff-archive.md')) }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

test('handoff-write refuses a plan whose order line and boxes disagree: exit 1, the warning names the pair, nothing is written', () => {
  const r = run(DRIFT)
  assert.equal(r.code, 1)
  assert.match(r.err, /plan order drift in w\.md: P1\.4 before P1\.5/)
  assert.equal(r.after, DRIFT)
  assert.equal(r.archive, false)
})

test('handoff-write writes the block once the box is moved', () => {
  const r = run(DRIFT.replace('- [ ] P1.4 d\n- [ ] P1.5 e', '- [ ] P1.5 e\n- [ ] P1.4 d'))
  assert.equal(r.err, '')
  assert.equal(r.code, 0)
  assert.match(r.after, /## HANDOFF /)
})
