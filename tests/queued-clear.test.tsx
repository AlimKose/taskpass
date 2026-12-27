import { expect, test } from 'claude-code/testing'
import { AUTO, cleared, clears, drain, engine, OK, planWorld, SEED, slot, start, turn, typedPrompt } from './world.ts'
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
