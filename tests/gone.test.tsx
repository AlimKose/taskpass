// The check at each turn end: an open box that left the plan with no [x], no hold and no move is told once on the next prompt.
import { expect, test } from 'claude-code/testing'
import { boxesOf, goneFrom } from '../src/gone.ts'
import { drain, engine, label, mount, nl, PROJECT, prompt, runWorld, start, turn } from './world.ts'
import type { World } from './world.ts'

const goneBoxes = (before: string, after: string) => goneFrom(boxesOf(before)!, boxesOf(after)!)

const OLD = ['# w', '', '## Steps', '- [x] 1. Set up the repo', '- [ ] 2. Write the login form', '- [ ] 3. Write the error page', '- [ ] 4. Measure the load time', '', '## Findings', '- [ ] The logo is blurred', ''].join(nl)
const swap = (from: string, to: string) => {
  expect(OLD).toContain(from)
  return OLD.replace(from, to)
}
const without = (line: string) => swap(line + nl, '')
const STEP3 = '- [ ] 3. Write the error page'

const KEPT: [string, string][] = [
  ['the same file', OLD],
  ['ticked', swap(STEP3, '- [x] 3. Write the error page')],
  ['ticked with a report on the line', swap(STEP3, '- [x] 3. Write the error page. Done 2026-10-30: 12 tests, 0 fail')],
  ['on hold', swap(STEP3, `${STEP3} (on hold: after the review)`)],
  ['marked with a mode', swap(STEP3, `${STEP3} [ask]`)],
  ['reworded under its number', swap(STEP3, '- [ ] 3. Build a screen for failures')],
  ['reworded with a new number', swap(STEP3, '- [ ] 7. Write the error page with a retry link')],
  ['moved to the top and renumbered', without(STEP3).replace('- [x] 1.', '- [ ] 1. Write the error page' + nl + '- [x] 2.').replace('- [ ] 2. Write the login', '- [ ] 3. Write the login')],
  ['moved to Findings', `${without(STEP3)}- [ ] Write the error page${nl}`],
  ['split by letters', swap(STEP3, ['- [ ] 3a. Draw a screen', '- [ ] 3b. Connect it'].join(nl))],
  ['split by words', swap(STEP3, ['- [ ] 5. Write the page', '- [ ] 6. Style the error text'].join(nl))],
  ['made a sub-box', swap(STEP3, '  - [ ] Write the error page')],
  ['merged into an open box', without(STEP3).replace('2. Write the login form', '2. Write the login form and the error page')],
  ['merged on a wrapped line', without(STEP3).replace('2. Write the login form', `2. Write the login form${nl}  Also write the error page.`)],
  ['bold marks and spaces', swap(STEP3, '- [ ] **3.**  Write the `error` page')],
  ['rewritten whole, same work', ['# New title', '- [ ] 1. Measure the load time', '- [ ] 2. Write the error page', '- [ ] 3. Write the login form', '### Findings', '- [ ] The logo is blurred', ''].join('\r\n')],
]
for (const [name, after] of KEPT) test(`no box is gone: ${name}`, () => expect(goneBoxes(OLD, after)).toEqual([]))

const GONE: [string, string, string[]][] = [
  ['deleted', without(STEP3), ['3. Write the error page']],
  ['deleted and the rest renumbered', without(STEP3).replace('4. Measure', '3. Measure'), ['3. Write the error page']],
  ['made a plain bullet', swap(STEP3, '- 3. Write the error page'), ['3. Write the error page']],
  ['only in a code fence', swap(STEP3, ['```', STEP3, '```'].join(nl)), ['3. Write the error page']],
  ['a finding deleted', without('- [ ] The logo is blurred'), ['The logo is blurred']],
  ['deleted while another step is ticked with a report of the same words', without(STEP3).replace('- [ ] 2. Write the login form', '- [x] 2. Write the login form. Done: did not write the error page'), ['3. Write the error page']],
  ['rewritten whole, one left out', ['# w', '- [ ] 1. Measure the load time', '- [ ] 2. Write the login form', '## Findings', '- [ ] The logo is blurred', ''].join(nl), ['3. Write the error page']],
  ['every box gone', '# w' + nl, ['2. Write the login form', '3. Write the error page', '4. Measure the load time', 'The logo is blurred']],
]
for (const [name, after, gone] of GONE) test(`a box is gone: ${name}`, () => expect(goneBoxes(OLD, after)).toEqual(gone))

// a real plan, 2026-12-23: long findings cut to a line or two were told as gone. They shared 36 to 58 % of the shorter one's words, the
// next best box 27 % at most
test('a long box cut short in other words is kept when one new box is clearly it; with none like it, it is told', () => {
  const long = '- [ ] The end to end stack starts in a race (build 51177, sign in run): the database health check asks pg_isready over the local socket while the first start still loads its scripts, so auth begins too early and answers 500 until the restart; seen twice this week on slow runners'
  const short = '- [ ] End to end stack start race: fixed in 26fe49d (the workflow waits for the database over TCP), no run on GitHub yet, auth and sign in stay to be seen'
  const other = '- [ ] Upgrade the firewall rules on the test host with the new lock file, measure the three values the runbook lists and note who was blocked by mistake'
  const plan = (box: string) => ['# w', '', '- [ ] 1. Build', '', '## Findings', box, ''].join(nl)
  expect(goneBoxes(plan(long), plan(short))).toEqual([])
  expect(goneBoxes(plan(long), plan(other)).length).toBe(1)
})

test('of two boxes with the same words one deleted is told; a closed box that left is not', () => {
  const two = ['- [ ] 1. Run the tests', '- [ ] 2. Build', '- [ ] 3. Run the tests', '- [x] 4. Pack', ''].join(nl)
  expect(goneBoxes(two, ['- [ ] 1. Run the tests', '- [ ] 2. Build', ''].join(nl))).toEqual(['3. Run the tests'])
})

test('sub-boxes: gone under an open step they are told, under a closed one not, and with their step only the step is', () => {
  const sub = ['- [ ] 1. Ship the parser', '  - [ ] cover tabs', '  - [ ] cover quotes', '- [ ] 2. Write docs', ''].join(nl)
  expect(goneBoxes(sub, sub.replace('  - [ ] cover tabs' + nl, ''))).toEqual(['cover tabs'])
  expect(goneBoxes(sub, ['- [x] 1. Ship the parser', '- [ ] 2. Write docs', ''].join(nl))).toEqual([])
  expect(goneBoxes(sub, '- [ ] 2. Write docs' + nl)).toEqual(['1. Ship the parser'])
})

// pairs grow with the square, so the count is capped, not the time: a loaded machine makes any time limit fail
test('200 changed boxes a side are compared, more are not, and a plan over 2,000 boxes is not read', () => {
  const big = (word: string, n: number) => Array.from({ length: n }, (_, i) => `- [ ] ${word}${i} ${word}x${i}`).join(nl)
  expect(goneBoxes(big('a', 200), big('b', 200)).length).toBe(200)
  expect(goneBoxes(big('a', 201), big('b', 200))).toEqual([])
  expect(goneBoxes(big('a', 200), big('b', 201))).toEqual([])
  expect(boxesOf(big('a', 2_000))?.length).toBe(2_000)
  expect(boxesOf(big('a', 2_001))).toBe(null)
})

const HEAD = 'taskpass: open boxes left .task/w.md'
const notes = async ($: any, text = 'go on') => (((await prompt($, text)) as any).additionalContext ?? []).filter((n: string) => n.startsWith(HEAD))
const end = async ($: any, more: object = {}) => {
  await $.turn.complete({ ...turn, ...more })
  await drain()
}
const quietAuto = (over: Partial<World> = {}) => {
  const w = runWorld({ file: OLD, ...over })
  delete w.store['autoChat:c:/repo#w.md']
  return w
}

test('a box deleted in a turn gives one note with its text on the next prompt and a word on the row for one turn', async ($, on) => {
  const w = quietAuto()
  engine(on, w)
  await start($, w)
  expect(await notes($)).toEqual([])
  w.file = without(STEP3)
  await end($)
  const band = await mount($, 'vscode')
  expect(((await band.findAll({ type: 'Svg' } as any)) as any[]).map(x => x.props.alt)).toContain('Tasks 1/3 · ⚠1 · 1 box gone')
  await band.unmount()
  const [note, ...rest] = await notes($)
  expect(rest).toEqual([])
  expect(note).toContain('"3. Write the error page"')
  await end($)
  expect(await label($, 'tasks')).toBe('Tasks 1/3 · ⚠1')
  expect(await notes($)).toEqual([])
})

test('a turn that was stopped is compared too, and a subagent turn is not a turn end', async ($, on) => {
  const w = quietAuto()
  engine(on, w)
  await start($, w)
  await notes($)
  w.file = without(STEP3)
  await end($, { agentId: 'a1' })
  expect(await notes($, 'typed while it works')).toEqual([])
  await end($, { reason: 'aborted', isAborted: true })
  expect((await notes($)).length).toBe(1)
})

test("what the person changes between two turns is theirs: no note", async ($, on) => {
  const w = quietAuto()
  engine(on, w)
  await start($, w)
  await notes($)
  await end($)
  w.file = without(STEP3)
  expect(await notes($)).toEqual([])
  await end($)
  expect(await notes($)).toEqual([])
})

test('the note waits for the chat that renews this one, and is told once', async ($, on) => {
  const w = quietAuto()
  engine(on, w)
  await start($, w)
  await notes($)
  w.file = without(STEP3)
  await end($)
  w.session = 's2'
  w.startedAt = w.now + 1
  expect((await notes($, 'continue from .task/w.md: 2. Write the login form')).length).toBe(1)
  expect(await notes($, 'continue from .task/w.md')).toEqual([])
})

test('the first turn of a chat is compared too, though its prompt is what binds it', async ($, on) => {
  const w = quietAuto()
  delete w.store['bond:s1']
  engine(on, w)
  await start($, w)
  expect(await notes($, 'continue from .task/w.md')).toEqual([])
  w.store['bond:s1'] = { file: 'w.md', at: 0 }
  w.file = without(STEP3)
  await end($)
  expect((await notes($)).length).toBe(1)
})

test('a plan that grows past 2,000 boxes in a turn is not compared, so nothing is told', async ($, on) => {
  const w = quietAuto()
  engine(on, w)
  await start($, w)
  await notes($)
  w.file = OLD + Array.from({ length: 2_000 }, (_, i) => `- [ ] more ${i}`).join(nl)
  await end($)
  expect(await notes($)).toEqual([])
})

test('many boxes gone: the note names five and counts the rest', async ($, on) => {
  const rows = Array.from({ length: 9 }, (_, i) => `- [ ] ${i + 1}. unique${i}`)
  const w = quietAuto({ file: rows.join(nl) + nl })
  engine(on, w)
  await start($, w)
  await notes($)
  w.file = rows[0] + nl
  await end($)
  const [note] = await notes($)
  expect(note).toContain('"6. unique5"')
  expect(note).not.toContain('unique6')
  expect(note).toContain('and 3 more')
})

test('nothing is told with the mode Off, or from a stored value taskpass cannot read', async ($, on) => {
  const w = quietAuto()
  w.store[PROJECT] = { mode: 'off', threshold: 250_000, renew: 'tab', at: 1 }
  engine(on, w)
  await start($, w)
  await notes($)
  w.file = without(STEP3)
  await end($)
  expect(await notes($)).toEqual([])
  w.store['chatSettings:s1'] = { mode: 'all', threshold: 250_000, renew: 'tab', at: 2 }
  await start($, w)
  for (const bad of [7, { at: 1, items: 'x', more: 0 }, { at: 1, items: [], more: 0 }, { at: 1, items: [5], more: 0 }, { at: 1, items: ['x'.repeat(500)], more: 0 }]) {
    w.store['gone:c:/repo/.task#w.md'] = bad
    expect(await notes($)).toEqual([])
  }
})
