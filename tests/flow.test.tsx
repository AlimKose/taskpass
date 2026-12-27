// What a press of Auto shows until the plan is checked, the plan it finds in a chat with none bound, and the Tasks badge.
import { expect, test } from 'claude-code/testing'
import { AUTO, aSaid, bash, bond, drain, engine, hasButton, jl, label, LEASE, lineFor, mount, nl, NOW, PLAN, press, runWorld, sent, start, stopWith, turn, typedPrompt, write, goOn } from './world.ts'
import type { World } from './world.ts'

const OFF = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
const isOn = (w: World) => (w.store[AUTO] as { on: boolean } | undefined)?.on === true
const CHECK = 'taskpass (Auto, not the person): the person has just turned Auto on in this chat'
// whose act it answers: a chat told "change no file yet" refused the ask without it (live, 2026-12-22)
const PLANLESS = 'taskpass (Auto, not the person): the person has just pressed Auto in this chat, which starts the work agreed here.'
const said = (text: string) => jl(aSaid('a', { type: 'text', text }))
const talked = (over: Partial<World> = {}) => {
  const w = runWorld(over)
  w.store[AUTO] = { ...OFF }
  return w
}
const free = (over: Partial<World> = {}) => {
  const w = runWorld({ files: {}, transcript: said('We agreed on two things.'), ...over })
  delete w.store['bond:s1']
  delete w.store[AUTO]
  return w
}
// the end of a turn as the engine runs it: the Stop hook, then the turn's end
const answer = async ($: any, text = 'ok') => {
  await stopWith($, text)
  await $.turn.complete({ ...turn, answer: goOn(text) })
  await drain()
}
// the drawing that stands for a text, or null when the plain button is there
const drawing = async ($: any, alt: RegExp) => {
  const band = await mount($, 'vscode')
  const hit = ((await band.findAll({ type: 'Svg' } as any)) as any[]).find(x => alt.test(x.props.alt))
  await band.unmount()
  return hit === undefined ? null : { alt: hit.props.alt as string, source: hit.props.source as string }
}
const auto = ($: any) => drawing($, /^(Auto|Check)/)
const edge = async ($: any, key: string) => {
  const band = await mount($, 'vscode')
  const color = ((await band.find({ type: 'Box', key } as any)) as any)?.props.borderColor
  await band.unmount()
  return color
}
const RED = '#E5484D'
const YELLOW = '#B7791F'
const GREEN = '#2E9E44'
const fire = async (w: World, ms: number) => {
  for (const t of (w.afters ?? []).filter(x => x.ms === ms)) t.fire()
  await drain()
}

test('a press shows the check by what happened: red when asked, yellow when the chat works on it and when the plan changes, three green flashes once it reads as a plan, then the button', async ($, on) => {
  const w = talked()
  engine(on, w)
  await start($, w)
  await answer($)
  expect(await auto($)).toBeNull()
  await press($, 'oto')
  expect(w.submitted[0]!.startsWith(CHECK)).toBe(true)
  let d = (await auto($))!
  expect(d.alt).toBe('Auto 25%')
  expect(d.source).toContain('dur="3s"')
  expect(d.source).toContain(RED)
  expect(d.source).toContain('repeatCount="indefinite"')
  expect(await label($, 'oto')).toBe('×')
  expect(await edge($, 'row-auto')).toBe('promptBorder')
  await $.tool.call({ tool: 'Read', file_path: 'C:/repo/.task/w.md' } as any)
  await drain()
  d = (await auto($))!
  expect(d.alt).toBe('Auto 50%')
  expect(d.source).toContain(YELLOW)
  w.file = w.file.replace('- [ ] 3. c', '- [ ] 3. c' + nl + '- [ ] 4. left out')
  await write($, 'C:/repo/.task/w.md')
  await drain()
  d = (await auto($))!
  expect(d.alt).toBe('Auto 75%')
  expect(d.source).toContain(YELLOW)
  // the boxes the chat wrote are on the row before its turn ends
  expect(await label($, 'tasks')).toBe('Tasks 1/4')
  expect(sent(w)).toEqual([])
  await answer($)
  d = (await auto($))!
  expect(d.alt).toBe('Auto 100%')
  expect(d.source).toContain(GREEN)
  expect(d.source).toContain('repeatCount="3"')
  expect(sent(w)).toEqual(['continue from .task/w.md: 2. b wrapped'])
  // three calm flashes, 4.8 s, and the drawing goes after them
  expect(d.source).toContain('dur="1.6s"')
  await fire(w, 5_000)
  expect(await auto($)).toBeNull()
  // the step Auto sent is its one act; the check the press asked for is none
  expect(await label($, 'oto')).toBe('Auto 1/5')
  expect(await edge($, 'row-auto')).toBe('promptBorder')
})

test('a press while the chat works says what the check waits for until it goes; × turns Auto off and the button is back', async ($, on) => {
  const w = talked()
  engine(on, w)
  await start($, w)
  await answer($)
  await press($, 'oto', true)
  expect((await auto($))?.alt).toBe('Check after turn')
  await answer($)
  expect((await auto($))?.alt).toBe('Auto 25%')
  await press($, 'oto', true)
  expect(isOn(w)).toBe(false)
  expect(await auto($)).toBeNull()
  // the check has gone out and nothing was said since
  expect(await label($, 'oto')).toBe('Auto ready 0/5')
})

test('a check that ends on a question is no approval: yellow at 90 %, no step; the answer to it approves', async ($, on) => {
  const w = talked()
  engine(on, w)
  await start($, w)
  await answer($)
  await press($, 'oto')
  await answer($, 'Question: [person] keep step 3? Suggestion: yes')
  let d = (await auto($))!
  expect(d.alt).toBe('Auto 90%')
  expect(d.source).toContain(YELLOW)
  expect(sent(w)).toEqual([])
  await typedPrompt($, 'yes, keep it')
  await answer($)
  d = (await auto($))!
  expect(d.alt).toBe('Auto 100%')
  expect(sent(w).length).toBe(1)
})

test('a plan the code still cannot read after the check stays red, sends no step, and goes green once a later turn mends it', async ($, on) => {
  const LIST = ['# w', '', '## Steps', '1. first', '2. second', '3. third', ''].join(nl)
  const w = talked({ file: LIST })
  engine(on, w)
  await start($, w)
  await answer($)
  await press($, 'oto')
  await answer($)
  const d = (await auto($))!
  expect(d.alt).toBe('Auto: plan not ready')
  expect(d.source).toContain(RED)
  expect(sent(w)).toEqual([])
  w.file = PLAN
  await typedPrompt($, 'write them as boxes')
  await answer($)
  expect((await auto($))?.alt).toBe('Auto 100%')
  expect(sent(w).length).toBe(1)
})

test('Tasks is on the row with Auto off, dim with no plan, and red with its frame where Auto cannot read the plan', async ($, on) => {
  const w = talked()
  engine(on, w)
  await start($, w)
  const alarm = () => drawing($, /^Tasks /)
  expect(await label($, 'tasks')).toBe('Tasks 1/3')
  expect(await alarm()).toBeNull()
  w.file = ['# w', '', '## Steps', '1. first', '2. second', '3. third', ''].join(nl)
  await answer($)
  let d = (await alarm())!
  expect(d.alt).toBe('Tasks 0/0')
  expect(d.source).toContain(RED)
  expect(d.source).toContain('<rect')
  expect(d.source).toContain('dur="3s"')
  // the picture takes no press: the button beside it opens the list
  expect(await label($, 'tasks')).toBe('▸')
  w.file = ['# w', 'Order: B2, A1', '', '- [ ] A1. a', '- [ ] B2. b', ''].join(nl)
  await answer($)
  d = (await alarm())!
  expect(d.alt).toBe('Tasks 0/2')
  // a note with no list in it is no plan gone wrong
  w.file = ['# w', '', 'Only a note.', ''].join(nl)
  await answer($)
  expect(await alarm()).toBeNull()
  expect(await label($, 'tasks')).toBe('Tasks 0/0')
  delete w.store['bond:s1']
  await answer($)
  expect(await alarm()).toBeNull()
  expect(await label($, 'tasks')).toBe('Tasks -')
  w.store['chatSettings:s1'] = { mode: 'off', threshold: 150_000, renew: 'clear', at: 1 }
  await start($, w)
  expect(await hasButton($, 'tasks')).toBe(false)
})

// seen in a live chat, 2026-12-22: the plan was there, the chat was not bound to it
test('a press of grey Auto takes the plan of the last handoff line, binds the chat and starts the check', async ($, on) => {
  const w = free({ files: { 'w.md': PLAN, 'other.md': PLAN } })
  engine(on, w)
  await start($, w)
  await answer($, lineFor('w.md'))
  expect(bond(w)).toBeNull()
  await answer($, 'Paste this into a new chat.')
  await press($, 'oto')
  expect(bond(w)).toBe('w.md')
  expect(isOn(w)).toBe(true)
  expect(w.submitted.length).toBe(1)
  expect(w.submitted[0]!.startsWith(CHECK)).toBe(true)
  expect((await auto($))?.alt).toBe('Auto 25%')
})

test('a plan the last answer only names is taken when it changed since the chat started, not when it is older or another chat drives it', async ($, on) => {
  const w = free({ files: { 'w.md': PLAN }, transcript: said('The plan is in .task/w.md.') })
  engine(on, w)
  // the test disk gives a file the time of its text, a few thousand ms
  w.startedAt = NOW
  await start($, w)
  await press($, 'oto')
  expect(bond(w)).toBeNull()
  expect(w.submitted[0]!.startsWith(PLANLESS)).toBe(true)
  await answer($, 'no')
  w.startedAt = 1
  w.store[LEASE] = { session: 'other', token: 3, at: w.now }
  await typedPrompt($, 'and now')
  await press($, 'oto')
  expect(bond(w)).toBeNull()
  await answer($, 'no')
  delete w.store[LEASE]
  await typedPrompt($, 'and now?')
  await press($, 'oto')
  expect(bond(w)).toBe('w.md')
})

test('with no plan at all the chat is asked for one, and Auto starts by itself once the file reads as a plan', async ($, on) => {
  // the test disk gives a file the time of its text: the press must be older than that
  const w = free({ now: 1_000 })
  engine(on, w)
  await start($, w)
  await press($, 'oto')
  expect(w.submitted.length).toBe(1)
  expect(w.submitted[0]!.startsWith(PLANLESS)).toBe(true)
  expect((await auto($))?.alt).toBe('Auto 25%')
  w.tool = () => {
    w.files = { 'w.md': ['# w', '', '- [ ] 1. first', '- [ ] 2. second', ''].join(nl) }
    return { result: {} }
  }
  // through a script that never spells the folder out: the answer's own line names the file, the disk says it is new
  await bash($, 'python plan.py')
  await drain()
  expect(bond(w)).toBeNull()
  await answer($, lineFor('w.md').replace('Next: b', 'Next: 1. first'))
  expect(bond(w)).toBe('w.md')
  expect(isOn(w)).toBe(true)
  expect(w.submitted.filter(t => t.startsWith(CHECK))).toEqual([])
  expect(sent(w)).toEqual(['continue from .task/w.md: 1. first'])
  expect((await auto($))?.alt).toBe('Auto 100%')
})

test('asked for a plan and nothing was agreed: no file, Auto stays off and the row goes back to grey', async ($, on) => {
  const w = free()
  engine(on, w)
  await start($, w)
  await press($, 'oto')
  await answer($, 'Nothing was agreed yet.')
  expect(bond(w)).toBeNull()
  expect(await auto($)).toBeNull()
  expect(await label($, 'oto')).toBe('Auto')
  expect(w.toasts.at(-1)).toBe('taskpass: this chat wrote no plan file, Auto stays off')
})

test('a plan asked for whose first step names prod starts Auto and waits there', async ($, on) => {
  const w = free()
  engine(on, w)
  await start($, w)
  await press($, 'oto')
  w.files = { 'w.md': ['# w', '', '- [ ] 1. deploy to prod', ''].join(nl) }
  await write($, 'C:/repo/.task/w.md')
  await answer($)
  expect(isOn(w)).toBe(true)
  expect(sent(w)).toEqual([])
})

test('Tasks is red too when boxes left the plan, until a turn that loses none, and when the plan file cannot be read', async ($, on) => {
  const w = talked({ file: ['# w', '', '- [x] 1. set up', '- [ ] 2. write the login form', '- [ ] 3. measure the load time', ''].join(nl) })
  engine(on, w)
  await start($, w)
  const alarm = () => drawing($, /^Tasks /)
  await answer($)
  expect(await alarm()).toBeNull()
  await typedPrompt($, 'go on')
  w.file = ['# w', '', '- [x] 1. set up', '- [ ] 2. write the login form', ''].join(nl)
  await answer($)
  const d = (await alarm())!
  expect(d.alt).toBe('Tasks 1/2 · 1 box gone')
  expect(d.source).toContain(RED)
  expect(d.source).toContain('dur="3s"')
  await answer($)
  expect(await alarm()).toBeNull()
  // grown past the size taskpass reads
  w.size = 2_000_000
  await answer($)
  expect((await alarm())?.alt).toBe('Tasks -')
})

// a plan is written anew by a script, held by another program or checked out again: for a moment there is none to read. The chat lost its
// plan there without a word, and Auto with it
test('a plan file that is away for a moment keeps its chat and Auto; away for more than a minute it lets go', async ($, on) => {
  const w = talked({ files: { 'w.md': PLAN } })
  w.store[AUTO] = { ...(w.store[AUTO] as object), on: true }
  engine(on, w)
  await start($, w)
  const alarm = () => drawing($, /^Tasks /)
  expect(await alarm()).toBeNull()
  delete w.files!['w.md']
  await answer($)
  expect(sent(w)).toEqual([])
  expect((await alarm())?.alt).toBe('Tasks -')
  expect(w.store['bond:s1']).toBeDefined()
  w.now += 30_000
  w.files!['w.md'] = PLAN
  await answer($)
  expect(await alarm()).toBeNull()
  expect(sent(w).length).toBe(1)
  delete w.files!['w.md']
  await answer($)
  w.now += 61_000
  await answer($)
  expect(w.store['bond:s1']).toBeUndefined()
  expect(await alarm()).toBeNull()
})
