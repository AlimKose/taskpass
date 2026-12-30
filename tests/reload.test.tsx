// /reload-plugins with new code in an idle chat with Auto on: Auto decides once more, as at the last turn end. A chat opened anew does not,
// and what held the run then (a question, a stop, a wait) still holds it.
import { expect, test } from 'claude-code/testing'
import { ASK, AUTO, clears, drain, engine, goOn, lastLog, logOf, nl, planWorld, press, runWorld, sent, slot, start, turn, typedPrompt } from './world.ts'
import type { World } from './world.ts'

const WAIT = '<!-- Auto: wait -->'
const STOP = '<!-- Auto: stop -->'
const endOn = async ($: any, text: string) => {
  await $.classic.Stop({ hook_event_name: 'Stop', stop_hook_active: false, session_id: 's', transcript_path: 't', cwd: 'C:/repo', last_assistant_message: text })
  await $.turn.complete({ ...turn, answer: text })
  await drain()
}
// the timers a start set, fired in order; one that sets another is followed, {1..n} times
const look = async (w: World, n = 1) => {
  for (let i = 0; i < n; i++) {
    const t = w.afters?.pop()
    if (t === undefined) return
    w.now += t.ms
    t.fire()
    await drain()
  }
}
// every turn end past the threshold with Auto on leaves a record with its reason: one chat stood for hours with none (2026-12-24)
for (const [name, person, answer, hold] of [
  ['a stop of the person', true, `Yes.${nl}${STOP}`, 'stopped'],
  ['a wait of the answer to the person', true, `Done.${nl}${WAIT}`, 'wait'],
  ['a wait of the answer', false, `Later.${nl}${WAIT}`, 'wait'],
  ['an answer that did not say', false, 'Done.', 'unsaid'],
] as const)
  test(`${name} past the threshold is in the record`, async ($, on) => {
    const w = planWorld({ surfaces: ['terminal'] })
    engine(on, w)
    await start($, w)
    if (person) await typedPrompt($, 'stop')
    await endOn($, answer)
    expect(logOf(w)).toEqual([['none', hold]])
  })
test('a plan with every step on hold, past the threshold, is in the record', async ($, on) => {
  const w = planWorld({ surfaces: ['terminal'] })
  w.file = w.file.replace('- [ ] 2. b', '- [ ] 2. b (on hold: x)').replace('  wrapped' + nl, '').replace('- [ ] 3. c', '- [ ] 3. c (on hold: y)')
  engine(on, w)
  await start($, w)
  await endOn($, goOn('ok'))
  // the ask for unwritten defects went out: no hold yet
  expect(logOf(w)).toEqual([])
  await endOn($, goOn('ok'))
  expect(logOf(w)).toEqual([['none', 'onhold']])
})
test('a read that fails inside the renewal is in the record, and the retry goes on', async ($, on) => {
  const w = planWorld({ surfaces: ['terminal'] })
  engine(on, w)
  await start($, w)
  w.failsRead = true
  await endOn($, goOn('ok'))
  expect(logOf(w)).toEqual([['none', 'failed']])
  w.failsRead = false
  w.breaks = {}
  await look(w)
  expect(clears(w)).toBe(1)
})
test('a chat whose size cannot be read is in the record, and the person is told', async ($, on) => {
  const w = planWorld({ surfaces: ['terminal'] })
  engine(on, w)
  await start($, w)
  w.msg = undefined as unknown as number
  await endOn($, goOn('ok'))
  expect(logOf(w)).toEqual([['none', 'unread']])
  expect(w.toasts.some(t => t.includes('could not read how large this chat is'))).toBe(true)
})
test('an act that another one overtook is in the record', async ($, on) => {
  const w = planWorld({ surfaces: ['terminal'] })
  engine(on, w)
  await start($, w)
  let open = () => {}
  w.storeGate = { op: 'get', key: AUTO, until: new Promise<void>(r => (open = r)) }
  const end = $.turn.complete({ ...turn, answer: goOn('ok') })
  await drain()
  await typedPrompt($, 'one more thing')
  open()
  await end
  await drain()
  expect(clears(w)).toBe(0)
  expect(logOf(w)).toEqual([['none', 'overtaken']])
})
test('under the threshold a hold leaves no record, nor does Auto off', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  await endOn($, `Later.${nl}${WAIT}`)
  w.msg = 400_000
  await press($, 'oto')
  await endOn($, `Later.${nl}${WAIT}`)
  expect(logOf(w)).toEqual([])
})

const reload = async ($: any, w: World, looks = 1) => {
  w.afters = []
  await start($, w)
  await drain()
  await look(w, looks)
}
// a chat past the threshold whose turn end was held by a draft in the box, with no timer of its own
const heldByDraft = async ($: any, on: any) => {
  const w = planWorld({ surfaces: ['terminal'], box: 'half a thought' })
  engine(on, w)
  await start($, w)
  await endOn($, goOn('ok'))
  expect([clears(w), lastLog(w)]).toMatchObject([0, { noClear: { why: 'draft' } }])
  w.box = ''
  return w
}

test('a reload lets an idle chat past the threshold go on by itself', async ($, on) => {
  const w = await heldByDraft($, on)
  await reload($, w)
  expect(clears(w)).toBe(1)
})

test('a reload sends the next step under the threshold, once', async ($, on) => {
  const w = runWorld({ agents: [{ status: 'running' }] })
  engine(on, w)
  await start($, w)
  await endOn($, goOn('ok'))
  expect(sent(w)).toEqual([])
  w.agents = []
  await reload($, w, 5)
  expect(sent(w).length).toBe(1)
})

test('a chat opened anew sends nothing by itself, though its last answer is in the store', async ($, on) => {
  const w = planWorld({ surfaces: ['terminal'] })
  w.store['seen:s1'] = { last: 'ok', next: null, asks: [], at: 1 }
  engine(on, w)
  await start($, w)
  await drain()
  await look(w, 5)
  expect([clears(w), sent(w).length]).toEqual([0, 0])
})

test('a question still holds after a reload, and the chat says so again', async ($, on) => {
  const w = planWorld({ surfaces: ['terminal'] })
  engine(on, w)
  await start($, w)
  await endOn($, ASK('A'))
  const told = w.toasts.length
  await reload($, w, 5)
  expect([clears(w), sent(w).length]).toEqual([0, 0])
  expect(w.toasts.slice(told).some(t => t.includes('waiting for you: a question'))).toBe(true)
})

for (const [name, person, answer, says] of [
  ['a stop of the person', true, `Yes.${nl}${STOP}`, 'you said stop'],
  ['a wait of the answer to the person', true, `Done.${nl}${WAIT}`, 'ended its answer on wait'],
  ['a wait of the answer', false, `Later.${nl}${WAIT}`, 'ended its answer on wait'],
  ['an answer that did not say', false, 'Done.', 'did not say if Auto may go on'],
] as const)
  test(`${name} still holds after a reload`, async ($, on) => {
    const w = planWorld({ surfaces: ['terminal'] })
    engine(on, w)
    await start($, w)
    if (person) await typedPrompt($, 'stop')
    await endOn($, answer)
    const told = w.toasts.length
    await reload($, w, 5)
    expect([clears(w), sent(w).length]).toEqual([0, 0])
    expect(w.toasts.slice(told).some(t => t.includes(says))).toBe(true)
  })

test('a turn the person broke off is no reason to go on after a reload', async ($, on) => {
  const w = await heldByDraft($, on)
  await $.turn.complete({ ...turn, answer: '', isAborted: true, reason: 'aborted' })
  await drain()
  await reload($, w, 5)
  expect(clears(w)).toBe(0)
  // the next answered turn takes that back
  w.box = 'x'
  await endOn($, goOn('ok'))
  w.box = ''
  await reload($, w)
  expect(clears(w)).toBe(1)
})

test('a reload while a turn runs leaves the decision to its end; one that becomes idle meanwhile decides', async ($, on) => {
  const w = await heldByDraft($, on)
  w.state = 'busy'
  await reload($, w, 20)
  expect([clears(w), w.afters!.length]).toEqual([0, 0])
  await reload($, w)
  expect(clears(w)).toBe(0)
  w.state = 'idle'
  await look(w)
  expect(clears(w)).toBe(1)
})

test('a prompt of the person after the reload comes first', async ($, on) => {
  const w = await heldByDraft($, on)
  w.afters = []
  await start($, w)
  await drain()
  await typedPrompt($, 'look at c first')
  await look(w, 5)
  expect(clears(w)).toBe(0)
})

test('Auto off, or a plan another chat drives: a reload sends nothing', async ($, on) => {
  const w = await heldByDraft($, on)
  await press($, 'oto')
  await reload($, w, 5)
  expect(clears(w)).toBe(0)
})

test('a chat that opened a tab for the plan does not go on beside it after a reload', async ($, on) => {
  const w = planWorld()
  w.store['project:c:/repo'] = { at: 1, mode: 'over', threshold: 50_000, renew: 'tab' }
  engine(on, w)
  await start($, w)
  await endOn($, goOn('ok'))
  expect(w.opened.length).toBe(1)
  // the tab took it and is gone, so nobody holds the plan
  for (const k of Object.keys(w.store)) if (/^(handover|carry|lease)/.test(k)) delete w.store[k]
  w.now += 60 * 60_000
  await reload($, w)
  expect([w.opened.length, sent(w).length]).toEqual([1, 0])
})

test('a commit of another chat between the turn end and the reload does not make the block old', async ($, on) => {
  const w = await heldByDraft($, on)
  w.headAt = w.now + 1_000
  await reload($, w)
  expect(clears(w)).toBe(1)
})

for (const [name, mark] of [
  ['of the old code', (now: number) => ({ at: now - 14 * 60_000 })],
  ['whose command has no known end', (now: number) => ({ at: now - 14 * 60_000, runs: [[now - 14 * 60_000, null]] })],
] as const)
  test(`a mark ${name} is looked at on a reload: no process of its time clears at once, one alive waits`, async ($, on) => {
    const w = planWorld({ surfaces: ['terminal'], box: 'x' })
    engine(on, w)
    await start($, w)
    await endOn($, goOn('ok'))
    w.box = ''
    w.store['detached:s1'] = mark(w.now)
    w.procs = [w.now - 10 * 60_000]
    await reload($, w)
    expect([clears(w), lastLog(w)]).toMatchObject([0, { noClear: { why: 'detached' } }])
    w.procs = []
    await reload($, w)
    expect(clears(w)).toBe(1)
    expect((slot(w, 'handover') as { text: string }).text).toContain('may have left a process running')
  })
