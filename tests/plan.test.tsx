// A plan made in the main chat and run by Auto: what Claude is told, and that the file's order is the order that runs.
import { expect, test } from 'claude-code/testing'
import { blockSection } from '../src/handoff.ts'
import { OLD_STEP } from '../src/legacy.mjs'
import { aheadOf } from '../src/plan.ts'
import { AUTO, autoWorld, block, drain, engine, nl, PROJECT, runWorld, said, sent, settle, slot, start, turn, typedPrompt, world, write } from './world.ts'

const MODE_ON = 'taskpass is on in this chat'
const context = async ($: any, text: string): Promise<string[]> => ((await typedPrompt($, text)) as any).additionalContext ?? []

test('the section tells how a plan is made, its order, both signs, the suggestion and the next-step line, in 4,500 characters', () => {
  const text = blockSection('❗', '❓').text
  expect(text.length).toBeLessThanOrEqual(4_500)
  for (const part of [
    '`Goal:`',
    '`## Steps`',
    '`- [ ]`',
    'A plan accepted in plan mode',
    'only when the person asks',
    'Box order is run order',
    'move its box up',
    '`❗ [reversible] <question> Suggestion: <answer>, because <reason>`',
    '`❓ [person]',
    '`➡️ Next step: <job> — <first command or file>`',
    '(on hold: <reason>)',
    '`## Findings`',
  ])
    expect([part, text.includes(part)]).toEqual([part, true])
  // the text is one for every chat and in English, but for the signs
  expect(/[çğıöşüÇĞİÖŞÜ]/.test(text)).toBe(false)
  expect(blockSection('Q:', '??').text).toContain('`Q: [reversible]')
  expect(blockSection('Q:', '??').text).toContain('`?? [person]')
})

test('a chat with no plan is told once that taskpass is on; with the mode Off nothing is said', async ($, on) => {
  const w = world({ files: {} })
  delete w.store['bond:s1']
  w.store[PROJECT] = { mode: 'all', threshold: 250_000, renew: 'tab', at: 1 }
  engine(on, w)
  await start($, w)
  const first = await context($, 'build the login page')
  expect(first.length).toBe(1)
  expect(first[0]).toContain(MODE_ON)
  expect(await context($, 'and the tests')).toEqual([])
})

test('turned off after the note, the chat hears that once', async ($, on) => {
  const w = world({ files: {} })
  delete w.store['bond:s1']
  w.store[PROJECT] = { mode: 'all', threshold: 250_000, renew: 'tab', at: 1 }
  engine(on, w)
  await start($, w)
  await context($, 'build the login page')
  w.store['chatSettings:s1'] = { mode: 'off', threshold: 250_000, renew: 'tab', at: 2 }
  await start($, w)
  expect(await context($, 'go on')).toEqual(['taskpass: taskpass is off in this chat now: make a plan file only when the person asks.'])
  expect(await context($, 'go on')).toEqual([])
})

test('a chat with a plan gets the focus note, not the mode note', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  const notes = await context($, 'go on')
  expect(notes.length).toBe(1)
  expect(notes[0]).not.toContain(MODE_ON)
})

test('mode Off: no note', async ($, on) => {
  const w = world({ files: {} })
  delete w.store['bond:s1']
  w.store[PROJECT] = { mode: 'off', threshold: 250_000, renew: 'tab', at: 1 }
  engine(on, w)
  await start($, w)
  expect(await context($, 'build the login page')).toEqual([])
})

// 2 is next, 3 waits its turn, 4 is on hold
const STEPS = ['# w', '', '- [x] 1. a', '- [ ] 2. b', '- [ ] 3. c', '- [ ] **P1.4** d (on hold: a date)', ''].join(nl)
test('aheadOf names the open step an answer would jump to; work before the next step, and words that name no step, pass', () => {
  const cases: [string, string | null][] = [
    ['step 3, write the page', '3'],
    ['Step 3', '3'],
    ['3. c', '3'],
    ['**step 3**: c', '3'],
    ['start step 3', '3'],
    [`${OLD_STEP} 3: c`, '3'],
    ['P1.4 d', 'P1.4'],
    ['step P1.4', 'P1.4'],
    // the next step itself, a closed one's leftover, and free words
    ['step 2, b', null],
    ['2. b', null],
    ['step 1: commit it', null],
    ['commit the spec, then step 3', null],
    ['3 tests fail: fix them', null],
    ['step 9', null],
    ['P1.45 x', null],
    ['', null],
  ]
  for (const [next, id] of cases) expect([next, aheadOf(STEPS, next)]).toEqual([next, id])
})

test('aheadOf inside a step: the open step around the next sub-step passes, a later sub-step does not; a finding waits for the steps', () => {
  const text = ['- [ ] P2 a', '  - [x] P2.1 x', '  - [ ] P2.2 y', '  - [ ] P2.3 z', '- [ ] P3 b', '', '## Findings', '- [ ] F-1 gap'].join(nl)
  expect(['P2 go on', 'P2.2 y', 'P2.1 leftover', 'P2.3 z', 'P3 b', 'F-1 gap'].map(x => aheadOf(text, x))).toEqual([null, null, null, 'P2.3', 'P3', 'F-1'])
  // phases that number their steps from 1 again: the id is also the next step's, so it passes
  expect(aheadOf(['## A', '- [ ] 1. a', '## B', '- [ ] 1. b'].join(nl), 'step 1')).toBeNull()
  // nothing left to send but findings: they run in file order too
  expect(aheadOf(['- [x] 1. a', '## Findings', '- [ ] F-1 x', '- [ ] F-2 y'].join(nl), 'F-2 y')).toBe('F-2')
})

for (const next of ['step 3, c', 'P1.4 d'])
  test(`Auto keeps the plan's order when the answer names a later or held step: "${next}"`, async ($, on) => {
    const w = runWorld({ file: STEPS })
    engine(on, w)
    await start($, w)
    await $.turn.complete({ ...turn, answer: said('w.md', next) })
    await settle()
    expect(sent(w)).toEqual(['continue from .task/w.md: 2. b'])
  })

test('a renewal keeps the order too', async ($, on) => {
  const w = autoWorld()
  w.file = [block('x', '-'), STEPS].join(nl)
  engine(on, w)
  await start($, w)
  await $.turn.complete({ ...turn, answer: said('w.md', 'step 3, c') })
  await drain()
  expect((slot(w, 'handover') as { text: string }).text.split(nl)[0]).toBe('continue from .task/w.md: 2. b')
})

// the whole way: a chat with no plan writes one, the person turns Auto on, and each turn's end sends the next box in file order,
// though every answer names the last step as its Next
test('a plan the main chat writes runs from the first box to the last, in order', async ($, on) => {
  const w = runWorld({ files: {} })
  delete w.store['bond:s1']
  const plan = (done: number) => ['# page', '', 'Goal: a page', '', '## Steps', ...[1, 2, 3, 4].map(n => `- [${n <= done ? 'x' : ' '}] ${n}. part ${n}`), '', '## Decisions', '- none', ''].join(nl)
  w.tool = (e: any) => {
    if (e.tool === 'Write') w.files!['page.md'] = plan(0)
    return { result: {} }
  }
  engine(on, w)
  await start($, w)
  await write($, 'C:/repo/.task/page.md')
  await settle()
  expect((w.store['bond:s1'] as { file: string }).file).toBe('page.md')
  w.store[AUTO.replace('w.md', 'page.md')] = { on: true, max: 5, day: '', used: 0, lastAt: 0 }
  for (let done = 0; done < 4; done++) {
    w.files!['page.md'] = plan(done)
    await $.turn.complete({ ...turn, answer: said('page.md', 'step 4, part 4') })
    await settle()
  }
  expect(sent(w)).toEqual([1, 2, 3, 4].map(n => (n === 4 ? 'continue from .task/page.md: step 4, part 4' : `continue from .task/page.md: ${n}. part ${n}`)))
})
