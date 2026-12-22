// Every path the plugin runs goes by the plugin's own root: https://code.claude.com/docs/en/plugins-reference names the variable.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { storeDir } from '../scripts/store-dir.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const hooks = JSON.parse(readFileSync(join(root, 'hooks/hooks.json'), 'utf8')).hooks

test('hooks.json runs each script in exec form by the plugin root, with a time limit', () => {
  assert.deepEqual(Object.keys(hooks).sort(), ['SessionStart', 'Stop', 'UserPromptSubmit'])
  for (const h of Object.values(hooks).flat().flatMap(g => g.hooks)) {
    assert.equal(h.type, 'command')
    assert.equal(h.command, 'node')
    assert.equal(h.args.length, 1)
    const file = /^\$\{CLAUDE_PLUGIN_ROOT\}\/(scripts\/[a-z-]+\.mjs)$/.exec(h.args[0])?.[1]
    assert.ok(file !== undefined && existsSync(join(root, file)), h.args[0])
    assert.ok(h.timeout >= 1 && h.timeout <= 10)
  }
})

test('no shipped code names a script under a home folder', () => {
  for (const dir of ['src', 'hooks', 'scripts'])
    for (const f of readdirSync(join(root, dir)).filter(f => !/\.test\.mjs$/.test(f)))
      assert.doesNotMatch(readFileSync(join(root, dir, f), 'utf8'), /~\/\.claude\/|[A-Z]:[\\/]Users[\\/]|\/home\/|\/Users\//, `${dir}/${f}`)
})

test('the store folder: its own variable, else the config folder Claude Code uses, else the default one', () => {
  assert.equal(storeDir({ TASKPASS_STORE_DIR: 'x', CLAUDE_CONFIG_DIR: 'y' }), 'x')
  assert.equal(storeDir({ CLAUDE_CONFIG_DIR: 'y' }), join('y', 'plugins', 'store'))
  assert.equal(storeDir({}), join(homedir(), '.claude', 'plugins', 'store'))
})
