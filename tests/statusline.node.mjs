// The status line script as Claude Code runs it: JSON on stdin, one line out. A real process, its own temp folder.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const LINE = fileURLToPath(new URL('../scripts/statusline.mjs', import.meta.url))

test('the status line: context share, age of the newest block, running tasks; broken input still prints a line', () => {
  const root = mkdtempSync(join(tmpdir(), 'status line '))
  try {
    mkdirSync(join(root, '.task'))
    // scripts/guard.mjs stateDir: this user's own folder, and off Windows only with no rights for others
    const state = join(root, process.platform === 'win32' ? 'taskpass-state' : `taskpass-state-${process.getuid()}`)
    mkdirSync(state, { mode: 0o700 })
    const at = new Date(Date.now() - 2 * 3_600_000).toISOString().slice(0, 16)
    writeFileSync(join(root, '.task', 'w.md'), `# w\n\n## HANDOFF ${at}Z · abc\nWhere: a\nNext: b\n`)
    writeFileSync(join(state, 's1.bg.json'), '{"bg":0}')
    const run = input => {
      const r = spawnSync('node', [LINE], { cwd: root, input, encoding: 'utf8', env: { ...process.env, TMP: root, TEMP: root, TMPDIR: root } })
      assert.equal(r.status, 0)
      return r.stdout.trim()
    }
    assert.match(run(JSON.stringify({ session_id: 's1', workspace: { current_dir: root }, context_window: { used_percentage: 41.6 } })), /^ctx 42% · handoff 2h(?: 1m)? · bg 0$/)
    assert.match(run('not json'), /^ctx - · handoff 2h/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
