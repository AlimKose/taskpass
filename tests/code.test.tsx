import { expect, test } from 'claude-code/testing'
import { CODE_COUNT, codeAt, codeIndex, inheritedCode, planCode, stemOf, titleOf, withCode } from '../src/title.ts'

const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'

test('31 characters, no look-alikes: 961 codes', async () => {
  expect(ALPHABET.length).toBe(31)
  for (const c of '01oli') expect(ALPHABET.includes(c)).toBe(false)
  expect(CODE_COUNT).toBe(961)
})

test('every index 1..961 maps to one code of two alphabet characters and back', async () => {
  const seen = new Set<string>()
  for (let n = 1; n <= CODE_COUNT; n++) {
    const code = codeAt(n)
    expect(code).not.toBeNull()
    expect(code!.length).toBe(2)
    expect(ALPHABET.includes(code![0]) && ALPHABET.includes(code![1])).toBe(true)
    expect(codeIndex(code!)).toBe(n)
    seen.add(code!)
  }
  expect(seen.size).toBe(CODE_COUNT)
})

test('neighbouring indexes differ in both characters', async () => {
  for (let n = 1; n < CODE_COUNT; n++) {
    const a = codeAt(n)!
    const b = codeAt(n + 1)!
    expect(a[0] !== b[0] && a[1] !== b[1]).toBe(true)
  }
})

test('an index out of its bounds gives no code; a string out of the alphabet gives no index', async () => {
  for (const n of [0, -1, CODE_COUNT + 1, 1.5, NaN, Infinity]) expect(codeAt(n)).toBeNull()
  for (const c of ['', 'a', 'abc', 'A1', 'o2', 'a0', 'l3', 'i4', '1a', 'a ', '; ', 'T9']) expect(codeIndex(c)).toBeNull()
})

test('a Code: line under the heading is the code', async () => {
  const code = codeAt(5)!
  expect(planCode(['# plan', '', `Code: ${code}`, '', 'Goal: x'].join('\n'))).toEqual({ code })
  expect(planCode(['# plan', '', `Code:   ${code}  `, '', 'ID: T7-Other'].join('\r\n'))).toEqual({ code })
})

test('an ID: T<n> line is read as T<n> whatever follows it; the Code: line goes first', async () => {
  expect(planCode('# p\n\nID: T234-Security\n')).toEqual({ code: 'T234' })
  expect(planCode('# p\n\nID: T93-Sales-Estimate-Server-Side 2026-12-02 (moved)\n')).toEqual({ code: 'T93' })
  expect(planCode('# p\n\nID: T9\n')).toEqual({ code: 'T9' })
  expect(planCode('# p\n\nID: T1; rm -rf /\n')).toEqual({ code: 'T1' })
  expect(planCode(`# p\n\nCode: ${codeAt(1)}\n\nID: T234-Security\n`)).toEqual({ code: codeAt(1) })
})

test('no Code: line and an ID: line with no T number: no code yet, taskpass may write one', async () => {
  expect(planCode('# p\n\nID: plan-repricer-improvement\n')).toBeNull()
  expect(planCode('# p\n\nID: Security\n')).toBeNull()
  expect(planCode('# p\n\ntext\n')).toBeNull()
  expect(planCode('')).toBeNull()
})

test('a Code: line below the head, inside a section or a handoff block, is not the code', async () => {
  const text = ['# p', '', 'Goal: x', '', '## Steps', '', `Code: ${codeAt(3)}`, ''].join('\n')
  expect(planCode(text)).toBeNull()
})

// out of bounds: the person fixes the line; it names no chat and taskpass writes nothing over it
for (const bad of ['Code: A1', 'Code: abc', 'Code: o2', 'Code: a0', 'Code: a', 'Code:', 'Code: a1; rm -rf', 'Code: $(x)']) {
  test(`an out-of-bounds line "${bad}" gives no code and blocks a new one`, async () => {
    const text = `# p\n\n${bad}\n\nID: T234-Security\n`
    expect(planCode(text)).toEqual({ bad: true })
    expect(withCode(text, codeAt(1)!)).toBeNull()
  })
}

for (const bad of ['ID: T0-Zero', 'ID: T1234567-Long', 'ID: T01-Lead']) {
  test(`a T number out of its bounds "${bad}" gives no code and blocks a new one`, async () => {
    const text = `# p\n\n${bad}\n`
    expect(planCode(text)).toEqual({ bad: true })
    expect(withCode(text, codeAt(1)!)).toBeNull()
  })
}

test('the Code: line is written once under the heading; the ID: line is left as it is', async () => {
  const code = codeAt(2)!
  const text = ['# plan', '', 'ID: plan-repricer-improvement', '', 'Goal: x', ''].join('\n')
  const out = withCode(text, code)!
  expect(out).toBe(['# plan', '', `Code: ${code}`, '', 'ID: plan-repricer-improvement', '', 'Goal: x', ''].join('\n'))
  expect(planCode(out)).toEqual({ code })
  expect(withCode(out, codeAt(3)!)).toBeNull()
})

test('CRLF is kept and a file with no heading gets the line on top', async () => {
  const code = codeAt(4)!
  expect(withCode(['# w', '', 'text', ''].join('\r\n'), code)).toBe(['# w', '', `Code: ${code}`, '', 'text', ''].join('\r\n'))
  expect(withCode('text\n', code)).toBe(`Code: ${code}\n\ntext\n`)
  // a heading alone, as a Write may leave it: the line goes under it
  expect(withCode('# plan', code)).toBe(`# plan\n\nCode: ${code}\n`)
})

test('a code out of the alphabet is never written; a file that already has a T code gets none', async () => {
  for (const c of ['A1', 'o2', 'abc', 'a\n', 'T9']) expect(withCode('# p\n\ntext\n', c)).toBeNull()
  expect(withCode('# p\n\nID: T234-Security\n', codeAt(1)!)).toBeNull()
})

test('the stem is the file name in lower case without .md and a trailing date, [a-z0-9-] only', async () => {
  expect(stemOf('w.md')).toBe('w')
  expect(stemOf('Seo Pages-2026-12-01.md')).toBe('seo-pages')
  expect(stemOf('security-audit_v2.1.md')).toBe('security-audit-v2-1')
  expect(stemOf('---.md')).toBe('task')
  expect(stemOf(`${'long-'.repeat(14)}x.md`)).toBe('long-long-long-long-long-long-long-long')
})

test('a title is <code>-<stem>-<n>, at most 48 characters, the stem giving way to a long T code', async () => {
  const long = `${'abcdefghij'.repeat(7)}.md`
  expect(titleOf('p7', 'w.md', 1)).toBe('p7-w-1')
  expect(titleOf('T93', 'sales-estimate-server-side-2026-12-02.md', 25)).toBe('T93-sales-estimate-server-side-25')
  expect(titleOf(null, 'w.md', 3)).toBe('w-3')
  for (const code of ['p7', 'T999999', null]) {
    const t = titleOf(code, long, 9999)!
    expect(t.length <= 48).toBe(true)
    expect(t.endsWith('-9999')).toBe(true)
  }
  expect(titleOf('p7', long, 9999)).toBe(`p7-${'abcdefghij'.repeat(4)}-9999`)
})

test('a title out of its bounds is none', async () => {
  for (const n of [0, -1, 10_000, 1.5, NaN]) expect(titleOf('p7', 'w.md', n)).toBeNull()
  for (const code of ['P7', 'o1', 'abc', 'T0', 'T1234567', 'p7; rm', '']) expect(titleOf(code, 'w.md', 1)).toBeNull()
})

test("a created file takes the bound plan's code: Code: for one of the 961, ID: for a T code, none over a code or a bad line", async () => {
  const code = codeAt(5)!
  expect(inheritedCode('# c\n\nbody\n', code)).toBe(`# c\n\nCode: ${code}\n\nbody\n`)
  expect(inheritedCode('# c', 'T9')).toBe('# c\n\nID: T9\n')
  expect(planCode(inheritedCode('# c\n', 'T123456')!)).toEqual({ code: 'T123456' })
  for (const c of ['T0', 'T1234567', 'T09', 'A1', 'o2', 'abc']) expect(inheritedCode('# c\n', c)).toBeNull()
  expect(inheritedCode(`# c\n\nCode: ${codeAt(9)}\n`, code)).toBeNull()
  expect(inheritedCode('# c\n\nCode: zz9\n', code)).toBeNull()
  expect(inheritedCode('# c\n\nID: T77-Old\n', code)).toBeNull()
})
