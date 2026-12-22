// A chat's title and a plan's code, through the hooks.
import { expect, test } from 'claude-code/testing'
import { CODE_COUNT, codeAt } from '../src/title.ts'
import { block, bond, COUNT, DAY, engine, FIRST, LINE, NAMED, nl, NOW, prompt, renames, settle, start, stopWith, turn, unbound, world, write } from './world.ts'
import type { World } from './world.ts'

const SEQ = 'codeSeq:c:/repo/.task'
const OUT = 'codeOut:c:/repo/.task'
const headed = (rest: string) => ['# w', '', rest, ''].join(nl)

test('the first prompt that names a file gives the file a code and the chat its title', async ($, on) => {
  const w = world()
  engine(on, w)
  await start($, w)
  const r = await prompt($, NAMED)
  expect(r.sessionTitle).toBe(`${FIRST}-w-1`)
  expect(w.file.startsWith(`# w${nl}${nl}Code: ${FIRST}${nl}`)).toBe(true)
  expect(w.store[SEQ]).toBe(1)
  expect(w.store[COUNT]).toBe(1)
})

test('a chat is titled once, whatever it sends next', async ($, on) => {
  const w = world()
  engine(on, w)
  await start($, w)
  await prompt($, NAMED)
  const r = await prompt($, NAMED)
  expect(r.sessionTitle).toBeUndefined()
  expect(w.store[COUNT]).toBe(1)
})

test('a title already on the chat is kept and nothing is counted or written', async ($, on) => {
  const w = world()
  engine(on, w)
  await start($, w)
  const r = await prompt($, NAMED, 'my own name')
  expect(r.sessionTitle).toBeUndefined()
  expect(w.writes).toEqual([])
  expect(w.store[COUNT]).toBeUndefined()
  expect(w.store[SEQ]).toBeUndefined()
})

test('the next chat of a file takes the next number under the same code', async ($, on) => {
  const w = world()
  engine(on, w)
  await start($, w)
  await prompt($, NAMED)
  w.startedAt = 2
  await start($, w)
  const r = await prompt($, NAMED)
  expect(r.sessionTitle).toBe(`${FIRST}-w-2`)
  expect(w.file.split('Code: ').length).toBe(2)
  expect(w.store[SEQ]).toBe(1)
})

test('a code the file already holds is used as it stands', async ($, on) => {
  const w = world({ file: headed('Code: k7') })
  engine(on, w)
  await start($, w)
  const r = await prompt($, NAMED)
  expect(r.sessionTitle).toBe('k7-w-1')
  expect(w.writes).toEqual([])
  expect(w.store[SEQ]).toBeUndefined()
})

// the plan files of Measured: an old T id, one with text after it, and ID: lines with no T number
for (const [line, code] of [
  ['ID: T234-Security', 'T234'],
  ['ID: T67-Design-Grant-2026-12-02 (main plan: .task/boundary.md, box B05)', 'T67'],
  ['ID: T1; rm -rf', 'T1'],
  [`ID: T1-${'x'.repeat(40)}`, 'T1'],
]) {
  test(`an old id line "${line.slice(0, 24)}" titles with its T number and is left alone`, async ($, on) => {
    const w = world({ file: headed(line) })
    engine(on, w)
    await start($, w)
    expect((await prompt($, NAMED)).sessionTitle).toBe(`${code}-w-1`)
    expect(w.writes).toEqual([])
    expect(w.file).toBe(headed(line))
    expect(w.store[SEQ]).toBeUndefined()
  })
}

for (const line of ['ID: Plan-Price-Review-2026-11-22', 'ID: design-fee-card-2026-11-27 · Written by: an agent', 'ID: Security', 'ID:']) {
  test(`an id line with no T number "${line.slice(0, 24)}" gets a Code: line above it and a title`, async ($, on) => {
    const w = world({ file: headed(line) })
    engine(on, w)
    await start($, w)
    expect((await prompt($, NAMED)).sessionTitle).toBe(`${FIRST}-w-1`)
    expect(w.file).toBe(['# w', '', `Code: ${FIRST}`, '', line, ''].join(nl))
    expect(w.store[SEQ]).toBe(1)
  })
}

for (const bad of ['Code: A1', 'Code: o1', 'Code: abc', 'Code:', 'Code: a1; rm -rf', 'ID: T0-Zero', 'ID: T1234567-Long', 'ID: T01-Lead']) {
  test(`the line "${bad}" names no chat, is left alone and is said once`, async ($, on) => {
    const w = world({ file: headed(bad) })
    engine(on, w)
    await start($, w)
    const r = await prompt($, NAMED)
    expect(r.sessionTitle).toBeUndefined()
    expect(w.writes).toEqual([])
    expect(w.file).toBe(headed(bad))
    expect(w.store[COUNT]).toBeUndefined()
    expect(w.toasts.filter(t => t.includes('out of bounds'))).toEqual(['taskpass: the Code: or ID: line of w.md is out of bounds, no title'])
  })
}

test('without the counter the next code follows the highest code of the folder; T numbers do not count', async ($, on) => {
  const w = world({ files: { 'w.md': block('x', '-'), 'other.md': headed(`Code: ${codeAt(7)}`), 'old.md': headed('ID: T500-Old') } })
  engine(on, w)
  await start($, w)
  expect((await prompt($, NAMED)).sessionTitle).toBe(`${codeAt(8)}-w-1`)
  expect(w.store[SEQ]).toBe(8)
})

// a listing by $.fs took 7 to 26 s in the largest folder, and the newest 20 files need not hold the highest code
test('without the counter every plan file is asked, by one run of a program and no listing by $.fs', async ($, on) => {
  const many = Object.fromEntries(Array.from({ length: 25 }, (_, i) => [`p${i}.md`, headed(`Code: ${codeAt(i + 1)}${nl}${'newer '.repeat(9)}`)]))
  const w = world({ files: { 'w.md': block('x', '-'), 'oldest.md': headed(`Code: ${codeAt(40)}`), ...many } })
  engine(on, w)
  await start($, w)
  expect((await prompt($, NAMED)).sessionTitle).toBe(`${codeAt(41)}-w-1`)
  expect(w.codesOf).toEqual(['C:/repo/.task'])
  expect(w.lists).toBeUndefined()
})

const BAD_CODES: [string, World['codes']][] = [
  ['fails', { exitCode: 1, stdout: '' }],
  ['is not there or runs out of time', 'throws'],
  ['prints no list', { exitCode: 0, stdout: '{"a":1}' }],
  ['prints no JSON', { exitCode: 0, stdout: 'x' }],
  ['names a code out of its bounds', { exitCode: 0, stdout: '["k7","o1"]' }],
  ['prints more than it can', { exitCode: 0, stdout: `["k7"${' '.repeat(20_000)}]` }],
]
for (const [name, codes] of BAD_CODES) test(`the reader of the codes ${name}: no code is guessed, the title is the name alone and the next chat asks again`, async ($, on) => {
  const w = world({ files: { 'w.md': block('x', '-'), 'other.md': headed(`Code: ${codeAt(7)}`) }, codes })
  engine(on, w)
  await start($, w)
  expect((await prompt($, NAMED)).sessionTitle).toBe('w-1')
  expect([w.writes, w.store[SEQ], w.store[OUT], w.lists]).toEqual([[], undefined, undefined, undefined])
  w.codes = undefined
  w.startedAt = 2
  await start($, w)
  expect((await prompt($, NAMED)).sessionTitle).toBe(`${codeAt(8)}-w-2`)
})

test('with the counter the files are not asked: the next code follows the store', async ($, on) => {
  const w = world({ files: { 'w.md': block('x', '-'), 'other.md': headed(`Code: ${codeAt(70)}`) } })
  w.store[SEQ] = 50
  engine(on, w)
  await start($, w)
  expect((await prompt($, NAMED)).sessionTitle).toBe(`${codeAt(51)}-w-1`)
  expect(w.codesOf).toBeUndefined()
  expect(w.store[SEQ]).toBe(51)
})

for (const held of [-1, 962, 1.5, 'x', null]) {
  test(`a counter out of its bounds (${String(held)}) falls back to the files`, async ($, on) => {
    const w = world({ files: { 'w.md': block('x', '-'), 'other.md': headed(`Code: ${codeAt(7)}`) } })
    w.store[SEQ] = held
    engine(on, w)
    await start($, w)
    expect((await prompt($, NAMED)).sessionTitle).toBe(`${codeAt(8)}-w-1`)
    expect(w.store[SEQ]).toBe(8)
  })
}

test('past the 961st code: the title carries the stem alone, nothing is written, one toast a day', async ($, on) => {
  const w = world()
  w.store[SEQ] = 961
  engine(on, w)
  await start($, w)
  expect((await prompt($, NAMED)).sessionTitle).toBe('w-1')
  expect(w.writes).toEqual([])
  expect(w.store[SEQ]).toBe(961)
  const used = () => w.toasts.filter(t => t.includes('plan codes'))
  expect(used()).toEqual(['taskpass: all 961 plan codes of this project are used, titles carry the file name alone'])
  expect(w.store[OUT]).toBe(DAY)
  w.startedAt = 2
  await start($, w)
  expect((await prompt($, NAMED)).sessionTitle).toBe('w-2')
  expect(used().length).toBe(1)
  w.now += 86_400_000
  w.startedAt = 3
  await start($, w)
  expect((await prompt($, NAMED)).sessionTitle).toBe('w-3')
  expect(used().length).toBe(2)
})

test('the last code of the files without a counter is exhaustion too', async ($, on) => {
  const w = world({ files: { 'w.md': block('x', '-'), 'other.md': headed(`Code: ${codeAt(CODE_COUNT)}`) } })
  engine(on, w)
  await start($, w)
  expect((await prompt($, NAMED)).sessionTitle).toBe('w-1')
  expect(w.writes).toEqual([])
  expect(w.store[SEQ]).toBeUndefined()
})

test('a bound file of 2 MB or more names no chat and gets no code', async ($, on) => {
  const w = world({ size: 2_000_000 })
  engine(on, w)
  await start($, w)
  expect((await prompt($, NAMED)).sessionTitle).toBeUndefined()
  expect(w.writes).toEqual([])
  expect(w.store[SEQ]).toBeUndefined()
})

test('a prompt that names no file titles nothing', async ($, on) => {
  const w = world()
  w.session = 'fresh'
  engine(on, w)
  await start($, w)
  const r = await prompt($, 'look at .task/a.md and .task/b.md')
  expect(r.sessionTitle).toBeUndefined()
  expect(w.writes).toEqual([])
})

test('the code goes in with the line ending the file uses', async ($, on) => {
  const crlf = String.fromCharCode(13, 10)
  const w = world({ file: ['# w', '', 'text', ''].join(crlf) })
  engine(on, w)
  await start($, w)
  await prompt($, NAMED)
  expect(w.file).toBe(['# w', '', `Code: ${FIRST}`, '', 'text', ''].join(crlf))
})

test('a file name becomes the stem of the title, within bounds', async ($, on) => {
  const w = world({ fileName: 'security-audit_v2.1.md', files: { 'security-audit_v2.1.md': block('x', '-') } })
  engine(on, w)
  await start($, w)
  expect((await prompt($, 'continue from .task/security-audit_v2.1.md')).sessionTitle).toBe(`${FIRST}-security-audit-v2-1-1`)
})

test('a hand-over names the new chat before its goal starts', async ($, on) => {
  const w = world()
  w.store.handover = { cwd: w.cwd, at: NOW - 1_000, text: NAMED, goal: 'g', file: 'w.md' }
  w.startedAt = NOW
  engine(on, w)
  await start($, w)
  await settle()
  expect(w.goals).toEqual([`rename: ${FIRST}-w-1`, 'goal: g'])
  expect(await prompt($, NAMED).then((r: any) => r.sessionTitle)).toBeUndefined()
  expect(w.store[COUNT]).toBe(1)
})

test('a hand-over without a goal names the chat and still submits', async ($, on) => {
  const w = world()
  w.store.handover = { cwd: w.cwd, at: NOW - 1_000, text: NAMED, goal: null, file: 'w.md' }
  w.startedAt = NOW
  engine(on, w)
  await start($, w)
  expect(w.goals).toEqual([`rename: ${FIRST}-w-1`])
  expect(w.submitted).toEqual([NAMED])
})

test('a date that ends the file name stays out of the chat title', async ($, on) => {
  const w = world({ files: { 'seo-pages-2026-12-01.md': '# seo' } })
  delete w.store['bond:s1']
  engine(on, w)
  await start($, w)
  expect((await prompt($, 'continue from .task/seo-pages-2026-12-01.md')).sessionTitle).toBe(`${FIRST}-seo-pages-1`)
  expect(w.files!['seo-pages-2026-12-01.md']).toContain(`Code: ${FIRST}`)
})

test("a chat's own Write or Edit of a plan titles it", async ($, on) => {
  const w = unbound()
  engine(on, w)
  await start($, w)
  await write($, 'C:/repo/.task/plan.md')
  expect(bond(w)).toBe('plan.md')
  // the host refuses a command from a tool.call hook: the rename waits for the turn end
  expect(renames(w)).toEqual([])
  expect(w.toasts).toEqual([])
  await $.turn.complete(turn)
  await settle()
  expect(renames(w)).toEqual([`rename: ${FIRST}-plan-1`])
  expect(w.files!['plan.md']).toBe(`# plan${nl}${nl}Code: ${FIRST}${nl}`)
})

test("a chat's own handoff-write call titles it; a subagent's does not", async ($, on) => {
  const w = unbound()
  engine(on, w)
  await start($, w)
  await $.tool.call({ tool: 'Bash', command: "printf 'Where: x' | node ~/.claude/handoff-write.mjs .task/w.md", agentId: 'a1' } as any)
  await $.turn.complete(turn)
  await settle()
  expect(renames(w)).toEqual([])
  await $.tool.call({ tool: 'Bash', command: "printf 'Where: x' | node ~/.claude/handoff-write.mjs .task/w.md --commit 'm' .task/w.md" })
  await $.turn.complete(turn)
  await settle()
  expect(bond(w)).toBe('w.md')
  expect(renames(w)).toEqual([`rename: ${FIRST}-w-1`])
})

test('a /goal that names a plan titles the chat before the goal runs', async ($, on) => {
  const w = unbound()
  engine(on, w)
  await start($, w)
  await $.command.run({ command: 'goal', args: 'all steps done (continue from .task/w.md)' })
  await settle()
  expect(bond(w)).toBe('w.md')
  expect(renames(w)).toEqual([`rename: ${FIRST}-w-1`])
})

test('a typed prompt that names a plan is titled through UserPromptSubmit alone: no /rename beside it, one chat counted', async ($, on) => {
  const w = unbound()
  engine(on, w)
  await start($, w)
  await $.prompt.submit({ text: NAMED, origin: { kind: 'composer' } } as any)
  const r = await prompt($, NAMED)
  await settle()
  expect(r.sessionTitle).toBe(`${FIRST}-w-1`)
  expect(renames(w)).toEqual([])
  expect(w.store[COUNT]).toBe(1)
})

test('two binds in one turn count one chat and write one title', async ($, on) => {
  const w = unbound()
  engine(on, w)
  await start($, w)
  await Promise.all([write($, 'C:/repo/.task/w.md'), $.command.run({ command: 'goal', args: 'continue from .task/w.md' })])
  await settle()
  await $.turn.complete(turn)
  await settle()
  expect(renames(w).length).toBe(1)
  expect(w.store[COUNT]).toBe(1)
})

test("a person's title is never written over: one on the prompt, a /rename, a resumed chat's", async ($, on) => {
  const w = unbound()
  engine(on, w)
  await start($, w)
  await prompt($, 'fix the login bug', 'login fix')
  await write($, 'C:/repo/.task/w.md')
  await stopWith($, `Done.${nl}${LINE}${nl}`)
  await $.turn.complete(turn)
  await settle()
  expect(bond(w)).toBe('w.md')
  expect(renames(w)).toEqual([])

  w.startedAt = 2
  w.session = 's2'
  await start($, w)
  await $.command.run({ command: 'rename', args: 'my plan' })
  await write($, 'C:/repo/.task/plan.md')
  await $.turn.complete(turn)
  await settle()
  expect((w.store['bond:s2'] as { file: string }).file).toBe('plan.md')
  expect(w.goals).toEqual(['rename: my plan'])

  w.startedAt = 3
  w.session = 's3'
  await start($, w)
  await $.classic.SessionStart({ hook_event_name: 'SessionStart', source: 'resume', session_id: 's3', transcript_path: 't', cwd: 'C:/repo', session_title: 'old work' })
  await $.tool.call({ tool: 'Bash', command: "printf 'Where: x' | node ~/.claude/handoff-write.mjs .task/w.md" })
  await $.turn.complete(turn)
  await settle()
  expect((w.store['bond:s3'] as { file: string }).file).toBe('w.md')
  expect(w.goals).toEqual(['rename: my plan'])
  expect(w.store[COUNT]).toBeUndefined()
  expect(w.writes).toEqual([])
})

test('a title a bind made with no turn end after it goes with the next prompt, once', async ($, on) => {
  const w = unbound()
  engine(on, w)
  await start($, w)
  await write($, 'C:/repo/.task/plan.md')
  expect((await prompt($, 'next')).sessionTitle).toBe(`${FIRST}-plan-1`)
  await $.turn.complete(turn)
  await settle()
  expect(renames(w)).toEqual([])
  expect(w.store['chatCount:c:/repo/.task#plan.md']).toBe(1)
})

test("a title due for another chat is neither written here nor dropped", async ($, on) => {
  const w = unbound()
  engine(on, w)
  await start($, w)
  await write($, 'C:/repo/.task/plan.md')
  w.startedAt = 2
  w.session = 's2'
  await start($, w)
  await $.turn.complete(turn)
  await settle()
  expect(renames(w)).toEqual([])
  w.startedAt = 1
  w.session = 's1'
  await $.turn.complete(turn)
  await settle()
  expect(renames(w)).toEqual([`rename: ${FIRST}-plan-1`])
})

// a .task file a bound chat creates takes the bound plan's code (decision "Group")
const written = (w: World) => {
  const seen: Record<string, string> = {}
  w.tool = (e: any) => {
    if (e.tool === 'Write') {
      const name = String(e.file_path).split('/').pop()!
      seen[e.file_path] = e.content
      if (String(e.file_path).startsWith('C:/repo/.task/')) w.files![name] = e.content
    }
    return { result: {} }
  }
  return seen
}

test("a .task file a bound chat's Write creates takes the bound plan's code in what the Write writes; an old file, its own code, another folder do not", async ($, on) => {
  const w = world({ files: { 'w.md': block('a', '-'), 'other.md': headed(`Code: ${codeAt(7)}`), 'kept.md': '# kept' } })
  const seen = written(w)
  engine(on, w)
  await start($, w)
  await write($, 'C:/repo/.task/child.md', { content: `# child${nl}${nl}body${nl}` })
  // the bound plan gets its own code first, the next of the folder, and the child the same one
  expect(w.files!['w.md']).toContain(`Code: ${codeAt(8)}`)
  expect(seen['C:/repo/.task/child.md']).toBe(`# child${nl}${nl}Code: ${codeAt(8)}${nl}${nl}body${nl}`)
  expect(bond(w)).toBe('w.md')
  // a subagent of the chat is the chat's work too
  await write($, 'C:/repo/.task/sub.md', { content: '# sub', agentId: 'a1' })
  expect(seen['C:/repo/.task/sub.md']).toBe(`# sub${nl}${nl}Code: ${codeAt(8)}${nl}`)
  await write($, 'C:/repo/.task/kept.md', { content: '# kept again' })
  await write($, 'C:/repo/.task/own.md', { content: `# own${nl}${nl}Code: ${codeAt(20)}${nl}` })
  await write($, 'C:/repo/.task/handoff-archive.md', { content: '# a' })
  await write($, 'C:/other/.task/far.md', { content: '# far' })
  await write($, 'C:/repo/.task/w.md', { content: '# w' })
  expect(seen['C:/repo/.task/kept.md']).toBe('# kept again')
  expect(seen['C:/repo/.task/own.md']).toBe(`# own${nl}${nl}Code: ${codeAt(20)}${nl}`)
  expect(seen['C:/repo/.task/handoff-archive.md']).toBe('# a')
  expect(seen['C:/other/.task/far.md']).toBe('# far')
  expect(seen['C:/repo/.task/w.md']).toBe('# w')
  // content at its bound of 2,000,000 units goes as written
  const big = `# big${nl}${'x'.repeat(2_000_000 - 6)}`
  await write($, 'C:/repo/.task/big.md', { content: big })
  expect(seen['C:/repo/.task/big.md']).toBe(big)
  // one new code in all: the bound plan's
  expect(w.store[SEQ]).toBe(8)
})

test("a bound plan's T code goes into the new file as its ID: line", async ($, on) => {
  const w = world({ files: { 'old.md': headed('ID: T500-Old') }, store: { ...world().store, 'bond:s1': { file: 'old.md', at: 0 } } })
  const seen = written(w)
  engine(on, w)
  await start($, w)
  await write($, 'C:/repo/.task/part.md', { content: `# part${nl}` })
  expect(seen['C:/repo/.task/part.md']).toBe(`# part${nl}${nl}ID: T500${nl}`)
  expect(w.files!['old.md']).toBe(headed('ID: T500-Old'))
})

test("an unbound chat's new file takes a code of its own, by Write or by taskpass from a line; the note asks for at most 20 characters", async ($, on) => {
  const w = unbound({ files: { 'w.md': block('a', '-'), 'other.md': headed(`Code: ${codeAt(7)}`) } })
  const seen = written(w)
  engine(on, w)
  await start($, w)
  await write($, 'C:/repo/.task/fresh.md', { content: `# fresh${nl}` })
  // the Write goes through as written; the bind it makes gives the file the folder's next code
  expect(seen['C:/repo/.task/fresh.md']).toBe(`# fresh${nl}`)
  expect(w.files!['fresh.md']).toBe(`# fresh${nl}${nl}Code: ${codeAt(8)}${nl}`)
  delete w.store['bond:s1']
  w.startedAt = 2
  const over: any = await prompt($, 'next')
  expect(over.additionalContext[0]).toContain('at most 20 characters')
  await stopWith($, LINE.replace('w.md', 'reply.md'))
  expect(w.files!['reply.md']).toBe(`# reply${nl}${nl}Code: ${codeAt(9)}${nl}`)
})
