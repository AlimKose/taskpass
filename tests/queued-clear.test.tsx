import { expect, test } from 'claude-code/testing'
import { AUTO, cleared, clears, drain, engine, goOn, LAST_SEED, logOf, notify, OK, planWorld, RUN, SEED, settle, slot, start, turn, typedPrompt } from './world.ts'
import type { World } from './world.ts'

const expire = async (w: World) => {
  w.now += 301_000
  for (const timer of (w.afters ?? []).splice(0)) timer.fire()
  await drain()
}

test('a real clear resets the home atom before the successor reads its hand-over', async ($, on) => {
  const w = planWorld()
  engine(on, w)
  let fresh = false
  on('state.get', async (_, e, next) => {
    const result = await next(e)
    if (!fresh || e.key !== 'home' || !result.value) return result
    return { value: { ...result.value, value: null } }
  })
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  expect(clears(w)).toBe(1)
  fresh = true
  await cleared($, w)
  expect(w.submitted).toEqual([OK(SEED)])
  expect(w.store['chatSettings:s2']).toBeDefined()
  expect([slot(w, 'handover'), slot(w, 'carry')]).toEqual([null, null])
})

test('a pending clear exposes no usable seed or settings to a folder-only reader or a new tab', async ($, on) => {
  const w = planWorld()
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  expect(clears(w)).toBe(1)
  // Earlier versions scanned both prefixes and required cwd at the top level.
  const exposed = Object.entries(w.store).filter(([key, v]) =>
    /^(handover|carry)(:|$)/.test(key) && typeof (v as any)?.cwd === 'string')
  expect(exposed).toEqual([])
  w.session = 'other'
  w.startedAt = w.now + 500
  await start($, w)
  expect(w.store['chatSettings:other']).toBeUndefined()
  expect(slot(w, 'carry')).toBeNull()
  expect(w.submitted).toEqual([])
  w.session = 's1'
  await start($, w)
  await cleared($, w)
  expect(w.submitted).toEqual([]) // switching away revoked the original request
})

test('a turn crossing a clear cannot request a second clear from the new session', async ($, on) => {
  const w = planWorld()
  engine(on, w)
  await start($, w)
  let release = () => {}
  w.storeGate = { op: 'get', key: AUTO, until: new Promise<void>(r => (release = r)) }
  const end = $.turn.complete(turn)
  await drain()
  expect(w.storeGate).toBeUndefined()
  w.session = 's2'
  w.store['bond:s2'] = w.store['bond:s1']
  release()
  await end
  await drain()
  expect([clears(w), slot(w, 'handover')]).toEqual([0, null])
})

test('a completed answer still belongs to the session its turn started in', async ($, on) => {
  const w = planWorld()
  engine(on, w)
  await start($, w)
  await $.turn.start({ text: 'work', turnId: 't' })
  w.store['bond:s2'] = w.store['bond:s1']
  await cleared($, w)
  await $.turn.complete(turn)
  await drain()
  expect([clears(w), w.store['seen:s2']]).toEqual([0, undefined])
})

test('a manual clear of another chat in the same folder takes neither the seed nor its settings', async ($, on) => {
  const w = planWorld()
  engine(on, w)
  await start($, w)
  w.store.handover = { cwd: w.cwd, at: w.now, via: 'clear', from: 'other', text: SEED, file: 'w.md', goal: null }
  w.store.carry = { cwd: w.cwd, at: w.now, from: 'other', settings: { mode: 'all', threshold: 100_000, renew: 'clear' } }
  await cleared($, w)
  expect(w.submitted).toEqual([])
  expect(w.store.handover).toBeDefined()
  expect(w.store.carry).toBeDefined()
})

for (const action of ['late', 'draft', 'off', 'new prompt', 'changed file', 'expired']) {
  test('a queued clear arrives after five minutes: ' + action, async ($, on) => {
    const w = planWorld({ surfaces: ['terminal'] })
    engine(on, w)
    await start($, w)
    await $.turn.complete(turn)
    await drain()
    expect(clears(w)).toBe(1)
    await expire(w)
    expect((w.store[AUTO] as any).on).toBe(true)
    if (action === 'draft') w.box = 'mine'
    if (action === 'off') w.store[AUTO] = { ...(w.store[AUTO] as any), on: false }
    if (action === 'new prompt') await typedPrompt($, 'stop')
    if (action === 'changed file') w.file = w.file.replace('2. b', '2. another')
    w.now += action === 'expired' ? 31 * 60_000 : 10 * 60_000
    await cleared($, w)
    await cleared($, w)
    expect(w.submitted.filter(x => x !== 'stop')).toEqual(action === 'late' ? [OK(SEED)] : [])
    expect(clears(w)).toBe(1)
    if (action === 'draft') expect(w.box).toBe('mine')
  })
}

// the report of a background job runs a turn of the sending chat before its queued clear (seen 2026-12-29: 18 minutes, plan changed)
const MIN = 60_000
const behind = async ($: any, w: World, answer: string, over: { minutes?: number; done?: boolean; keep?: boolean } = {}) => {
  await notify($, 'b1')
  await $.turn.start({ text: 'report', turnId: 'b' })
  const end = w.now + (over.minutes ?? 17) * MIN
  for (;;) {
    const timer = (w.afters ?? []).filter(x => x.at <= end).sort((a, b) => a.at - b.at)[0]
    if (timer === undefined) break
    w.afters = w.afters!.filter(x => x !== timer)
    w.now = Math.max(w.now, timer.at)
    timer.fire()
    for (let i = 0; i < 5; i++) await settle()
  }
  w.now = end
  if (over.keep !== true) w.file = w.file.replace('- [ ] 2. b', '- [x] 2. b')
  await $.classic.Stop({ hook_event_name: 'Stop', stop_hook_active: false, session_id: 's1', transcript_path: 't', cwd: 'C:/repo', last_assistant_message: answer } as any)
  await drain()
  if (over.done === true) {
    await $.turn.complete({ ...turn, answer, turnId: 'b' })
    await drain()
  }
}
const queued = async ($: any, on: any) => {
  const w = planWorld({ surfaces: ['terminal'], afters: [] })
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  expect(clears(w)).toBe(1)
  return w
}
// the report itself is a prompt too
const said = (w: World) => w.submitted.filter(x => !x.startsWith('<task-notification>'))
const isOn = (w: World) => (w.store[AUTO] as { on: boolean }).on
const THIRD = ['continue from .task/w.md: 3. c', LAST_SEED, 'second'].join(String.fromCharCode(10))

for (const [name, over] of [
  ['the clear lands before its turn end is heard', {}],
  ['its turn end is heard first', { done: true }],
  ['it took one minute', { minutes: 1 }],
  ['it took longer than a clear may wait', { minutes: 45, done: true }],
] as const)
  test(`a turn behind a queued clear hands over its own answer and the next step: ${name}`, async ($, on) => {
    const w = await queued($, on)
    await behind($, w, goOn('second'), over)
    w.now += MIN
    await cleared($, w)
    expect([said(w), clears(w), isOn(w)]).toEqual([[THIRD], 1, true])
    expect(slot(w, 'handover')).toBeNull()
  })

for (const [name, answer, box] of [
  ['wait', 'second\n<!-- Auto: wait -->', 'continue from .task/w.md'],
  ['a question', goOn('❓ [person] Which one? Suggestion: a, because b.'), 'Which one?'],
] as const)
  test(`a turn behind a queued clear that ends on ${name} sends nothing: the plan stands in the prompt box`, async ($, on) => {
    const w = await queued($, on)
    await behind($, w, answer, { done: true })
    w.now += MIN
    await cleared($, w)
    expect([said(w), isOn(w)]).toEqual([[], true])
    expect(w.fills.length).toBe(1)
    expect(w.fills[0]).toContain('continue from .task/w.md')
    expect(w.fills[0]).toContain(box)
  })

test('a turn behind a queued clear after which the plan waits for another one: the hold is the plan, not its findings', async ($, on) => {
  const w = await queued($, on)
  w.store[RUN] = { sent: 3, same: 0, open: 1, why: null, found: 3 }
  const file = ['# w', '', 'Blocked-by: s4', '', w.file.slice(w.file.indexOf('## HANDOFF')).replace(/- \[ \]/g, '- [x]'), '## Findings', '- [ ] F-1. a gap', ''].join('\n')
  w.files = { 'w.md': file, 's4·other.md': '# o\n\n- [ ] 1. open\n' }
  await behind($, w, goOn('second'), { done: true, keep: true })
  w.now += MIN
  await cleared($, w)
  expect([said(w), logOf(w, 's2')]).toEqual([[], [['none', 'onhold']]])
})

test('a late clear whose plan another chat changed sends nothing and leaves a record of why', async ($, on) => {
  const w = await queued($, on)
  await behind($, w, goOn('second'))
  w.file = w.file.replace('3. c', '3. another')
  w.now += 10 * MIN
  await cleared($, w)
  expect(said(w)).toEqual([])
  expect(w.store['autoLog:s2']).toMatchObject([{ route: 'none', error: 'untaken' }])
})
