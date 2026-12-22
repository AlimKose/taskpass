// A state value named in several files is declared in each (the plugin scan reads only consts of the same file): every
// declaration of one key must be the same line, else two files start the value differently.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'

const root = new URL('../', import.meta.url)
const files = ['hooks/register.tsx', ...readdirSync(new URL('src/', root)).filter(f => /\.tsx?$/.test(f)).map(f => `src/${f}`)]

test('every declaration of one state key is the same line', () => {
  const seen = new Map()
  for (const file of files) {
    const text = readFileSync(new URL(file, root), 'utf8')
    for (const [line, key] of text.matchAll(/^(?:export )?const \w+(?:: [^=]+)? = atom\(\{ plugin: 'taskpass', key: '(\w+)' \}.*$/gm)) {
      const first = seen.get(key) ?? { file, line }
      seen.set(key, first)
      assert.equal(line, first.line, `${key}: ${file} and ${first.file}`)
    }
    assert.equal((text.match(/\batom\(\{/g) ?? []).length, (text.match(/^(?:export )?const .* = atom\(\{ plugin: 'taskpass', key: '\w+' \}/gm) ?? []).length, file)
  }
  assert.ok(seen.size >= 20, `${seen.size} keys found`)
})
