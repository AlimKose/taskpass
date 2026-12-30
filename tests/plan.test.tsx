// A plan made in the main chat and run by Auto: what Claude is told, and that the file's order is the order that runs.
import { expect, test } from 'claude-code/testing'
import { blockSection } from '../src/handoff.ts'
import { OLD_STEP } from '../src/legacy.mjs'
import { aheadOf, readSteps } from '../src/plan.ts'
import { AUTO, autoWorld, block, drain, engine, mount, nl, PROJECT, runWorld, said, sent, settle, slot, start, turn, typedPrompt, world, write, goOn } from './world.ts'
import type { World } from './world.ts'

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
    '`[do]`',
    '`[tell]`',
    '`[ask]`',
    'Only the person loosens a mark',
    '`## Findings`',
    // the three rules that keep plans short and work between two of them from getting lost
    'the fewest steps that meet the goal',
    // else a finished plan counts one step more than it has
    'Next names the first runnable step or finding, or is - when no box is open',
    '`(on hold: after <plan> <id>)`',
    'work for another plan goes there as a box',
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
    await $.turn.complete({ ...turn, answer: goOn(said('w.md', next)) })
    await settle()
    expect(sent(w)).toEqual(['continue from .task/w.md: 2. b'])
  })

// what the answer names is no way around the mark
for (const next of ['3. c [ask]', 'write the page [ask]'])
  test(`Auto goes past an [ask] step, also when the answer names it: "${next}"`, async ($, on) => {
    const w = runWorld({ file: ['# w', '', '- [x] 1. a', '- [ ] 3. c [ask]', '- [ ] 2. b [tell]', ''].join(nl) })
    engine(on, w)
    await start($, w)
    await $.turn.complete({ ...turn, answer: goOn(said('w.md', next)) })
    await settle()
    expect(sent(w)).toEqual(['continue from .task/w.md: 2. b [tell]'])
  })

test('with only an [ask] step left Auto sends no step, stays on and says why', async ($, on) => {
  const w = runWorld({ file: ['# w', '', '- [ ] 1. a [ask]', ''].join(nl) })
  engine(on, w)
  await start($, w)
  for (let i = 0; i < 2; i++) {
    await $.turn.complete({ ...turn, answer: goOn(said('w.md', '1. a')) })
    await settle()
  }
  expect(sent(w)).toEqual([])
  expect((w.store[AUTO] as { on: boolean }).on).toBe(true)
  expect(w.toasts).toEqual(['taskpass: Auto on hold: your yes, it is marked [ask]'])
})

// Blocked-by: a plan that waits for another sends nothing, whatever its boxes and the answer say
const waiting = (line: string) => ['# w', '', line, '', '## Steps', '- [x] 1. a', '- [ ] 2. b', '', '## Findings', '- [ ] F1. c', ''].join(nl)
const OPEN_PLAN = ['# s4', '', '- [x] 1. a', '- [ ] 2. b', ''].join(nl)
const CLOSED_PLAN = ['# s4', '', '- [x] 1. a', '', '## Findings', '- [ ] F1. left', ''].join(nl)
const oneTurn = async ($: any, on: any, w: World) => {
  engine(on, w)
  await start($, w)
  await $.turn.complete({ ...turn, answer: goOn(said('w.md', '2. b')) })
  await settle()
}
const steps = (w: World) => sent(w).filter(t => t.startsWith('continue from'))
for (const [name, line, over, why] of [
  ['with an open step', 'Blocked-by: s4', { 's4·first.md': OPEN_PLAN }, 'Blocked-by s4'],
  ['named by its ID line', 'Blocked-by: T4', { 'first.md': `ID: T4${nl}${OPEN_PLAN}` }, 'Blocked-by T4'],
  ['that is not there', 'Blocked-by: s9', { 's4·first.md': CLOSED_PLAN }, 'Blocked-by s9 (not found)'],
  ['of two, one still open', 'Blocked-by: s4, s6', { 's4·first.md': CLOSED_PLAN, 's6·more.md': OPEN_PLAN }, 'Blocked-by s6'],
  ['in a line that cannot be read', 'Blocked-by: the first plan', { 's4·first.md': CLOSED_PLAN }, 'its Blocked-by line cannot be read'],
] as [string, string, Record<string, string>, string][])
  test(`Auto sends no step of a plan that waits for a plan ${name}, stays on and says why`, async ($, on) => {
    const w = runWorld({ files: { 'w.md': waiting(line), ...over } })
    await oneTurn($, on, w)
    expect(steps(w)).toEqual([])
    expect((w.store[AUTO] as { on: boolean }).on).toBe(true)
    await $.turn.complete({ ...turn, answer: goOn(said('w.md', '2. b')) })
    await settle()
    expect(steps(w)).toEqual([])
    expect(w.toasts.join(nl)).toContain(`Auto on hold: ${why}`)
  })

for (const blockers of ['throws', { exitCode: 1, stdout: '' }, { exitCode: 0, stdout: 'no json' }, { exitCode: 0, stdout: '{}' }] as World['blockers'][])
  test(`a wait nobody could check holds the plan: ${JSON.stringify(blockers)}`, async ($, on) => {
    const w = runWorld({ files: { 'w.md': waiting('Blocked-by: s4'), 's4·first.md': CLOSED_PLAN }, blockers })
    await oneTurn($, on, w)
    expect(steps(w)).toEqual([])
  })

test('once every step of the other plan is closed the next one goes out, its open findings hold nothing', async ($, on) => {
  const w = runWorld({ files: { 'w.md': waiting('Blocked-by: s4'), 's4·first.md': CLOSED_PLAN } })
  await oneTurn($, on, w)
  expect(steps(w)).toEqual(['continue from .task/w.md: 2. b'])
  expect(w.blockersAsked).toBeGreaterThan(0)
})

test('a plan with no Blocked-by line asks no program', async ($, on) => {
  const w = runWorld({ files: { 'w.md': waiting('Parent: s0'), 's4·first.md': OPEN_PLAN } })
  await oneTurn($, on, w)
  expect(steps(w)).toEqual(['continue from .task/w.md: 2. b'])
  expect(w.blockersAsked).toBeUndefined()
})

for (const [name, other, renewed] of [['is not renewed', OPEN_PLAN, false], ['is renewed once that one is closed', CLOSED_PLAN, true]] as [string, string, boolean][])
  test(`past the threshold a plan that waits for another ${name}`, async ($, on) => {
    const w = autoWorld()
    w.files = { 'w.md': block('2. b', '-').replace('# w', ['# w', '', 'Blocked-by: s4', '', '## Steps', '- [x] 1. a', '- [ ] 2. b'].join(nl)), 's4·first.md': other }
    engine(on, w)
    await start($, w)
    await $.turn.complete({ ...turn, answer: goOn(said('w.md', '2. b')) })
    await drain()
    expect(slot(w, 'handover') !== null).toBe(renewed)
  })

test('a renewal keeps the order too', async ($, on) => {
  const w = autoWorld()
  w.file = [block('x', '-'), STEPS].join(nl)
  engine(on, w)
  await start($, w)
  await $.turn.complete({ ...turn, answer: goOn(said('w.md', 'step 3, c')) })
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
    await $.turn.complete({ ...turn, answer: goOn(said('page.md', 'step 4, part 4')) })
    await settle()
  }
  expect(sent(w)).toEqual([1, 2, 3, 4].map(n => (n === 4 ? 'continue from .task/page.md: step 4, part 4' : `continue from .task/page.md: ${n}. part ${n}`)))
})

// a plan in a form Auto cannot read: work written as a list or as step headings, and no "- [ ]" box anywhere
const LOOSE: [string, string][] = [
  ['numbered lines', ['# p', '', 'Goal: a page', '', '## Steps', '1. a', '2. b'].join(nl)],
  ['numbered with a bracket', ['# p', '1) a', '2) b'].join(nl)],
  ['plain bullets', ['# p', '## Steps', '- a', '- b'].join(nl)],
  ['stars and pluses', ['# p', '* a', '+ b'].join(nl)],
  ['boxes on numbered lines', ['# p', '1. [ ] a', '2. [ ] b'].join(nl)],
  ['boxes on stars', ['# p', '* [ ] a', '* [ ] b'].join(nl)],
  ['a box with no space in it', ['# p', '- [] a', '- [] b'].join(nl)],
  ['step headings', ['# p', '## Step 1: a', 'text', '## Step 2: b', 'text'].join(nl)],
  ['numbered headings', ['# p', '### 1. a', 'text', '### 2. b'].join(nl)],
  ['old step headings', ['# p', `## ${OLD_STEP} 1: a`, `## ${OLD_STEP} 2: b`].join(nl)],
]
const NOT_LOOSE: [string, string][] = [
  ['a good plan', ['# p', '## Steps', '- [ ] 1. a', '- [ ] 2. b', '## Decisions', '- x', '- y'].join(nl)],
  // the outermost boxes count at whatever level they stand, so Auto runs these
  ['boxes under plain bullets', ['# p', '- part one', '  - [ ] 1. a', '- part two', '  - [ ] 2. b'].join(nl)],
  ['every step closed', ['# p', '- [x] 1. a', '- [x] 2. b', '', '- note', '- note'].join(nl)],
  ['findings alone', ['# p', '- note', '- note', '## Findings', '- [ ] F-1 x'].join(nl)],
  ['a handoff block alone', ['# p', '', block('1. a', '-'), '- quoted', '- quoted'].join(nl)],
  ['prose', ['# p', '', 'Goal: a page', '', 'one line', 'another line'].join(nl)],
  ['one bullet', ['# p', '- a'].join(nl)],
  ['a list in a code fence', ['# p', '```', '1. a', '2. b', '```'].join(nl)],
  ['dates and counts in headings', ['# p', '## 2026-12-22', '## 2026-12-23'].join(nl)],
  ['empty', ''],
]
test('a file that lists work with no "- [ ]" box is a loose plan; one Auto can run, or one that lists none, is not', () => {
  for (const [name, text] of LOOSE) expect([name, readSteps('p.md', text)?.loose]).toEqual([name, true])
  for (const [name, text] of NOT_LOOSE) expect([name, readSteps('p.md', text)?.loose]).toEqual([name, undefined])
})

// the notes one Write of .task/<name> gives a chat with no plan yet, the file on disk after it
const wrote = async ($: any, w: World, name: string, text: string, more: object = {}, folder = 'C:/repo/.task'): Promise<string[]> => {
  delete w.store['bond:s1']
  w.tool = () => {
    w.files![name] = text
    return { result: {} }
  }
  return ((await write($, `${folder}/${name}`, more)) as any).context ?? []
}
const bare = (mode = 'all'): World => {
  const w = world({ msg: 40_000, files: {} })
  delete w.store['bond:s1']
  w.store[PROJECT] = { mode, threshold: 250_000, renew: 'tab', at: 1 }
  return w
}

test('a plan written with no box gets one note that names the file and the form, and none at the next write', async ($, on) => {
  const w = bare()
  engine(on, w)
  await start($, w)
  for (const [i, [name, text]] of LOOSE.entries()) {
    const file = `p${i}.md`
    const notes = await wrote($, w, file, text)
    expect([name, notes.length]).toEqual([name, 1])
    expect(notes[0]).toContain(`.task/${file}`)
    expect(notes[0]).toContain('`- [ ] 1. <step>`')
    expect([name, await wrote($, w, file, text)]).toEqual([name, []])
  }
  // an Edit counts as a write, and a new session hears it again
  w.tool = () => ({ result: {} })
  const edit = async () => ((await $.tool.call({ tool: 'Edit', file_path: 'C:/repo/.task/p0.md', old_string: 'x', new_string: 'y' } as any)) as any).context ?? []
  expect(await edit()).toEqual([])
  w.session = 's2'
  expect((await edit()).length).toBe(1)
})

test('no note for a plan Auto can read or a file that lists no work, and a later loose version of it still gets one', async ($, on) => {
  const w = bare()
  engine(on, w)
  await start($, w)
  for (const [i, [name, text]] of NOT_LOOSE.entries()) expect([name, await wrote($, w, `p${i}.md`, text)]).toEqual([name, []])
  expect((await wrote($, w, 'p0.md', LOOSE[0]![1])).length).toBe(1)
})

// reports, briefs and proposals live in .task too, most of them with lists and no box: only the file Auto would run counts
test("a chat with a plan writes another file with a list: no note, that file is not this chat's plan", async ($, on) => {
  const w = runWorld({ files: { 'w.md': ['# w', '- [ ] 1. a'].join(nl) } })
  engine(on, w)
  await start($, w)
  w.tool = () => {
    w.files!['report.md'] = LOOSE[2]![1]
    return { result: {} }
  }
  expect(((await write($, 'C:/repo/.task/report.md')) as any).context).toBe(undefined)
  expect((w.store['bond:s1'] as { file: string }).file).toBe('w.md')
})

test('no note with the mode Off, for a subagent, an archive, another folder, a link, a file too big or a call that wrote nothing', async ($, on) => {
  const w = bare('off')
  engine(on, w)
  await start($, w)
  const text = LOOSE[0]![1]
  expect(await wrote($, w, 'a.md', text)).toEqual([])
  w.store[PROJECT] = { mode: 'all', threshold: 250_000, renew: 'tab', at: 2 }
  w.store['chatSettings:s1'] = { mode: 'all', threshold: 250_000, renew: 'tab', at: 2 }
  await start($, w)
  expect(await wrote($, w, 'b.md', text, { agentId: 'a1' })).toEqual([])
  expect(await wrote($, w, 'handoff-archive.md', text)).toEqual([])
  expect(await wrote($, w, 'c.md', text, {}, 'C:/other/.task')).toEqual([])
  expect(await wrote($, w, 'd.md', text, {}, 'C:/repo/docs')).toEqual([])
  w.links = /e\.md$/
  expect(await wrote($, w, 'e.md', text)).toEqual([])
  w.size = 2_000_000
  expect(await wrote($, w, 'f.md', text)).toEqual([])
  delete w.size
  w.tool = () => ({ deny: 'no' })
  w.files!['g.md'] = text
  expect(((await write($, 'C:/repo/.task/g.md')) as any).context).toBe(undefined)
  // the guards told nothing, so the file's one note is still there
  expect((await wrote($, w, 'b.md', text)).length).toBe(1)
})

test('Auto on a loose plan sends nothing and the row says why; the boxes there, it goes on', async ($, on) => {
  const hint = async () => {
    const row = await mount($, 'vscode')
    const text = JSON.stringify(await row.find({ type: 'Box', key: 'hint-oto' } as any))
    await row.unmount()
    return text
  }
  const w = runWorld({ file: LOOSE[0]![1] })
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  expect(sent(w)).toEqual([])
  expect(w.toasts).toEqual(['taskpass: Auto held: the plan file has no `- [ ]` step; ask Claude to write its steps as boxes'])
  expect(await hint()).toContain('held: the plan file has no `- [ ]` step')
  w.file = ['# p', '- [ ] 1. a', '- [ ] 2. b'].join(nl)
  await $.turn.complete(turn)
  await drain()
  expect(sent(w)).toEqual(['continue from .task/w.md: 1. a'])
  expect(await hint()).not.toContain('has no `- [ ]` step')
})

test('a file that lists no work holds nothing, Auto off says nothing, and past the threshold a loose plan is still renewed', async ($, on) => {
  const w = runWorld({ file: ['# w', '', block('ls', '-')].join(nl) })
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  expect(w.toasts).toEqual([])
  w.file = LOOSE[0]![1]
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  await $.turn.complete(turn)
  await drain()
  expect(w.toasts).toEqual([])
  Object.assign(w, autoWorld())
  w.file = [LOOSE[0]![1], '', block('ls', '-')].join(nl)
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  expect(slot(w, 'handover')).toBeNull()
  expect(w.opened).toHaveLength(1)
  expect(w.toasts.filter(t => t.includes('no `- [ ]` step'))).toEqual([])
})
