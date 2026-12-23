// patch-font.mjs on a made-up extension folder: what it writes, a second run, --undo, and no extension at all. And the option
// that runs it, with the plugin's other options, starts neutral.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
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
    // a lit button (Auto, New chat) has no fill and blue text, the ticked Accept green, the line over the row is hidden
    assert.match(once[0], /\.button_AbCd12\{background:none!important;[^}]*color:#3794FF!important\}/)
    assert.match(once[0], /\.button_AbCd12\[data-press-key="accept"\]\{color:#2E9E44!important\}/)
    assert.match(once[0], /\[aria-label="From the taskpass plugin"\][^\n]*display:none/)
    // the label is empty for this plugin and stays for any other
    const label = Function(`${once[1]};return a`)()
    assert.deepEqual([label({ kind: 'plugin', name: 'taskpass' }), label({ kind: 'plugin', name: 'other' })], ['', 'Prompt from other'])
    assert.equal(run('--dir', dir).status, 0)
    assert.deepEqual([read('index.css'), read('index.js')], once)
    assert.equal(run('--dir', dir, '--undo').status, 0)
    assert.deepEqual([read('index.css'), read('index.js')], [CSS, JS])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('font patch: a file 0.2.0 patched gets the new rules, and --undo still gives the untouched one', () => {
  const dir = mkdtempSync(join(tmpdir(), 'font patch '))
  try {
    const web = join(dir, 'anthropic.claude-code-9.9.9', 'webview')
    mkdirSync(web, { recursive: true })
    writeFileSync(join(web, 'index.css'), `${CSS}/* taskpass name */.old{}\n/* taskpass style */.root_AbCd12 .button_AbCd12{background:none;color:#3794FF}\n`)
    writeFileSync(join(web, 'index.css.taskpass-bak'), CSS)
    writeFileSync(join(web, 'index.js'), JS.replace('"plugin"?', '"plugin"&&e.name!=="taskpass"?'))
    writeFileSync(join(web, 'index.js.taskpass-bak'), JS)
    assert.equal(run('--dir', dir).status, 0)
    const css = readFileSync(join(web, 'index.css'), 'utf8')
    assert.doesNotMatch(css, /background:none;|\.old/)
    assert.equal(css.split('/* taskpass name */').length, 2)
    assert.match(readFileSync(join(web, 'index.js'), 'utf8'), /"plugin"\?e\.name==="taskpass"\?""/)
    assert.equal(run('--dir', dir, '--undo').status, 0)
    assert.deepEqual(['index.css', 'index.js'].map(f => readFileSync(join(web, f), 'utf8')), [CSS, JS])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// VS Code opens every chat of a window at once after an update, and each starts the script
test('font patch: eight at once leave one whole patched file and a copy of the untouched one', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'font patch '))
  try {
    const web = join(dir, 'anthropic.claude-code-9.9.9', 'webview')
    mkdirSync(web, { recursive: true })
    const big = `${CSS}${'.x{color:red}\n'.repeat(60_000)}`
    writeFileSync(join(web, 'index.css'), big)
    writeFileSync(join(web, 'index.js'), JS)
    const codes = await Promise.all(Array.from({ length: 8 }, () => new Promise(res => spawn('node', [join(root, 'patch-font.mjs'), '--dir', dir]).on('close', res))))
    assert.deepEqual(codes, Array(8).fill(0))
    const css = readFileSync(join(web, 'index.css'), 'utf8')
    assert.equal(css.split('/* taskpass font */').length, 2)
    assert.ok(css.startsWith(big))
    assert.equal(readFileSync(join(web, 'index.css.taskpass-bak'), 'utf8'), big)
    assert.deepEqual(readdirSync(web).sort(), ['index.css', 'index.css.taskpass-bak', 'index.js', 'index.js.taskpass-bak'])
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
