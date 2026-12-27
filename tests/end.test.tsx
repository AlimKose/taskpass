// The end of a plan: one last prompt asks for defects nobody wrote down, held findings are counted, and with Auto off open ones are named.
import { expect, test } from 'claude-code/testing'
import { asChat, AUTO, clears, drain, engine, mount, nl, prompt, runWorld, sent, start, turn, typedPrompt, goOn } from './world.ts'
import type { World } from './world.ts'

const HEAD = 'taskpass (Auto, not the person): every step of .task/w.md is closed.'
const HELD_HEAD = 'taskpass (Auto, not the person): no step of .task/w.md can go on now, each is closed or on hold.'
const heldAsks = (w: World) => w.submitted.filter(t => t.startsWith(HELD_HEAD))
const asksOf = (w: World) => w.submitted.filter(t => t.startsWith(HEAD))
const DONE = ['# w', '', '- [x] 1. a', '- [x] 2. b', ''].join(nl)
const LAST = ['# w', '', '- [x] 1. a', '- [ ] 2. b', ''].join(nl)
const found = (...rows: string[]) => ['## Findings', ...rows, ''].join(nl)
const OFF_TOAST = 'taskpass: Auto chat is off, the plan has no open step left'
const isOn = (w: World) => (w.store[AUTO] as { on: boolean }).on
const setOff = (w: World) => void (w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 })
const answer = async ($: any, text = 'ok') => {
  await $.turn.complete({ ...turn, answer: goOn(text) })
  await drain()
}
const hint = async ($: any) => {
  const band = await mount($, 'vscode')
  const text = JSON.stringify(await band.find({ type: 'Box', key: 'hint-oto' } as any))
  await band.unmount()
  return text
}

test('the last step closed: one prompt asks for defects never written down, as taskpass; none there, Auto stops and asks no more', async ($, on) => {
  const w = runWorld({ file: DONE })
  engine(on, w)
  await start($, w)
  await answer($)
  expect(w.submitted).toEqual(asksOf(w))
  expect(asksOf(w).length).toBe(1)
  expect(asksOf(w)[0]).toContain('`## Findings`')
  expect(w.asUser).toEqual([false])
  expect(isOn(w)).toBe(true)
  expect(w.toasts).toEqual([])
  await answer($, 'None.')
  expect(asksOf(w).length).toBe(1)
  expect(isOn(w)).toBe(false)
  expect(w.toasts).toEqual([OFF_TOAST])
})

test('a finding the answer added goes out as the next step; closed, Auto stops with no second ask', async ($, on) => {
  const w = runWorld({ file: DONE })
  engine(on, w)
  await start($, w)
  await answer($)
  w.file = DONE + found('- [ ] The logo is blurred')
  await answer($)
  expect(sent(w)).toEqual(['continue from .task/w.md: The logo is blurred'])
  w.file = DONE + found('- [x] The logo is blurred')
  await answer($)
  expect(asksOf(w).length).toBe(1)
  expect(isOn(w)).toBe(false)
  expect(w.toasts).toEqual([OFF_TOAST])
})

test('findings already there go first, the ask comes after them', async ($, on) => {
  const w = runWorld({ file: DONE + found('- [ ] one') })
  engine(on, w)
  await start($, w)
  await answer($)
  expect(w.submitted).toEqual(['continue from .task/w.md: one'])
  w.file = DONE + found('- [x] one')
  await answer($)
  expect(asksOf(w).length).toBe(1)
})

test('only held findings left: the ask first, then the row and one toast give their count and first reason, and Auto stays on', async ($, on) => {
  const w = runWorld({ file: DONE + found('- [ ] one (on hold: after the review)', '- [ ] two (on hold: a date)') })
  engine(on, w)
  await start($, w)
  await answer($)
  expect(asksOf(w).length).toBe(1)
  await answer($)
  await answer($)
  expect(asksOf(w).length).toBe(1)
  const text = 'every step is closed, 2 findings on hold: after the review'
  expect(w.toasts).toEqual([`taskpass: Auto ${text}`])
  expect(await hint($)).toContain(text)
  expect(isOn(w)).toBe(true)
})

// a plan whose open steps all wait: Auto stays on there, so the person's next prompt alone must not bring the ask back
const WAITS = LAST.replace('2. b', '2. b (on hold: a date)')
const WAITS3 = ['# w', '', '- [x] 1. a', '- [ ] 2. b (on hold: a date)', '- [ ] 3. c', ''].join(nl)

test('every open step on hold: one ask in its own words, then the row says why Auto waits, and it stays on', async ($, on) => {
  const w = runWorld({ file: WAITS + found('- [ ] one (on hold: x)') })
  engine(on, w)
  await start($, w)
  await answer($)
  expect(w.submitted).toEqual(heldAsks(w))
  expect(heldAsks(w).length).toBe(1)
  expect(heldAsks(w)[0]).toContain('`## Findings`')
  expect(w.asUser).toEqual([false])
  await answer($, 'None.')
  await answer($)
  expect(w.submitted.length).toBe(1)
  expect(w.toasts).toEqual(['taskpass: Auto on hold: a date'])
  expect(isOn(w)).toBe(true)
})

test('steps on hold: a finding the answer added goes out, and closed it brings no second ask', async ($, on) => {
  const w = runWorld({ file: WAITS })
  engine(on, w)
  await start($, w)
  await answer($)
  w.file = WAITS + found('- [ ] The logo is blurred')
  await answer($)
  expect(sent(w)).toEqual(['continue from .task/w.md: The logo is blurred'])
  w.file = WAITS + found('- [x] The logo is blurred')
  await answer($)
  expect(heldAsks(w).length).toBe(1)
  expect(w.submitted.length).toBe(2)
})

test('steps on hold: the person\'s prompts bring no new ask, a step closed since does', async ($, on) => {
  const w = runWorld({ file: WAITS })
  engine(on, w)
  await start($, w)
  await answer($)
  await answer($)
  for (let i = 0; i < 2; i++) {
    await typedPrompt($, 'what is this step for?')
    await answer($)
  }
  expect(heldAsks(w).length).toBe(1)
  w.file = WAITS3
  await answer($)
  expect(sent(w)).toEqual(['continue from .task/w.md: 3. c'])
  w.file = WAITS3.replace('- [ ] 3.', '- [x] 3.')
  await answer($)
  expect(heldAsks(w).length).toBe(2)
})

test('the ask at a hold does not spend the one at the end', async ($, on) => {
  const w = runWorld({ file: WAITS })
  engine(on, w)
  await start($, w)
  await answer($)
  await answer($)
  w.file = LAST
  await answer($)
  expect(sent(w)).toEqual(['continue from .task/w.md: 2. b'])
  w.file = DONE
  await answer($)
  expect([heldAsks(w).length, asksOf(w).length]).toEqual([1, 1])
  await answer($)
  expect(isOn(w)).toBe(false)
})

test('a plan with no step closed yet and every one on hold is not asked', async ($, on) => {
  const w = runWorld({ file: WAITS.replace('- [x] 1. a', '- [ ] 1. a (on hold: a date)') })
  engine(on, w)
  await start($, w)
  await answer($)
  expect(w.submitted).toEqual([])
  expect(w.toasts).toEqual(['taskpass: Auto on hold: a date'])
})

test('steps on hold: a question or a cron of this chat holds the ask, and Auto stays on', async ($, on) => {
  const w = runWorld({ file: WAITS })
  engine(on, w)
  await start($, w)
  await answer($, '❓ [person] Which one? Suggestion: A, because it is free')
  expect(w.submitted).toEqual([])
  await $.classic.Stop({ hook_event_name: 'Stop', stop_hook_active: false, session_id: 's', transcript_path: 't', cwd: 'C:/repo', last_assistant_message: goOn('ok'), background_tasks: [], session_crons: [{ id: 'c1' }] } as any)
  await answer($)
  expect(w.submitted).toEqual([])
  expect(isOn(w)).toBe(true)
})

test('a question, a running job or another driver holds the ask and Auto stays on; past the threshold it is still asked, in this chat', async ($, on) => {
  const w = runWorld({ file: DONE })
  engine(on, w)
  await start($, w)
  await answer($, '❓ [person] Which one? Suggestion: A, because it is free')
  expect(w.submitted).toEqual([])
  expect(isOn(w)).toBe(true)
  w.agents = [{ status: 'running' }]
  await answer($)
  expect(w.submitted).toEqual([])
  expect(isOn(w)).toBe(true)
  w.agents = []
  const lease = w.store['lease:c:/repo#w.md']
  w.store['lease:c:/repo#w.md'] = { session: 'other', token: 9, at: w.now }
  await answer($)
  expect(w.submitted).toEqual([])
  expect(isOn(w)).toBe(true)
  w.store['lease:c:/repo#w.md'] = lease
  w.msg = 900_000
  await answer($)
  expect(asksOf(w).length).toBe(1)
  expect(clears(w)).toBe(0)
  expect(w.opened).toEqual([])
})

test('a chat with its own cron is not asked: Auto stops as before', async ($, on) => {
  const w = runWorld({ file: DONE })
  engine(on, w)
  await start($, w)
  await $.classic.Stop({ hook_event_name: 'Stop', stop_hook_active: false, session_id: 's', transcript_path: 't', cwd: 'C:/repo', last_assistant_message: goOn('ok'), background_tasks: [], session_crons: [{ id: 'c1' }] } as any)
  await answer($)
  expect(w.submitted).toEqual([])
  expect(isOn(w)).toBe(false)
})

test('each chat is asked once for itself, and again only after the person spoke', async ($, on) => {
  const w = runWorld({ file: DONE })
  engine(on, w)
  await start($, w)
  await answer($)
  asChat(w, 's2', 2)
  w.store['bond:s2'] = { file: 'w.md', at: 0 }
  delete w.store['lease:c:/repo#w.md']
  await answer($)
  expect(asksOf(w).length).toBe(2)
  await answer($)
  expect(isOn(w)).toBe(false)
  await typedPrompt($, 'I added work')
  await drain()
  w.store[AUTO] = { on: true, max: 5, day: '', used: 0, lastAt: 0 }
  await answer($)
  expect(asksOf(w).length).toBe(3)
})

const CLOSES: [string, string, string[]][] = [
  ['open ones', found('- [ ] one', '- [ ] two', '- [x] three'), ['taskpass: every step is closed, 2 findings are open: Auto works them when you turn it on']],
  ['one open, one held', found('- [ ] one', '- [ ] two (on hold: a date)'), ['taskpass: every step is closed, 2 findings are open, 1 of them on hold (a date): Auto works them when you turn it on']],
  ['only held ones', found('- [ ] two (on hold: a date)'), ['taskpass: every step is closed, 1 finding is open, on hold: a date']],
  ['none open', found('- [x] three'), []],
]
for (const [name, tail, toasts] of CLOSES) test(`Auto off, the turn that closes the last step says how many findings are left: ${name}`, async ($, on) => {
  const w = runWorld({ file: LAST + tail })
  setOff(w)
  engine(on, w)
  await start($, w)
  await prompt($, 'go on')
  w.file = DONE + tail
  await answer($)
  await prompt($, 'thanks')
  await answer($)
  expect(w.toasts).toEqual(toasts)
  expect(w.submitted).toEqual([])
})

test('Auto on, or the mode Off, the count is not said', async ($, on) => {
  const w = runWorld({ file: LAST + found('- [ ] one') })
  engine(on, w)
  await start($, w)
  await prompt($, 'go on')
  w.file = DONE + found('- [ ] one')
  await answer($)
  expect(w.toasts).toEqual([])
  w.store['chatSettings:s1'] = { mode: 'off', threshold: 150_000, renew: 'tab', at: 2 }
  setOff(w)
  w.file = LAST + found('- [ ] one')
  await start($, w)
  await prompt($, 'go on')
  w.file = DONE + found('- [ ] one')
  await answer($)
  expect(w.toasts).toEqual([])
})
