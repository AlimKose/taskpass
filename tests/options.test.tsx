// The plugin's own options (userConfig) and what turns off without Windows or VS Code.
import { expect, test } from 'claude-code/testing'
import { arrowNext, askKind, askLines, askMark, personMark, saneMark as saneAskMark, setAskMarks } from '../src/block.ts'
import { ASK, AUTO, clears, drain, engine, nl, planWorld, press, PROJECT, runWorld, sent, settle, slot, start, turn, world, goOn } from './world.ts'

const section = async ($: any): Promise<string> => {
  const r: any = await $.prompt.compose({ model: 'm', promptModel: 'm', surfaces: [], tools: [], outputStyle: null, traits: [] })
  return r.sections.find((x: { id: string }) => x.id === 'taskpass:turn-block').text
}
const patches = (w: { runs?: string[][] }) => (w.runs ?? []).filter(a => /patch-font\.mjs$/.test(a[1] ?? ''))

test('question_mark: ❗ by default, in the system prompt and in what is read as a question', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  expect(await section($)).toContain('`❗ [reversible] <question>')
  await $.turn.complete({ ...turn, answer: goOn(ASK('A')) })
  await drain()
  expect(sent(w)).toEqual([])
  expect(w.toasts).toEqual(['taskpass: Auto waiting for you: a question'])
})

test('question_mark: the person\'s own sign takes its place', { options: { question_mark: '❗' } } as any, async ($: any, on: any) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  const text = await section($)
  expect(text).toContain('`❗ [reversible] <question>')
  expect(text).not.toContain('Question:')
  await $.turn.complete({ ...turn, answer: goOn(['Done.', '', '❗ I recommend: A'].join(nl)) })
  await drain()
  expect(sent(w)).toEqual([])
  expect(w.toasts).toEqual(['taskpass: Auto waiting for you: a question'])
})

test('question_mark: 1 to 16 characters on one line, else the default', () => {
  expect([askMark(), personMark()]).toEqual(['❗', '❓'])
  expect(saneAskMark(' ❗ ')).toBe('❗')
  expect(saneAskMark('x'.repeat(16))).toBe('x'.repeat(16))
  for (const bad of ['', '  ', 'x'.repeat(17), 'a' + nl + 'b', 'a`b', '<!--', '\ufe0f', 7, null, undefined, {}]) {
    expect(saneAskMark(bad)).toBe('❗')
    expect(saneAskMark(bad, '❓')).toBe('❓')
  }
})

const VS = '\ufe0f'
test('both signs and the old word start a question line, with and without U+FE0F', () => {
  for (const sign of ['❗', `❗${VS}`, '❓', `❓${VS}`, 'Question:']) expect(askLines(['a', '', `${sign} b?`].join(nl))).toEqual([`${sign} b?`])
  expect(askLines(['a', '❗ one?', `❓${VS} two?`, 'Question: three?'].join(nl))).toEqual(['Question: three?', `❓${VS} two?`, '❗ one?'])
})

test('the stricter of sign and tag wins', () => {
  const kinds: [string | null, string, string][] = [
    // tag, what ❗ and Question: give, what ❓ gives
    ['reversible', 'reversible', 'person'],
    ['person', 'person', 'person'],
    ['prod', 'protected', 'protected'],
    ['outward', 'protected', 'protected'],
    ['money', 'protected', 'protected'],
    ['secret', 'protected', 'protected'],
    ['delete', 'protected', 'protected'],
    ['maybe', 'untagged', 'person'],
    [null, 'untagged', 'person'],
  ]
  for (const [tag, plain, person] of kinds) {
    const rest = `${tag === null ? '' : ` [${tag}]`} A or B? Suggestion: A, because it is simpler`
    for (const sign of ['❗', `❗${VS}`, 'Question:']) expect([sign, tag, askKind([sign + rest])]).toEqual([sign, tag, plain])
    for (const sign of ['❓', `❓${VS}`]) expect([sign, tag, askKind([sign + rest])]).toEqual([sign, tag, person])
  }
  expect(askKind(['❗ [reversible] A?', '❓ [reversible] B?'])).toBe('person')
  expect(askKind(['❗ [reversible] A?', '❗ [reversible] B?'])).toBe('reversible')
  expect(askKind(['❗ [reversible] deploy it?'])).toBe('protected')
  expect(askKind([])).toBeNull()
})

test('a next-step line under the questions does not hide them', () => {
  expect(askLines(['a', '❓ [person] b?', '', '➡️ Next step: c'].join(nl))).toEqual(['❓ [person] b?'])
  expect(askLines(['a', '❗ b?', '➡️ Next: c'].join(nl))).toEqual(['❗ b?'])
  expect(askLines(['a', '➡️ Next step: c'].join(nl))).toEqual([])
})

test('a question is found with a code block, a link or text under it', () => {
  const ask = '❗ Run the local CI yourself?'
  const F = '```'
  const under: string[][] = [
    [F, 'node ci.mjs', F],
    [`${F}bash`, 'cd C:/x', 'node ci.mjs', F],
    ['~~~', F, '~~~'],
    ['https://example.com/login'],
    ['file:///C:/x/.task/a.md'],
    ['Paste the report here when it ends.'],
    [F, 'node ci.mjs', F, '', '➡️ Next step: 7. the local CI'],
    ['https://example.com/login', '➡️ Next step: 7. the local CI', 'then text'],
  ]
  for (const lines of under) expect([lines, askLines(['Done.', '', ask, '', ...lines].join(nl))]).toEqual([lines, [ask]])
  // each question counts, or a protected one above a reversible one would be accepted with it
  expect(askLines(['❓ [outward] a?', F, 'x', F, '❗ [reversible] b?', 'https://example.com'].join(nl))).toEqual(['❗ [reversible] b?', '❓ [outward] a?'])
  // a long command under the question does not push it out of reach
  expect(askLines([ask, F, 'x'.repeat(5_000), F].join(nl))).toEqual([ask])
})

test('a sign inside a code block is no question; a block that never closes hides none', () => {
  const F = '```'
  expect(askLines(['a', F, '❗ [reversible] b?', F].join(nl))).toEqual([])
  expect(askLines(['a', `${F}${F[0]}md`, F, '❗ b?', F, `${F}${F[0]}`, 'c'].join(nl))).toEqual([])
  expect(askLines(['❗ a?', F, '❗ b?', F, 'c'].join(nl))).toEqual(['❗ a?'])
  expect(askLines(['a', F, 'x', '❗ b?'].join(nl))).toEqual(['❗ b?'])
  // inline code that starts a line opens no block
  expect(askLines(['a', `${F}x${F} is a command`, '❗ b?'].join(nl))).toEqual(['❗ b?'])
  expect(askLines(['a', 'the sign ❗ in a sentence'].join(nl))).toEqual([])
})

test('arrowNext reads "Next step:" too', () => {
  expect(arrowNext(['a', '➡️ Next step: write the tests — x.ts'].join(nl))).toBe('write the tests — x.ts')
  expect(arrowNext(['➡️ Next step: old', '➡️ Next: new'].join(nl))).toBe('new')
})

const acceptWorld = () => {
  const w = runWorld()
  w.store[AUTO] = { ...(w.store[AUTO] as object), accept: true }
  return w
}
for (const [line, goes] of [['❗ [reversible] A?', 1], ['❓ [reversible] A?', 0], ['❓ A?', 0]] as const)
  test(`Auto with Accept on: "${line}" ${goes ? 'is accepted' : 'waits for the person'}`, async ($, on) => {
    const w = acceptWorld()
    engine(on, w)
    await start($, w)
    await $.turn.complete({ ...turn, answer: goOn(['Done.', '', line].join(nl)) })
    await drain()
    expect(w.submitted.length).toBe(goes)
  })

test('person_mark: the person\'s own sign is read as theirs, and only theirs', { options: { person_mark: '??' } } as any, async ($: any, on: any) => {
  const w = acceptWorld()
  engine(on, w)
  await start($, w)
  await $.turn.complete({ ...turn, answer: goOn(['Done.', '', '?? [reversible] A?'].join(nl)) })
  await drain()
  expect(w.submitted).toEqual([])
  expect(w.toasts.length).toBe(1)
})

test('one sign for both leaves the tag to decide; the longer of two signs is tried first', () => {
  try {
    setAskMarks('??', '??')
    expect([askKind(['?? [reversible] A?']), askKind(['?? [person] A?'])]).toEqual(['reversible', 'person'])
    expect(askLines('Question: an old one?')).toEqual(['Question: an old one?'])
    setAskMarks('?', '??')
    expect([askKind(['? [reversible] A?']), askKind(['?? [reversible] A?'])]).toEqual(['reversible', 'person'])
  } finally {
    setAskMarks(undefined, undefined)
  }
})

test('font_patch is off by default: nothing touches the VS Code extension', async ($, on) => {
  const w = world()
  engine(on, w)
  await start($, w)
  await settle()
  expect(patches(w)).toEqual([])
})

test('font_patch on: the script runs once at the start on VS Code; a failure is one toast', { options: { font_patch: true } } as any, async ($: any, on: any) => {
  const w = world({ fails: 'no Claude Code extension found' })
  engine(on, w)
  await start($, w)
  await settle()
  expect(patches(w).length).toBe(1)
  expect(w.toasts).toEqual(['taskpass: the font patch did not run: no Claude Code extension found'])
})

test('font_patch on: the surface is not named yet at the start, so it is asked again until it is', { options: { font_patch: true } } as any, async ($: any, on: any) => {
  const w = world({ surfaces: [] })
  engine(on, w)
  await start($, w)
  await settle()
  expect(patches(w)).toEqual([])
  const again = (w.afters ?? []).find(a => a.ms === 500)
  expect(again).toBeDefined()
  w.surfaces = ['vscode']
  again!.fire()
  await settle()
  expect(patches(w).length).toBe(1)
})

test('font_patch on: a turn end runs it again after 10 min, for an extension update; a failure that stays is told once', { options: { font_patch: true } } as any, async ($: any, on: any) => {
  const w = world({ fails: 'wrapper class not found' })
  engine(on, w)
  await start($, w)
  await settle()
  await $.turn.complete(turn)
  await settle()
  expect(patches(w).length).toBe(1)
  w.now += 600_000
  await $.turn.complete(turn)
  await settle()
  expect(patches(w).length).toBe(2)
  expect(w.toasts.filter((t: string) => t.includes('font patch'))).toEqual(['taskpass: the font patch did not run: wrapper class not found'])
})

test('font_patch on, no VS Code: nothing runs', { options: { font_patch: true } } as any, async ($: any, on: any) => {
  const w = world({ surfaces: ['terminal'] })
  engine(on, w)
  await start($, w)
  await settle()
  expect(patches(w)).toEqual([])
})

const wakes = (w: { runs?: string[][] }) => (w.runs ?? []).filter(a => /board[.]mjs$/.test(a[1] ?? ''))
test('a session start on Windows asks once for the helper of the board, and says nothing when that fails', async ($, on) => {
  const w = world({ fails: 'Port 4747 is taken' })
  engine(on, w)
  await start($, w)
  await settle()
  expect(wakes(w).map(a => a.slice(2))).toEqual([['--again']])
  expect(w.toasts).toEqual([])
})

test('off Windows a session start asks for no board', async ($, on) => {
  const w = world({ platform: 'macos' })
  engine(on, w)
  await start($, w)
  await settle()
  expect(wakes(w)).toEqual([])
})

test('no new tab off Windows: the renewal holds with its reason and starts no process; Auto stays on', async ($, on) => {
  const w = planWorld({ platform: 'macos' })
  w.store[PROJECT] = { mode: 'over', threshold: 50_000, renew: 'tab', at: 1 }
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  expect(w.opened).toEqual([])
  expect(slot(w, 'handover')).toBeNull()
  expect((w.store[AUTO] as { on: boolean }).on).toBe(true)
  expect(w.toasts).toEqual(['taskpass: Auto held: a new tab opens by itself on Windows only; pick Clear on the row'])
})

test('off Windows the Clear renewal still runs', async ($, on) => {
  const w = planWorld({ platform: 'linux' })
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  expect(clears(w)).toBe(1)
})

test('off Windows a press of [New chat] says why, and leaves no hand-over behind', async ($, on) => {
  const w = world({ platform: 'macos' })
  engine(on, w)
  await start($, w)
  await press($, 'newchat')
  await settle()
  expect(w.opened).toEqual([])
  expect(slot(w, 'handover')).toBeNull()
  expect(slot(w, 'carry')).toBeNull()
  expect(w.toasts).toEqual(['taskpass: a new chat tab opens by itself on Windows only: open one and type: continue from .task/w.md'])
})
