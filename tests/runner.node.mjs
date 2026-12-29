// tools/test-parallel.mjs on a made-up plugin: a test may take longer than the 5 s of the kit, and one that hangs still fails.
// Needs `claude` on the PATH and is skipped without it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const skip = spawnSync('claude --version', { shell: true }).status === 0 ? false : 'no claude on the PATH'
const KIT = "import { expect, test } from 'claude-code/testing'\n"

test('the runner gives a test more than 5 s, keeps its options and its own limit, and fails one that hangs', { skip }, () => {
  const dir = mkdtempSync(join(realpathSync.native(tmpdir()), 'runner-'))
  try {
    for (const d of ['.claude-plugin', 'hooks', 'tests', 'tools']) mkdirSync(join(dir, d))
    cpSync(join(root, 'tools', 'test-parallel.mjs'), join(dir, 'tools', 'test-parallel.mjs'))
    writeFileSync(join(dir, '.claude-plugin', 'plugin.json'), JSON.stringify({ name: 'made-up', version: '0.1.0', description: 'made up' }))
    writeFileSync(join(dir, 'hooks', 'hooks.json'), JSON.stringify({ modules: ['./register.ts'] }))
    writeFileSync(join(dir, 'hooks', 'register.ts'), 'export const register = () => {}\n')
    const put = (name, body) => writeFileSync(join(dir, 'tests', `${name}.test.ts`), KIT + body)
    const wait = ms => `async () => { await new Promise(r => setTimeout(r, ${ms})); expect(1).toBe(1) }`
    put('slow', `test('slow', ${wait(6000)})\n`)
    put('options', `test('options', { plugins: [] }, ${wait(6000)})\n`)
    put('own', `test('own', { timeoutMs: 1000 }, ${wait(3000)})\n`)
    put('hang', "test('hang', () => new Promise(() => {}))\n")
    const r = spawnSync('node', [join(dir, 'tools', 'test-parallel.mjs')], { encoding: 'utf8', timeout: 110_000 })
    assert.match(r.stdout, /^slow\.test\.ts: 1 pass, 0 fail, exit 0/m, r.stdout + r.stderr)
    assert.match(r.stdout, /^options\.test\.ts: 1 pass, 0 fail, exit 0/m)
    assert.match(r.stdout, /^own\.test\.ts \(rerun alone, 1 timed out before\): 0 pass, 1 fail/m)
    assert.match(r.stdout, /timed out after 1000 ms/)
    assert.match(r.stdout, /^hang\.test\.ts \(rerun alone, 1 timed out before\): 0 pass, 1 fail/m)
    assert.match(r.stdout, /timed out after 15000 ms/)
    assert.equal(r.status, 1)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
