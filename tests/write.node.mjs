// Not a plugin test (hooks modules may not import node:*): run with node --test tests/write.node.mjs. handoff-write.mjs refuses
// to write while an Order line and the open boxes' order disagree. Each run is a real process in a throwaway folder,
// a git repo unless the test says none.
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

function run(plan, { repo = true, args = [] } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'handoff-write-'))
  try {
    if (repo) spawnSync('git', ['init', '-q'], { cwd: root })
    mkdirSync(join(root, '.task'))
    const file = join(root, '.task', 'w.md')
    writeFileSync(file, plan)
    const r = spawnSync('node', [WRITER, '.task/w.md', ...args], { cwd: root, input: BODY, encoding: 'utf8', env: { ...process.env, GIT_CEILING_DIRECTORIES: tmpdir() } })
    return { code: r.status, out: r.stdout, err: r.stderr, after: readFileSync(file, 'utf8'), archive: existsSync(join(root, '.task', 'handoff-archive.md')) }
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

test('in a folder with no git repo the block is written, and an older one goes to the archive', () => {
  const r = run('# w\n\n- [ ] 1. a\n\n## HANDOFF 2026-12-01T10:00Z · abc1234\nWhere: old\nNext: old\n', { repo: false, args: ['--supersede'] })
  assert.equal(r.err, '')
  assert.equal(r.code, 0)
  assert.match(r.after, /\n## HANDOFF \S+Z · no-commit\nWhere: a\nNext: b\n/)
  assert.doesNotMatch(r.after, /Where: old/)
  assert.equal(r.archive, true)
  assert.match(r.out, / → \.task\/w\.md \(archive \+1\) · commit -/)
})

test('--commit with no git repo is refused in one line, nothing is written', () => {
  const plan = '# w\n\n- [ ] 1. a\n'
  const r = run(plan, { repo: false, args: ['--commit', 'x'] })
  assert.equal(r.code, 1)
  assert.match(r.err, /^handoff-write: --commit needs a git repo: .*not a git repository[^\n]*\n$/)
  assert.equal(r.after, plan)
  assert.equal(r.archive, false)
})
