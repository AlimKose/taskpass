// patch-font.mjs on a made-up extension folder: what it writes, a second run, --undo, and no extension at all. And the option
// that runs it, with the plugin's other options, starts neutral.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const run = (...args) => spawnSync('node', [join(root, 'patch-font.mjs'), ...args], { encoding: 'utf8' })
const CSS = '.root_AbCd12{color:var(--app-primary-foreground);overflow-wrap:break-word;min-width:0}\n.button_AbCd12{white-space:nowrap}\n.buttonDim_AbCd12{white-space:nowrap}\n'
const JS = 'function a(e){return e?.kind==="plugin"?`Prompt from ${e.name}`:""}'

test('font patch: writes its rules once, --undo gives the files back byte for byte', () => {
  const dir = mkdtempSync(join(tmpdir(), 'font patch '))
  try {
    const web = join(dir, 'anthropic.claude-code-9.9.9', 'webview')
    mkdirSync(web, { recursive: true })
    writeFileSync(join(web, 'index.css'), CSS)
    writeFileSync(join(web, 'index.js'), JS)
    const read = f => readFileSync(join(web, f), 'utf8')
    assert.equal(run('--dir', dir).status, 0)
    const once = [read('index.css'), read('index.js')]
    assert.match(once[0], /taskpass font/)
    assert.match(once[1], /e\.name!=="taskpass"/)
    assert.equal(run('--dir', dir).status, 0)
    assert.deepEqual([read('index.css'), read('index.js')], once)
    assert.equal(run('--dir', dir, '--undo').status, 0)
    assert.deepEqual([read('index.css'), read('index.js')], [CSS, JS])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('font patch: no VS Code folder is one plain line and exit 1', () => {
  const r = run('--dir', join(tmpdir(), 'no such folder here'))
  assert.equal(r.status, 1)
  assert.equal(r.stderr.trim(), 'no Claude Code extension found')
})

test('the options start neutral: one sign for a question and one for the person, the font patch off', () => {
  const { userConfig } = JSON.parse(readFileSync(join(root, '.claude-plugin/plugin.json'), 'utf8'))
  assert.deepEqual(Object.fromEntries(Object.entries(userConfig).map(([k, v]) => [k, v.default])), { question_mark: '❗', person_mark: '❓', font_patch: false })
})
