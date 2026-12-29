// The check at a press of Auto: the chat compares its plan file with the conversation before the first step goes out.
import { expect, test } from 'claude-code/testing'
import { ASK, AUTO, clears, drain, engine, jl, LEASE, notify, NOW, nl, planWorld, press, RUN, runWorld, sent, settle, start, stop, T42, turn, typedPrompt, aSaid, bond, write, label, goOn } from './world.ts'
import type { World } from './world.ts'

// the press is the person's, and the text says so: a chat told to change no file until the start refused the check (measured)
const HEAD = 'taskpass (Auto, not the person): the person has just turned Auto on in this chat, which starts the plan. Before the first step, compare .task/w.md with this chat.'
const checks = (w: World) => w.submitted.filter(t => t.startsWith(HEAD))
// the prompt that appears after a press looks like a fault unless something says whose it is and what follows
const TOLD = 'taskpass: Auto is on. First Claude compares .task/w.md with this chat, then Auto works its open steps and findings, those the check adds too'
const OFF = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
const isOn = (w: World) => (w.store[AUTO] as { on: boolean }).on
// a chat that has answered, Auto off
const talked = (over: Partial<World> = {}) => {
  const w = runWorld(over)
  w.store[AUTO] = { ...OFF }
  return w
}
const answer = async ($: any, text = 'ok') => {
  await $.turn.complete({ ...turn, answer: goOn(text) })
  await drain()
}

test('a press of Auto in a chat that has answered sends the check once and no step, framed as taskpass; the turn after it gets the first open step', async ($, on) => {
  const w = talked()
  engine(on, w)
  await start($, w)
  await answer($)
  await press($, 'oto')
  expect(checks(w).length).toBe(1)
  expect(w.submitted).toEqual(checks(w))
  expect(w.asUser).toEqual([false])
  w.file = w.file.replace('- [ ] 2. b', '- [ ] 1b. left out of the file' + nl + '- [ ] 2. b')
  await answer($)
  expect(checks(w).length).toBe(1)
  expect(sent(w)).toEqual(['continue from .task/w.md: 1b. left out of the file'])
})

test('the check asks for more than the form: the plan itself is checked against the code, and the chat is told a long run follows', async ($, on) => {
  const w = talked()
  engine(on, w)
  await start($, w)
  await answer($)
  await press($, 'oto')
  const text = checks(w)[0] ?? ''
  for (const part of [
    'in that file alone',
    'in run order',
    'still fits the code and git as they are now',
    'a check that can fail',
    'the person, an approval or a secret, and each step that builds on it',
    'start no step',
    // two of two live chats asked about steps they had put on hold, and a question stops the run before its free steps
    'A question stops Auto: ask one only when no step can go before its answer',
  ])
    expect(text).toContain(part)
  // a person reads it on the screen at each press: short
  expect(text.length).toBeLessThan(1_100)
})

// the row says before the press what the press will do
const autoText = async ($: any, isWorking = false) => {
  const at = { plugin: 'taskpass', viewport: { columns: 200, rows: 30, isFullscreen: true } }
  const corner = await $.ui.mount({ ...at, surface: 'terminal', component: 'BesidePrompt', props: { maxColumns: 0, floatRows: 10, floatColumns: 200, isWorking } } as any)
  const line = ((await corner.find({ type: 'Client' } as any))?.props.props?.line ?? []) as { t: string; id?: string; color?: string }[]
  await corner.unmount()
  const s = line.find(x => x.id === 'auto')
  return { vscode: await label($, 'oto'), terminal: s?.t, color: s?.color }
}
const READY = { vscode: 'Auto ready 0/5', terminal: 'auto ready', color: 'success' }
const PLAIN = { vscode: 'Auto 0/5', terminal: 'auto off', color: 'error' }
// one turn of the person in which the chat changes its plan file
const planTurn = async ($: any, w: World, change: (file: string) => string, said = 'ok') => {
  await typedPrompt($, 'add a search box')
  await drain()
  w.file = change(w.file)
  await answer($, said)
}
const addBox = (f: string) => f.replace('- [ ] 3. c', '- [ ] 3. c' + nl + '- [ ] 4. search box')

test('a turn that brought the plan up to date makes the row say ready, and a press then sends the first step at once, with no check', async ($, on) => {
  const w = talked()
  engine(on, w)
  await start($, w)
  expect(await autoText($)).toEqual(PLAIN)
  await planTurn($, w, addBox)
  expect(await autoText($)).toEqual(READY)
  await press($, 'oto')
  expect(checks(w)).toEqual([])
  expect(sent(w)).toEqual(['continue from .task/w.md: 2. b wrapped'])
})

test('ready goes with the next prompt of the person, and stays away while the plan did not follow it: the press checks first', async ($, on) => {
  const w = talked()
  engine(on, w)
  await start($, w)
  await planTurn($, w, addBox)
  await typedPrompt($, 'and a filter')
  await drain()
  expect(await autoText($)).toEqual(PLAIN)
  await answer($)
  expect(await autoText($)).toEqual(PLAIN)
  await press($, 'oto')
  expect(checks(w).length).toBe(1)
  expect(sent(w)).toEqual([])
})

test('not ready: a plan changed in a form Auto cannot read, one whose every box is closed, a change of the handoff block alone, an answer that ends on a question', async ($, on) => {
  const w = talked()
  engine(on, w)
  await start($, w)
  const was = w.file
  const turns: [(f: string) => string, string?][] = [
    [() => ['# w', '', '## Steps', '1. first', '2. second', ''].join(nl)],
    [() => was.replaceAll('- [ ]', '- [x]')],
    [() => was + nl + '## HANDOFF 2026-10-30T11:00Z · y' + nl + 'Where: b' + nl + 'Next: ls' + nl],
    [addBox, ASK('go on with a')],
  ]
  for (const [change, said] of turns) {
    w.file = was
    await planTurn($, w, change, said)
    expect((await autoText($)).terminal).toBe('auto off')
  }
})

test('pressed while the turn that writes the plan runs, the first step goes at its end with no check', async ($, on) => {
  const w = talked()
  engine(on, w)
  await start($, w)
  await typedPrompt($, 'add a search box')
  await drain()
  await press($, 'oto', true)
  w.file = addBox(w.file)
  await answer($)
  expect(checks(w)).toEqual([])
  expect(sent(w)).toEqual(['continue from .task/w.md: 2. b wrapped'])
})

test('a chat that wrote its first plan in this turn is ready; a plan it only bound to is not', async ($, on) => {
  const w = free()
  engine(on, w)
  await start($, w)
  await typedPrompt($, 'plan a search box')
  w.files = { 'w.md': ['# w', '', '- [ ] 1. first', '- [ ] 2. second', ''].join(nl) }
  await write($, 'C:/repo/.task/w.md')
  await settle()
  expect(bond(w)).toBe('w.md')
  await answer($)
  expect((await autoText($)).terminal).toBe('auto ready')
  await press($, 'oto')
  expect(sent(w)).toEqual(['continue from .task/w.md: 1. first'])
  await press($, 'oto')
  await typedPrompt($, 'thanks')
  await answer($)
  expect((await autoText($)).terminal).toBe('auto off')
})

test('a check that changes nothing does not stop the run as idle or stuck; an empty step after it still does', async ($, on) => {
  const w = talked()
  engine(on, w)
  await start($, w)
  await answer($)
  await press($, 'oto')
  await answer($)
  expect(sent(w)).toEqual(['continue from .task/w.md: 2. b wrapped'])
  expect(w.store[RUN]).toEqual({ sent: 1, same: 0, open: 2, why: null })
  expect(isOn(w)).toBe(true)
  expect(w.toasts).toEqual([TOLD])
  await answer($)
  expect(sent(w).length).toBe(1)
  expect((w.store[RUN] as { why: string }).why).toBe('idle')
})

test('a first step that names prod still waits after the check', async ($, on) => {
  const w = talked({ file: ['# w', '', '- [ ] 1. deploy to prod', '- [ ] 2. b', ''].join(nl) })
  engine(on, w)
  await start($, w)
  await answer($)
  await press($, 'oto')
  expect(checks(w).length).toBe(1)
  await answer($)
  expect(sent(w)).toEqual([])
  expect(isOn(w)).toBe(true)
  expect(w.toasts).toEqual([TOLD, 'taskpass: Auto waiting for you: the next step names prod'])
})

test('a numbered plan gets the check, and runs once the chat wrote its steps as boxes', async ($, on) => {
  const w = talked({ file: ['# w', '', '1. first', '2. second', ''].join(nl) })
  engine(on, w)
  await start($, w)
  await answer($)
  await press($, 'oto')
  expect(checks(w).length).toBe(1)
  w.file = ['# w', '', '- [ ] 1. first', '- [ ] 2. second', ''].join(nl)
  await answer($)
  expect(sent(w)).toEqual(['continue from .task/w.md: 1. first'])
})

test('an order that disagrees with the boxes, and a plan with every box closed, get the check too; a plan still closed after it stops as done', async ($, on) => {
  const w = talked({ file: ['# w', '', 'Order: P1.5, P1.4', '', '- [ ] P1.4 d', '- [ ] P1.5 e', ''].join(nl) })
  engine(on, w)
  await start($, w)
  await answer($)
  await press($, 'oto')
  expect(w.submitted).toEqual(checks(w))
  expect(checks(w).length).toBe(1)
  Object.assign(w, talked({ file: ['# w', '', '- [x] 1. a', ''].join(nl) }))
  await typedPrompt($, 'one more thing')
  await answer($)
  await press($, 'oto')
  expect(checks(w).length).toBe(1)
  await answer($)
  expect(sent(w)).toEqual([])
  expect(isOn(w)).toBe(false)
  expect(w.toasts).toEqual([TOLD, 'taskpass: Auto chat is off, the plan has no open step left'])
})

test('the check on a plan whose open steps all wait stands for the ask for unwritten defects', async ($, on) => {
  const w = talked({ file: ['# w', '', '- [x] 1. a', '- [ ] 2. b (on hold: a date)', ''].join(nl) })
  engine(on, w)
  await start($, w)
  await answer($)
  await press($, 'oto')
  await answer($)
  expect(w.submitted).toEqual(checks(w))
  expect(checks(w).length).toBe(1)
  expect(isOn(w)).toBe(true)
})

test('the check is told once, as it goes out: not at a press that waits, nor at one that sends no check', async ($, on) => {
  const w = talked()
  engine(on, w)
  await start($, w)
  const told = () => w.toasts.filter(t => t === TOLD).length
  // a turn runs, then its answer asks: the check waits behind both
  await press($, 'oto', true)
  await answer($, 'Question: [person] which one? Suggestion: A')
  expect([checks(w).length, told()]).toEqual([0, 0])
  await typedPrompt($, 'A')
  await answer($)
  expect([checks(w).length, told()]).toEqual([1, 1])
  // off and on with no prompt between: no second check, no second word
  await answer($)
  await press($, 'oto')
  await press($, 'oto')
  expect([checks(w).length, told()]).toEqual([1, 1])
})

test('a chat that has not answered gets no check: the step goes at once', async ($, on) => {
  const w = talked()
  engine(on, w)
  await start($, w)
  await press($, 'oto')
  expect(checks(w)).toEqual([])
  expect(sent(w)).toEqual(['continue from .task/w.md: 2. b wrapped'])
})

test('an answer only the transcript still holds counts as one', async ($, on) => {
  const w = talked({ transcript: T42 })
  engine(on, w)
  await start($, w)
  await press($, 'oto')
  expect(checks(w).length).toBe(1)
  expect(sent(w)).toEqual([])
})

test('a waiting question holds the check; it goes at the end of the turn that follows the answer', async ($, on) => {
  const w = talked()
  engine(on, w)
  await start($, w)
  await answer($, 'Question: [person] which one? Suggestion: A')
  await press($, 'oto')
  expect(w.submitted).toEqual([])
  await typedPrompt($, 'A')
  await drain()
  w.submitted = []
  await answer($)
  expect(w.submitted).toEqual(checks(w))
  expect(checks(w).length).toBe(1)
})

test('pressed while a turn runs, the check goes at that turn\'s end', async ($, on) => {
  const w = talked()
  engine(on, w)
  await start($, w)
  await press($, 'oto', true)
  expect(w.submitted).toEqual([])
  await answer($)
  expect(checks(w).length).toBe(1)
  expect(sent(w)).toEqual([])
})

// a press while the last answer's turn end still works: on a loaded machine that takes seconds. A held usage call stops one of the
// two in its measure while the other runs to its end
for (const [who, first] of [['the turn end', false], ['the press', true]] as const)
  test(`a press inside a turn end sends one prompt, the check, also when ${who} is the slower one`, async ($, on) => {
    const w = talked()
    engine(on, w)
    await start($, w)
    await answer($)
    let go = () => {}
    const gate = new Promise<void>(r => (go = r))
    const slow = () => (w.usageGate = gate)
    const end = () => $.turn.complete({ ...turn, answer: goOn('ok') })
    let a: Promise<unknown>
    if (first) {
      slow()
      a = press($, 'oto')
      await a
      await end()
    } else {
      slow()
      a = end()
      await drain()
      await press($, 'oto')
    }
    go()
    await a
    await drain()
    expect(w.submitted.map(x => x.slice(0, 60))).toEqual([HEAD.slice(0, 60)])
  })

test('Auto off and on again with no prompt of the person between asks for no second check; after a prompt it does', async ($, on) => {
  const w = talked()
  engine(on, w)
  await start($, w)
  await answer($)
  await press($, 'oto')
  await answer($)
  await press($, 'oto')
  await press($, 'oto')
  expect(checks(w).length).toBe(1)
  expect(sent(w).length).toBe(2)
  await press($, 'oto')
  await typedPrompt($, 'also add a search box')
  await answer($)
  await press($, 'oto')
  expect(checks(w).length).toBe(2)
})

test('Auto turned off before the check could go drops it', async ($, on) => {
  const w = talked()
  engine(on, w)
  await start($, w)
  await press($, 'oto', true)
  await press($, 'oto', true)
  await answer($)
  expect(w.submitted).toEqual([])
})

test('past the threshold a press renews as before, with no check; the next session gets none either', async ($, on) => {
  const w = planWorld()
  w.store[AUTO] = { ...OFF }
  engine(on, w)
  await start($, w)
  await answer($)
  await press($, 'oto')
  expect(clears(w)).toBe(1)
  expect(checks(w)).toEqual([])
  w.session = 's2'
  w.msg = 10_000
  w.store['bond:s2'] = { file: 'w.md', at: NOW }
  await answer($)
  expect(checks(w)).toEqual([])
})

test('a chat that does not drive the plan sends no check and says so', async ($, on) => {
  const w = talked()
  engine(on, w)
  await start($, w)
  await answer($)
  w.store[LEASE] = { session: 'other', token: 9, at: w.now }
  await press($, 'oto')
  expect(w.submitted).toEqual([])
})

// a chat with no plan file yet
const PLANLESS = 'taskpass (Auto, not the person): the person has just pressed Auto in this chat, which starts the work agreed here.'
const free = (over: Partial<World> = {}) => {
  const w = runWorld({ files: {}, transcript: jl(aSaid('a', { type: 'text', text: 'We agreed on two things.' })), ...over })
  delete w.store['bond:s1']
  delete w.store[AUTO]
  return w
}

test('a press in a chat with no plan file asks it to write one, and that plan runs once it is there, with no second check', async ($, on) => {
  const w = free()
  engine(on, w)
  await start($, w)
  await press($, 'oto')
  expect(w.submitted.length).toBe(1)
  expect(w.submitted[0]!.startsWith(PLANLESS)).toBe(true)
  expect(w.asUser).toEqual([false])
  expect(w.toasts).toEqual(['taskpass: asked this chat to write its plan. Auto starts once the plan is ready'])
  w.files = { 'w.md': ['# w', '', '- [ ] 1. first', '- [ ] 2. second', ''].join(nl) }
  await write($, 'C:/repo/.task/w.md')
  await settle()
  expect(bond(w)).toBe('w.md')
  expect(sent(w)).toEqual([])
  await answer($)
  expect(checks(w)).toEqual([])
  expect(sent(w)).toEqual(['continue from .task/w.md: 1. first'])
})

test('with no plan file, a press that cannot ask for one says the real reason and what to do, and sends nothing', async ($, on) => {
  const w = free({ transcript: undefined })
  engine(on, w)
  await start($, w)
  const said = async (isWorking = false) => {
    w.toasts.length = 0
    await press($, 'oto', isWorking)
    expect(w.submitted).toEqual([])
    expect(w.toasts.length).toBe(1)
    return w.toasts[0] ?? ''
  }
  expect(await said()).toBe('taskpass: Auto did not start: this chat has no work yet. Say what to do, or continue from .task/<name>.md, then press Auto')
  w.transcript = jl(aSaid('a', { type: 'text', text: 'Question: [person] which one? Suggestion: A' }))
  expect(await said()).toBe('taskpass: Auto did not start: Claude asked you something. Answer it, then press Auto')
  w.transcript = free().transcript
  expect(await said(true)).toBe('taskpass: Auto did not start: Claude is at work and this chat has no plan file yet. Press Auto when the turn ends')
  w.msg = 200_000
  await $.session.measure({} as any).catch(() => {})
  expect(await said()).toContain('this chat is past its threshold')
})

// a check that is owed and cannot go says what it waits for; "checking" stands only while Claude compares
const both = async ($: any, isWorking = false) => {
  const at = { plugin: 'taskpass', viewport: { columns: 200, rows: 30, isFullscreen: true } }
  const corner = await $.ui.mount({ ...at, surface: 'terminal', component: 'BesidePrompt', props: { maxColumns: 0, floatRows: 10, floatColumns: 200, isWorking } } as any)
  const line = ((await corner.find({ type: 'Client' } as any))?.props.props?.line ?? []) as { t: string; id?: string }[]
  await corner.unmount()
  const band = await $.ui.mount({ plugin: 'taskpass', surface: 'vscode', component: 'AbovePrompt', props: { hasSurvey: false, isWorking, maxRows: 10 } } as any)
  const marks = ((await band.findAll({ type: 'Svg' } as any)) as any[]).map(s => String(s.props.alt)).filter(a => /^(Auto|Check)\b/.test(a))
  const hint = (await band.find({ type: 'Text', text: /Plan check: / } as any))?.text ?? ''
  await band.unmount()
  return { terminal: line.find(s => s.id === 'auto')?.t, vscode: marks[0], hint }
}
const SERVER = [{ id: 'b1', type: 'shell', status: 'running', description: 'server', command: 'node s.mjs' }]

test('a pressed check that waits for a background call says so in both rows, and goes out once the call ended', async ($, on) => {
  const w = talked()
  engine(on, w)
  await start($, w)
  await stop($, 'It runs.', SERVER)
  await answer($, 'It runs.')
  await press($, 'oto')
  expect(checks(w)).toEqual([])
  const waits = await both($)
  expect([waits.terminal, waits.vscode]).toEqual(['check after work', 'Check after work'])
  expect(waits.hint).toContain('1 command or subagent of this chat still runs')
  // the turn that hears of the end
  await notify($, 'b1')
  const turns = await both($, true)
  expect([turns.terminal, turns.vscode]).toEqual(['check after turn', 'Check after turn'])
  expect(turns.hint).toContain('goes out when this turn ends')
  await stop($, 'It ended.', [])
  await answer($, 'It ended.')
  expect(checks(w).length).toBe(1)
  const runs = await both($, true)
  expect([runs.terminal, runs.vscode]).toEqual(['checking', 'Auto 25%'])
})

test('a pressed check behind a question says it waits for the person', async ($, on) => {
  const w = talked()
  engine(on, w)
  await start($, w)
  await press($, 'oto', true)
  await stop($, ASK('A'))
  await answer($, ASK('A'))
  expect(checks(w)).toEqual([])
  const held = await both($)
  expect([held.terminal, held.vscode]).toEqual(['HOLD', 'Check waits'])
  expect(held.hint).toContain('waiting for you: a question')
})
