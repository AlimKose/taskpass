// One chat drives a plan: the lease, its token and its loss.
import { expect, test } from 'claude-code/testing'
import type { World } from './world.ts'
import { asChat, block, cleared, engine, LEASE, lineFor, mount, nl, PLAN, runWorld, saves, sent, settle, start, STEP, stopWith, turn, typedPrompt, work, world } from './world.ts'

type Lease = { session: string; token: number; at: number }
const lease = (w: World) => w.store[LEASE] as Lease | undefined

test('I1 I3: a second chat told to continue a driven plan gets no Auto and saves no block; the driver keeps both', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await settle()
  expect(sent(w)).toEqual([STEP])
  // a second chat of the same folder, opened by hand a minute later, is told by the person to continue the same plan
  w.now += 60_000
  asChat(w, 's2', w.now)
  await start($, w)
  await $.prompt.submit({ text: 'continue from .task/w.md' })
  await settle()
  w.submitted = []
  work(w)
  await stopWith($, lineFor('w.md'))
  await $.turn.complete(turn)
  await settle()
  expect(sent(w)).toEqual([])
  expect(saves(w)).toEqual([])
  expect(w.toasts.some(t => t.includes('w.md') && t.includes('another chat'))).toBe(true)
  // the driver goes on
  w.now += 60_000
  asChat(w, 's1', 1)
  await $.turn.complete(turn)
  await settle()
  expect(sent(w)).toEqual([STEP])
  expect(lease(w)?.session).toBe('s1')
})

test("I2: a side-task chat's turn-end line naming a driven plan binds nothing, saves nothing, gets no Auto", async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await settle()
  expect(sent(w)).toEqual([STEP])
  // an unrelated task in the same repo; the model, primed by the SessionStart block, ends on a line for the plan
  w.now += 60_000
  asChat(w, 's3', w.now)
  await start($, w)
  await $.prompt.submit({ text: 'why does the login page answer 500?' })
  await settle()
  w.submitted = []
  const before = w.file
  await stopWith($, lineFor('w.md'))
  await $.turn.complete(turn)
  await settle()
  expect(w.store['bond:s3']).toBeUndefined()
  expect(saves(w)).toEqual([])
  expect(w.file).toBe(before)
  expect(sent(w)).toEqual([])
  expect(w.toasts.filter(t => t.includes('w.md') && t.includes('not saved'))).toHaveLength(1)
})

for (const msg of [40_000, 160_000])
  test(`I2: a turn-end line naming an existing plan no chat drives binds nothing and saves nothing, at ${msg} tokens`, async ($, on) => {
    const w = world({ msg, files: { 'w.md': PLAN, 'u.md': ['# u', '', '- [ ] 1. x', ''].join(nl) } })
    delete w.store['bond:s1']
    engine(on, w)
    await start($, w)
    await $.prompt.submit({ text: 'rename the config key' })
    await settle()
    w.submitted = []
    await stopWith($, lineFor('u.md'))
    await $.turn.complete(turn)
    await settle()
    expect(w.store['bond:s1']).toBeUndefined()
    expect(saves(w)).toEqual([])
    expect(w.files!['u.md']).toBe(['# u', '', '- [ ] 1. x', ''].join(nl))
    expect(sent(w)).toEqual([])
    expect(w.toasts.filter(t => t.includes('u.md') && t.includes('not saved'))).toHaveLength(1)
  })

test('I1 I2: a bound chat whose line names a plan another chat drives saves nothing there and keeps its bond; an undriven one is appended', async ($, on) => {
  const w = world({ msg: 40_000, files: { 'w.md': PLAN, 'x.md': block('b', '-') } })
  w.store['bond:s1'] = { file: 'x.md', at: 0 }
  w.store[LEASE] = { session: 's9', token: 3, at: w.now }
  engine(on, w)
  await start($, w)
  await stopWith($, lineFor('w.md'))
  expect(saves(w)).toEqual([])
  expect(w.toasts.filter(t => t.includes('.task/w.md') && t.includes('another chat'))).toHaveLength(1)
  expect((w.store['bond:s1'] as { file: string }).file).toBe('x.md')
  expect(lease(w)).toEqual({ session: 's9', token: 3, at: w.now - 0 })
  // the driver idles past the TTL: the line is an archive-append there, with no --supersede and no bind
  w.now += 31 * 60_000
  await stopWith($, lineFor('w.md'))
  expect(saves(w).map(a => a.slice(2))).toEqual([['.task/w.md']])
  expect((w.store['bond:s1'] as { file: string }).file).toBe('x.md')
})

test('I4: a driver idle past the TTL loses the lease to a chat the person names it in; woken, it neither saves nor sends', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await settle()
  const first = lease(w)
  expect(first?.session).toBe('s1')
  // s1 idles past the 30 min TTL; a person tells a new chat to take the plan
  w.now += 31 * 60_000
  asChat(w, 's2', w.now)
  await start($, w)
  await $.prompt.submit({ text: 'continue from .task/w.md' })
  await settle()
  expect(lease(w)?.session).toBe('s2')
  expect(lease(w)!.token).toBeGreaterThan(first!.token)
  // the expired driver's next turn end: no block over the new driver's, no Auto
  w.now += 60_000
  asChat(w, 's1', 1)
  w.submitted = []
  w.runs = []
  work(w)
  await stopWith($, lineFor('w.md'))
  await $.turn.complete(turn)
  await settle()
  expect(saves(w)).toEqual([])
  expect(sent(w)).toEqual([])
  expect(lease(w)?.session).toBe('s2')
  // the new driver goes on
  w.now += 60_000
  asChat(w, 's2', w.now - 2 * 60_000)
  await $.turn.complete(turn)
  await settle()
  expect(sent(w)).toEqual([STEP])
})

test('I1 I4: a reload of the driver keeps its lease and token; a chat that names the plan meanwhile does not take it', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await settle()
  const first = lease(w)
  expect(first?.session).toBe('s1')
  // a reload: the same session starts again
  w.now += 60_000
  await start($, w)
  expect(lease(w)?.session).toBe('s1')
  expect(lease(w)?.token).toBe(first?.token)
  // meanwhile another chat names the plan
  asChat(w, 's2', w.now)
  await start($, w)
  await $.prompt.submit({ text: 'continue from .task/w.md' })
  await settle()
  w.submitted = []
  work(w)
  await $.turn.complete(turn)
  await settle()
  expect(sent(w)).toEqual([])
  w.now += 60_000
  asChat(w, 's1', 1)
  await $.turn.complete(turn)
  await settle()
  expect(sent(w)).toEqual([STEP])
  expect(lease(w)?.token).toBe(first?.token)
})

test('I1: neither an unaddressed tab nor a concurrent chat takes the lease or prompt', async ($, on) => {
  const w = world()
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  expect(w.opened).toEqual(['vscode://anthropic.claude-code/open?windowId=4'])
  // before taskpass's tab starts, the person opens a chat by hand in the same folder; then the tab starts
  asChat(w, 'hand', w.now + 1_000)
  w.now += 2_000
  await start($, w)
  asChat(w, 'tab', w.now + 1_000)
  w.now += 2_000
  await start($, w)
  expect(w.submitted).toEqual([])
  const takers = ['hand', 'tab'].filter(s => (w.store[`bond:${s}`] as { file?: string } | undefined)?.file === 'w.md')
  expect(takers).toEqual([])
  expect(lease(w)?.session).not.toBe('hand')
  expect(lease(w)?.session).not.toBe('tab')
  // Only an explicit prompt names the new driver.
  await typedPrompt($, 'continue from .task/w.md')
  await settle()
  expect(lease(w)?.session).toBe('tab')
  // the chat that handed over ends one more turn
  asChat(w, 's1', 1)
  w.now += 60_000
  w.runs = []
  w.submitted = []
  w.opened = []
  await stopWith($, lineFor('w.md'))
  await $.turn.complete(turn)
  await settle()
  expect(saves(w)).toEqual([])
  expect(w.opened).toEqual([])
  expect(sent(w)).toEqual([])
})

// the lease's own edges
test('a session end frees the lease; the next chat to bind takes it with a higher token, the ended one gets it back only free', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  on('session.end', (_: unknown, e: { sessionId: string }) => ({ sessionId: e.sessionId }))
  await start($, w)
  await $.turn.complete(turn)
  await settle()
  const first = lease(w)
  expect(first?.session).toBe('s1')
  await $.session.end({ reason: 'prompt_input_exit', sessionId: 's1', resume: { id: 's1' } } as any)
  expect(lease(w)?.at).toBe(0)
  expect(lease(w)?.token).toBe(first?.token)
  w.now += 60_000
  asChat(w, 's2', w.now)
  await start($, w)
  await $.prompt.submit({ text: 'continue from .task/w.md' })
  await settle()
  expect(lease(w)?.session).toBe('s2')
  expect(lease(w)!.token).toBe(first!.token + 1)
})

// session.end is cut after 1.5 s (measured on 2.1.358): on a loaded machine the ended chat's own write does not land
test('a /clear whose session end could not free the lease: the chat after it frees it, and any chat may take the plan', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  on('session.end', (_: unknown, e: { sessionId: string }) => ({ sessionId: e.sessionId }))
  await start($, w)
  await $.turn.complete(turn)
  await settle()
  const first = lease(w)
  expect(first?.session).toBe('s1')
  w.refuse = LEASE
  await $.session.end({ reason: 'clear', sessionId: 's1', resume: { id: 's1' } } as any)
  delete w.refuse
  expect(lease(w)?.at).toBeGreaterThan(0)
  w.now += 6_000
  await cleared($, w)
  expect(lease(w)).toEqual({ session: 's1', token: first!.token, at: 0 })
  await $.prompt.submit({ text: 'continue from .task/w.md' })
  await settle()
  expect(lease(w)?.session).toBe('s2')
  expect(lease(w)!.token).toBe(first!.token + 1)
})

test('a /clear leaves the lease of a plan another chat drives as it is', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  const other = { session: 's9', token: 7, at: w.now }
  w.store[LEASE] = { ...other }
  await cleared($, w)
  expect(lease(w)).toEqual(other)
})

test('a chat told to continue a plan its folder does not hold keeps no lease on it once the bond is gone', async ($, on) => {
  const w = world({ msg: 40_000, files: { 'w.md': PLAN } })
  delete w.store['bond:s1']
  engine(on, w)
  await start($, w)
  await $.prompt.submit({ text: 'continue from .task/far.md' })
  await settle()
  await $.turn.complete(turn)
  await settle()
  expect(w.store['bond:s1']).toBeUndefined()
  expect((w.store['lease:c:/repo#far.md'] as Lease | undefined)?.at ?? 0).toBe(0)
})

test('a plan file away for more than a minute lets the lease go with the bond', async ($, on) => {
  const w = world({ msg: 40_000, files: { 'w.md': PLAN } })
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await settle()
  expect(lease(w)?.session).toBe('s1')
  delete w.files!['w.md']
  await $.turn.complete(turn)
  await settle()
  expect(lease(w)?.at).toBeGreaterThan(0)
  w.now += 61_000
  await $.turn.complete(turn)
  await settle()
  expect(w.store['bond:s1']).toBeUndefined()
  expect(lease(w)?.at).toBe(0)
})

test('a store that refuses the lease write counts as not held: no send, no save; the next turn end that gets it sends', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  w.refuse = LEASE
  await start($, w)
  work(w)
  await stopWith($, lineFor('w.md'))
  await $.turn.complete(turn)
  await settle()
  expect(sent(w)).toEqual([])
  expect(saves(w)).toEqual([])
  expect(lease(w)).toBeUndefined()
  delete w.refuse
  w.now += 60_000
  work(w)
  await $.turn.complete(turn)
  await settle()
  expect(sent(w)).toEqual([STEP])
  expect(lease(w)?.session).toBe('s1')
})

test('the Auto hover row of a chat that does not drive names the hold and the driver', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await settle()
  w.store[LEASE] = { ...lease(w)!, title: 'ab-w-1' }
  w.now += 60_000
  asChat(w, 's2', w.now)
  await start($, w)
  await $.prompt.submit({ text: 'continue from .task/w.md' })
  await settle()
  work(w)
  await $.turn.complete(turn)
  await settle()
  const band = await mount($, 'vscode')
  const text = JSON.stringify(await band.find({ type: 'Box', key: 'hint-oto' } as any))
  expect(text).toContain('another chat drives this plan')
  expect(text).toContain('driver: ab-w-1')
  await band.unmount()
})
