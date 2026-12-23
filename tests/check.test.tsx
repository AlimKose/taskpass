// The check at a press of Auto: the chat compares its plan file with the conversation before the first step goes out.
import { expect, test } from 'claude-code/testing'
import { AUTO, clears, drain, engine, jl, LEASE, NOW, nl, planWorld, press, RUN, runWorld, sent, settle, start, T42, turn, typedPrompt, aSaid, bond, write } from './world.ts'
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
  await $.turn.complete({ ...turn, answer: text })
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
    'Then check the plan itself, by reading only',
    'still fits the code and git as they are now',
    'needs no step below it',
    'a check that can fail',
    'the person, an approval or a secret',
    'Look at a closed box again only where an open step builds on it',
    'one after another, perhaps with nobody there to ask',
    'Change only .task/w.md and start no step',
    // two of two live chats asked about steps they had put on hold, and a question stops the run before its free steps
    'A question stops Auto: ask one only when no step can go before its answer',
  ])
    expect(text).toContain(part)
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
    const end = () => $.turn.complete({ ...turn, answer: 'ok' })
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

test('with no plan file, a chat that has not answered, one that waits on a question or one at work gets the old toast and no prompt', async ($, on) => {
  const w = free({ transcript: undefined })
  engine(on, w)
  await start($, w)
  await press($, 'oto')
  w.transcript = jl(aSaid('a', { type: 'text', text: 'Question: [person] which one? Suggestion: A' }))
  await press($, 'oto')
  w.transcript = free().transcript
  await press($, 'oto', true)
  expect(w.submitted).toEqual([])
  expect(w.toasts.length).toBe(3)
  expect(w.toasts.every(t => t.startsWith('taskpass: Auto needs a handoff file bound to this chat'))).toBe(true)
})
