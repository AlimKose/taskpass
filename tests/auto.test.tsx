// Auto: the next step after a turn, the holds, the limits, the accept and the record of each decision.
import { expect, test } from 'claude-code/testing'
import { focusText } from '../src/auto.ts'
import { OLD_DOC_READS, OLD_DOC_RUN, OLD_DOC_RUNS } from '../src/legacy.mjs'
import { namesProd } from '../src/waits.ts'
import { autoLastText, saneAutoLog } from '../src/log.ts'
import * as store from '../src/store.ts'
import { ASK, AUTO, autoHint, autoWorld, block, cleared, clears, DAY, drain, engine, hasButton, jl, label, LAST_SEED, lastLog, logOf, mount, nl, notify, NOW, PLAN, plan, planWorld, press, PROJECT, RUN, runWorld, said, SAVED, SEED, sent, settle, slot, start, stop, stopWith, T42, turn, typedPrompt, utcDay, world, goOn } from './world.ts'
import type { World } from './world.ts'

const DAY_TOAST = 'taskpass: Auto held: this plan reached the number on its Auto button in the last 24 hours. Raise that number to go on now; it goes on by itself as older acts pass 24 hours'

test('Auto holds while a background call of this chat runs', async ($, on) => {
  const w = autoWorld()
  engine(on, w)
  w.tool = () => ({ result: { backgroundTaskId: 'b1' } })
  await start($, w)
  await $.tool.call({ tool: 'Bash', command: 'node scripts/ci-local.mjs', run_in_background: true } as any)
  await settle()
  await $.turn.complete(turn)
  expect(w.opened).toEqual([])
  expect(w.toasts).toEqual([])
})

test('oto holds on every guard', async ($, on) => {
  const w = world()
  engine(on, w)
  await start($, w)
  await $.tool.call({ tool: 'Edit', file_path: 'C:/repo/a.ts', old_string: 'x', new_string: 'y' } as any)
  const cases: [string, () => void, () => void][] = [
    ['below the threshold', () => (w.msg = 100_000), () => (w.msg = 160_000)],
    ['a subagent runs', () => (w.agents = [{ status: 'running' }]), () => (w.agents = [])],
    ['open question', () => (w.file = block('x', 'hangi yol?')), () => (w.file = block('x', '-'))],
    ['no next step', () => (w.file = block('-', '-')), () => (w.file = block('x', '-'))],
    ['git fails', () => (w.gitFails = true), () => (w.gitFails = false)],
    ['not VS Code and no terminal', () => (w.surfaces = ['desktop']), () => (w.surfaces = ['vscode'])],
  ]
  for (const [, set, unset] of cases) {
    set()
    await $.turn.complete(turn)
    expect(w.opened.length).toBe(0)
    unset()
  }
  // the box off holds too
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  await $.turn.complete(turn)
  expect(w.opened.length).toBe(0)
})

test('oto keeps the cooldown, then waits at the daily ceiling of its plan and stays on', async ($, on) => {
  const w = world()
  w.store[AUTO] = { on: true, max: 5, day: DAY, used: 4, lastAt: NOW - 60_000 }
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  expect(w.opened.length).toBe(0)

  w.now = NOW + 11 * 60_000
  await $.turn.complete(turn)
  expect(w.opened.length).toBe(1)

  w.now = NOW + 22 * 60_000
  await $.turn.complete(turn)
  expect(w.opened.length).toBe(1)
  expect(w.store[AUTO]).toMatchObject({ on: true, used: 5 })
  expect(w.toasts.filter(t => t.includes('24 hours'))).toEqual([DAY_TOAST])
})

test('Auto belongs to its project: another folder stays off and leaves the count alone', async ($, on) => {
  const w = world({ cwd: 'C:/other' })
  const repo = { on: true, max: 10, day: DAY, used: 2, lastAt: 0 }
  w.store[AUTO] = repo
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  expect(w.opened.length).toBe(0)
  expect(w.store[AUTO]).toEqual(repo)
  expect(w.store['autoChat:c:/other#w.md']).toBeUndefined()
})

test('what other plans opened today holds nothing: each plan has its own number and no count over all projects is kept', async ($, on) => {
  const w = world()
  const total = { day: DAY, used: 50 }
  const other = { on: true, max: 50, day: DAY, used: 50, lastAt: NOW - 60_000 }
  w.store.autoTotal = total
  w.store['autoChat:c:/other#w.md'] = other
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  expect(w.opened.length).toBe(1)
  expect(w.store[AUTO]).toMatchObject({ on: true, day: DAY, used: 1 })
  expect(w.store.autoTotal).toEqual(total)
  expect(w.store['autoChat:c:/other#w.md']).toEqual(other)
  expect(w.toasts.filter(t => t.includes('held'))).toEqual([])
})

test('under the threshold taskpass sends the first open step once a turn, framed as its own', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await settle()
  expect(sent(w)).toEqual(['continue from .task/w.md: 2. b wrapped'])
  expect(w.asUser).toEqual([false])
  expect(w.store[RUN]).toEqual({ sent: 1, same: 0, open: 2, why: null })
  expect(w.opened).toEqual([])
  expect(w.toasts).toEqual([])
})

test('nothing is sent with Auto off, unbound, under Off, with no open step, after a question or on a turn that did not answer', async ($, on) => {
  const cases: [string, (w: World) => void, any][] = [
    ['auto off', w => (w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }), turn],
    ['unbound', w => delete w.store['bond:s1'], turn],
    ['mode off', w => (w.store[PROJECT] = { at: 1, mode: 'off', threshold: 150_000 }), turn],
    ['all done', w => (w.file = ['- [x] 1. a', '- [x] 2. b'].join(nl)), turn],
    ['no boxes', w => (w.file = block('x', '-')), turn],
    ['fenced only', w => (w.file = ['```', '- [ ] 1. a', '```'].join(nl)), turn],
    ['question', () => {}, { ...turn, answer: goOn(`done${nl}Question: I recommend: A — do you approve?`) }],
    ['prod question', () => {}, { ...turn, answer: goOn(`done${nl}Question: PROD: x → prod. I recommend: A — ship it to prod?`) }],
    ['aborted', () => {}, { ...turn, reason: 'aborted', isAborted: true }],
    ['subagent', () => {}, { ...turn, agentId: 'a1' }],
    ['prod step', w => (w.file = ['- [ ] 1. deploy taskpass to prod'].join(nl)), turn],
    ['unmeasured', w => (w.msg = Number.NaN), turn],
  ]
  const w = runWorld()
  engine(on, w)
  for (const [name, set, t] of cases) {
    Object.assign(w, runWorld())
    set(w)
    await start($, w)
    await $.turn.complete(t)
    await settle()
    expect([name, sent(w)]).toEqual([name, []])
  }
})

test('a running subagent or background call holds the continue; the next turn end after it sends', async ($, on) => {
  const w = runWorld({ agents: [{ id: 'a', status: 'running' }] })
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await settle()
  expect(sent(w)).toEqual([])
  w.agents = []
  w.tool = () => ({ result: { backgroundTaskId: 'b1' } })
  await $.tool.call({ tool: 'Bash', command: 'sleep 60', run_in_background: true } as any)
  await settle()
  await $.turn.complete(turn)
  await settle()
  expect(sent(w)).toEqual([])
  await notify($, 'b1')
  await settle()
  await $.turn.complete(turn)
  await settle()
  expect(sent(w)).toEqual(['continue from .task/w.md: 2. b wrapped'])
})

test('past the threshold a renewal is the turn end\'s one act: no continue beside it, none when it cannot go', async ($, on) => {
  const w = autoWorld()
  w.file = [block('x', '-'), PLAN].join(nl)
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await settle()
  expect(w.goals).toEqual(['clear: '])
  expect(w.opened).toEqual([])
  expect(sent(w)).toEqual([])
})

test('past the threshold with no renewal, as with an open question in the block, nothing is sent', async ($, on) => {
  const w = autoWorld()
  w.file = [block('x', 'which one?'), PLAN].join(nl)
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await settle()
  expect(w.opened).toEqual([])
  expect(sent(w)).toEqual([])
})

test('three turn ends in a row with the open count unchanged stop the run: Auto off, one toast; a press of Auto starts it over', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  // each turn edits a file without closing the step: work, not an empty turn
  for (let i = 0; i < 5; i++) {
    w.now += 1_000
    await $.tool.call({ tool: 'Edit', file_path: 'C:/repo/a.ts', old_string: 'x', new_string: 'y' } as any)
    await $.turn.complete(turn)
    await settle()
  }
  expect(sent(w).length).toBe(3)
  expect(w.store[RUN]).toEqual({ sent: 3, same: 3, open: 2, why: 'stuck' })
  expect(w.toasts).toEqual(['taskpass: Auto chat is off, no step closed in 3 turns'])
  expect((w.store[AUTO] as { on: boolean }).on).toBe(false)
  w.file = PLAN.replace('- [ ] 2. b', '- [x] 2. b')
  await $.turn.complete(turn)
  await settle()
  expect(sent(w).length).toBe(3)
  // the press on an idle chat starts the run over and acts as its turn end: the check of the plan goes first (check.test.tsx), the
  // next step at the end of that turn, counted from zero
  const band = await mount($, 'vscode')
  await band.press({ key: 'oto' } as any)
  await drain()
  await band.unmount()
  expect(sent(w).length).toBe(3)
  await $.turn.complete(turn)
  await settle()
  expect(sent(w).slice(3)).toEqual(['continue from .task/w.md: 3. c'])
  expect(w.store[RUN]).toEqual({ sent: 1, same: 0, open: 1, why: null })
})

// Ali 2026-12-30: one number, all Auto did for the plan in the last 24 hours, and the limit reads the same number
const hourOf = (ms: number) => Math.floor(ms / 3_600_000)
const actsIn = (w: World) => ((w.store[AUTO] as { acts?: [number, number][] }).acts ?? []).reduce((n, [, c]) => n + c, 0)
test('under the threshold too the number on the Auto button is the limit: Auto stays on, waits and goes on once the number is raised', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  for (const max of [5, 20, 50]) {
    Object.assign(w, runWorld(), { afters: [] })
    w.store[AUTO] = { on: true, max, day: '', used: 0, lastAt: 0, acts: [[hourOf(w.now), max - 1]] }
    await start($, w)
    await $.turn.complete(turn)
    await settle()
    expect([max, sent(w).length, actsIn(w)]).toEqual([max, 1, max])
    w.file = PLAN.replace('- [ ] 2. b', '- [x] 2. b')
    await $.turn.complete(turn)
    await settle()
    expect([max, sent(w).length, actsIn(w), (w.store[AUTO] as { on: boolean }).on]).toEqual([max, 1, max, true])
    expect(w.toasts).toEqual([DAY_TOAST])
    await press($, 'max')
    await due(w)
    await settle()
    expect([max, sent(w).length, actsIn(w)]).toEqual([max, 2, max + 1])
  }
})

test('at the limit under the threshold Auto goes on by itself once the older acts are over 24 hours old', async ($, on) => {
  const w = runWorld()
  w.store[AUTO] = { on: true, max: 5, day: '', used: 0, lastAt: 0, acts: [[hourOf(w.now) - 22, 5]] }
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await settle()
  expect(sent(w)).toEqual([])
  const from = w.now
  for (let i = 0; i < 8 && sent(w).length === 0; i++) await due(w)
  await settle()
  expect([sent(w).length, actsIn(w)]).toEqual([1, 1])
  expect(w.now - from).toBeLessThan(2.1 * 3_600_000)
})

test('at the limit one look that fails does not end the wait', async ($, on) => {
  const w = runWorld()
  w.store[AUTO] = { on: true, max: 5, day: '', used: 0, lastAt: 0, acts: [[hourOf(w.now) - 22, 5]] }
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await settle()
  w.breaks = { 'session.id': 1 }
  for (let i = 0; i < 9 && sent(w).length === 0; i++) await due(w)
  await settle()
  expect([w.breaks['session.id'], sent(w).length]).toEqual([0, 1])
})

test('a step that could not be counted is not sent, and the turn after the next prompt sends it', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  w.breaks = { 'set autoChat': 3 }
  await $.turn.complete(turn)
  await drain()
  expect([w.breaks['set autoChat'], sent(w)]).toEqual([0, []])
  await typedPrompt($, 'one more thing')
  await $.turn.complete({ ...turn, turnId: 't2' })
  await drain()
  expect(sent(w)).toEqual(['continue from .task/w.md: 2. b wrapped'])
})

test('a prompt of the person and a new UTC day leave the count; acts over 24 hours old are not in it', async ($, on) => {
  const w = runWorld()
  w.store[AUTO] = { on: true, max: 50, day: '', used: 0, lastAt: 0, acts: [[hourOf(w.now) - 24, 9], [hourOf(w.now) - 23, 3]] }
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await settle()
  expect(actsIn(w)).toBe(4)
  await typedPrompt($, 'one more thing')
  await settle()
  expect(actsIn(w)).toBe(4)
  const at = w.now
  expect([store.autoCount(store.saneAuto(w.store[AUTO])!, at), store.autoCount(store.saneAuto(w.store[AUTO])!, at + 23 * 3_600_000)]).toEqual(['4/50', '1/50'])
})

test('the check a press of Auto asks for is no act: the count stays', async ($, on) => {
  const w = runWorld()
  w.store[AUTO] = { on: false, max: 50, day: '', used: 0, lastAt: 0, acts: [[hourOf(w.now), 2]] }
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  await press($, 'oto')
  await drain()
  expect([w.submitted.length, sent(w).length, actsIn(w)]).toEqual([1, 0, 2])
})

test('a record of an older version counts its chats of the day once; hours out of bounds count as none', () => {
  const a = { on: true, max: 10, day: DAY, used: 4, lastAt: NOW }
  expect(store.autoCount(store.saneAuto(a)!, NOW)).toBe('4/10')
  expect(store.autoCount(store.withAct(store.saneAuto(a)!, NOW), NOW)).toBe('5/10')
  expect(store.autoCount(store.saneAuto({ ...a, day: '9999-99-99' })!, NOW)).toBe('0/10')
  const h = hourOf(NOW)
  expect(store.autoCount(store.saneAuto({ ...a, acts: [[h, 2], [h, -1], [h, 1.5], [h + 5, 3], ['x', 1], [h], null, [h, Infinity]] })!, NOW)).toBe('2/10')
  expect(store.autoCount(store.saneAuto({ ...a, acts: 'x' })!, NOW)).toBe('4/10')
})

test('a press that turns Auto off while an act is counted stays off', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  let go = () => {}
  w.storeGate = { op: 'set', key: AUTO, until: new Promise<void>(r => (go = r)) }
  // the turn's end waits for the count, so it is not awaited here
  const ended = $.turn.complete(turn)
  await drain()
  w.store[AUTO] = { ...(w.store[AUTO] as object), on: false }
  go()
  await ended
  await drain()
  expect([(w.store[AUTO] as { on: boolean }).on, actsIn(w)]).toEqual([false, 1])
})

test('a run past 20 steps goes on when the person picked 50, and the hover row names the count', async ($, on) => {
  const w = runWorld()
  w.store[AUTO] = { on: true, max: 50, day: '', used: 0, lastAt: 0, acts: [[hourOf(w.now), 20]] }
  w.store[RUN] = { sent: 20, same: 0, open: 5, why: null }
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await settle()
  expect(sent(w).length).toBe(1)
  expect((w.store[RUN] as { sent: number }).sent).toBe(21)
  await start($, w)
  const band = await mount($, 'vscode')
  expect(JSON.stringify(await band.find({ type: 'Box', key: 'hint-oto' } as any))).toContain('Auto acted 21 of 50 times in the last 24 hours')
  await band.unmount()
})

test('only a prompt a person sent resets the counters; taskpass, a notification, a schedule or a plugin does not', async ($, on) => {
  const w = runWorld()
  const full = { sent: 20, same: 3, open: 2, why: null }
  w.store[RUN] = { ...full }
  engine(on, w)
  await start($, w)
  for (const origin of [{ kind: 'plugin', name: 'taskpass' }, { kind: 'plugin', name: 'x', asUser: true }, { kind: 'task-notification' }, { kind: 'scheduled-trigger' }, { kind: 'auto-continuation' }, { kind: 'unclassified' }, { kind: 'peer' }]) {
    await $.prompt.submit({ text: 'go', origin } as any)
    await settle()
    expect([origin.kind, w.store[RUN]]).toEqual([origin.kind, full])
  }
  for (const kind of ['composer', 'bridge', 'sdk', 'slack-ping']) {
    w.store[RUN] = { ...full }
    await $.prompt.submit({ text: 'go', origin: { kind } } as any)
    await settle()
    expect([kind, w.store[RUN]]).toEqual([kind, undefined])
  }
  await $.turn.complete(turn)
  await settle()
  expect(sent(w)).toEqual(['continue from .task/w.md: 2. b wrapped'])
})

test('counters out of bounds in the store read as a fresh run', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  for (const bad of [{ sent: -1, same: 0, open: 2 }, { sent: 1.5, same: 0, open: 2 }, { sent: 0, same: 99, open: 2 }, 'x', null, { sent: 0, same: 0, open: -3 }]) {
    Object.assign(w, runWorld())
    w.store[RUN] = bad
    await start($, w)
    await $.turn.complete(turn)
    await settle()
    expect([bad, w.store[RUN]]).toEqual([bad, { sent: 1, same: 0, open: 2, why: null }])
  }
})

// held steps and no empty turns, from TaskPulse chat 0f9b424a (3 empty turns, 221,360 cache-read tokens)
const HELD = ['# w', '', '- [x] 5. a', '- [ ] 6. Domain + site (on hold: G1.3)', ''].join(nl)
const MARK = 'mark:c:/repo/.task#w.md'
const person = ($: any, text: string) => $.prompt.submit({ text, origin: { kind: 'composer' } } as any)

test('the T2 sequence: money question, the person defers, the chat marks the step on hold: no continue at all, Auto stays on', async ($, on) => {
  const w = runWorld({ file: ['# w', '', '- [x] 5. a', '- [ ] 6. Domain + site', ''].join(nl) })
  engine(on, w)
  await start($, w)
  await $.turn.complete({ ...turn, answer: goOn(`x${nl}Question: [money] I recommend: wait — will you buy it?`) })
  await settle()
  await person($, 'I will wait')
  await settle()
  w.file = HELD
  for (let i = 0; i < 3; i++) {
    await $.turn.complete(turn)
    await settle()
  }
  expect(sent(w)).toEqual([])
  expect((w.store[AUTO] as { on: boolean }).on).toBe(true)
  expect(w.toasts.filter(t => t.includes('on hold'))).toEqual(['taskpass: Auto on hold: G1.3'])
  // the marker leaves the line: the next turn end sends the step
  w.file = HELD.replace(' (on hold: G1.3)', '')
  await $.turn.complete(turn)
  await settle()
  expect(sent(w)).toEqual(['continue from .task/w.md: 6. Domain + site'])
})

test('a held step between open ones is skipped; the hover row counts it', async ($, on) => {
  const w = runWorld({ file: ['- [x] 1. a', '- [ ] 2. b (on hold: user)', '- [ ] 3. c', ''].join(nl) })
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await settle()
  expect(sent(w)).toEqual(['continue from .task/w.md: 3. c'])
  expect(await heldHint($)).toContain('Step 2/3, 1 on hold · Auto acted 1 of 5 times in the last 24 hours. ')
  w.file = HELD
  // the first turn end asks for unwritten defects, the next one says what holds the plan
  await $.turn.complete(turn)
  await drain()
  await $.turn.complete(turn)
  await drain()
  expect(await heldHint($)).toContain('Step 2/2, 1 on hold · on hold: G1.3 · Auto acted 2 of 5 times in the last 24 hours. ')
})
const heldHint = async ($: any) => {
  const band = await mount($, 'vscode')
  const text = JSON.stringify(await band.find({ type: 'Box', key: 'hint-oto' } as any))
  await band.unmount()
  return text
}

test('a taskpass-sent turn that changes nothing stops the run at once: one empty turn, not three', async ($, on) => {
  const w = runWorld({ file: ['# w', '', '- [x] 5. a', '- [ ] 6. Domain + site', ''].join(nl) })
  engine(on, w)
  await start($, w)
  // the person defers and the chat forgets the marker
  await person($, 'I will wait')
  await settle()
  await $.turn.complete(turn)
  await settle()
  expect(sent(w).length).toBe(1)
  for (let i = 0; i < 3; i++) {
    await $.turn.complete(turn)
    await settle()
  }
  expect(sent(w).length).toBe(1)
  expect(w.store[RUN]).toEqual({ sent: 1, same: 1, open: 1, why: 'idle' })
  expect((w.store[AUTO] as { on: boolean }).on).toBe(false)
  expect(w.toasts).toEqual(['taskpass: Auto chat is off, the step sent last changed nothing'])
})

test('a plan edit, a commit or a touched file counts as progress; a person\'s prompt drops the mark', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await settle()
  w.file = `${PLAN}note${nl}`
  await $.turn.complete(turn)
  await settle()
  w.headAt += 1_000
  await $.turn.complete(turn)
  await settle()
  expect(sent(w).length).toBe(3)
  await person($, 'go on')
  await settle()
  expect(w.store[MARK]).toBe(undefined)
  await $.turn.complete(turn)
  await settle()
  expect(sent(w).length).toBe(4)
  await $.turn.complete(turn)
  await settle()
  expect(sent(w).length).toBe(4)
  expect((w.store[RUN] as { why: string }).why).toBe('idle')
})

test('a mark out of bounds in the store reads as none: the run goes on', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  for (const bad of ['x', null, { sig: 'a', head: 1, touched: 0 }, { sig: 1.5, head: null, touched: 0 }, { sig: 1, head: null, touched: -1 }]) {
    Object.assign(w, runWorld())
    w.store[RUN] = { sent: 1, same: 0, open: 2, why: null }
    w.store[MARK] = bad
    await start($, w)
    await $.turn.complete(turn)
    await settle()
    expect([bad, sent(w).length]).toEqual([bad, 1])
  }
})

test('the last box closed turns Auto off once with a toast and sends nothing; past the threshold it clears nothing', async ($, on) => {
  const done = ['# w', '', '- [x] 1. a', '- [x] 2. b', ''].join(nl)
  const w = runWorld({ file: done })
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await $.turn.complete(turn)
  await drain()
  expect(sent(w)).toEqual([])
  expect(w.toasts).toEqual(['taskpass: Auto chat is off, the plan has no open step left'])
  expect(w.store[RUN]).toEqual({ sent: 0, same: 0, open: null, why: 'done' })
  Object.assign(w, planWorld())
  w.file = [block('x', '-'), done].join(nl)
  await $.turn.complete(turn)
  await drain()
  expect(clears(w)).toBe(0)
  expect(w.opened).toEqual([])
  expect(w.toasts).toEqual(['taskpass: Auto chat is off, the plan has no open step left'])
})

test('the Auto hover row says the step, what stopped the run and what it waits for', async ($, on) => {
  const hint = async () => {
    const band = await mount($, 'vscode')
    const text = JSON.stringify(await band.find({ type: 'Box', key: 'hint-oto' } as any))
    await band.unmount()
    return text
  }
  const w = runWorld()
  engine(on, w)
  await start($, w)
  expect(await hint()).toContain('Step 2/3. When on')
  w.tool = () => ({ result: { backgroundTaskId: 'b1' } })
  await $.tool.call({ tool: 'Bash', command: 'sleep 60', run_in_background: true } as any)
  await drain()
  expect(await hint()).toContain('Step 2/3 · waiting: 1 running. ')
  await notify($, 'b1')
  w.file = ['- [x] 1. a', '- [ ] 2. deploy taskpass to prod'].join(nl)
  await $.turn.complete(turn)
  await drain()
  expect(await hint()).toContain('Step 2/2 · waiting for you: the next step names prod. ')
  w.store[RUN] = { sent: 3, same: 3, open: 1, why: 'stuck' }
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  await $.turn.complete(turn)
  await drain()
  expect(await hint()).toContain('Step 2/2 · stopped: no step closed in 3 turns. ')
  // a file with no steps keeps the plain help
  w.file = block('x', '-')
  await $.turn.complete(turn)
  await drain()
  expect(await hint()).toContain('"When on')
})

test('a session cron holds the continue as a running job does; the turn end after it is gone sends', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  const stopped = (crons: unknown[]) => $.classic.Stop({ hook_event_name: 'Stop', stop_hook_active: false, session_id: 's', transcript_path: 't', cwd: 'C:/repo', last_assistant_message: goOn('ok'), background_tasks: [], session_crons: crons } as any)
  await stopped([{ id: 'c1' }])
  await $.turn.complete(turn)
  await drain()
  expect(sent(w)).toEqual([])
  await stopped([])
  await $.turn.complete(turn)
  await drain()
  expect(sent(w)).toEqual([SEED])
})

// the Auto rule, named holds, a press of Auto as a turn end, the files a chat leaves, [Clear & answer]
const hintOf = async ($: any) => {
  const band = await mount($, 'vscode')
  const text = JSON.stringify(await band.find({ type: 'Box', key: 'hint-oto' } as any))
  await band.unmount()
  return text
}

test('the Auto rule sits once in the cached system prompt; the seed stays the bare step', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  const r: any = await $.prompt.compose({ model: 'm', promptModel: 'm', surfaces: [], tools: [], outputStyle: null, traits: [] })
  const text: string = r.sections[1].text
  expect(text).toContain('# Auto run')
  expect(text).toContain('`continue from .task/<work>.md: <step>`')
  expect(text).toContain('Do not ask whether to go on')
  expect(text).toContain('End on a question only for what the person must decide: prod, anything outward-facing')
  await $.turn.complete(turn)
  await settle()
  expect(sent(w)).toEqual(['continue from .task/w.md: 2. b wrapped'])
})

test("a question answer holds the run with one toast and names it in the hover row; a person's prompt clears it", async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  const q = { ...turn, answer: goOn(ASK('A')) }
  await $.turn.complete(q)
  await drain()
  await $.turn.complete(q)
  await drain()
  expect(sent(w)).toEqual([])
  expect(w.toasts).toEqual(['taskpass: Auto waiting for you: a question'])
  expect(await hintOf($)).toContain('Step 2/3 · waiting for you: a question. ')
  await $.prompt.submit({ text: 'B olsun' })
  await settle()
  expect(await hintOf($)).toContain('Step 2/3. When on')
})

test('past the threshold each hold is named once: an open question in the block, a question answer, the cooldown, no VS Code', async ($, on) => {
  const w = planWorld()
  engine(on, w)
  await start($, w)
  w.file = [block('x', 'which one?'), PLAN].join(nl)
  await $.turn.complete(turn)
  await drain()
  w.file = [block('x', '-'), PLAN].join(nl)
  await $.turn.complete({ ...turn, answer: goOn(ASK('A')) })
  await drain()
  w.store[AUTO] = { on: true, max: 5, day: utcDay(w.now), used: 1, lastAt: w.now - 60_000 }
  await $.turn.complete(turn)
  await drain()
  w.store[AUTO] = { on: true, max: 5, day: '', used: 0, lastAt: 0 }
  w.surfaces = ['desktop']
  await $.turn.complete(turn)
  await drain()
  expect(clears(w)).toBe(0)
  expect(w.opened).toEqual([])
  expect(w.toasts).toEqual([
    'taskpass: Auto held: the handoff block is old, or names an open question or no Next',
    'taskpass: Auto waiting for you: a question',
    'taskpass: Auto held: a renewal ran less than 10 min ago',
    'taskpass: Auto held: a renewal needs VS Code or a terminal',
  ])
})
test('each Auto turn end past the threshold lands in autoLog:<sid>: held block, question, cooldown, a running call, then the clear; the hover row names the last', async ($, on) => {
  const w = planWorld()
  engine(on, w)
  await start($, w)
  w.file = [block('x', 'which one?'), PLAN].join(nl)
  await $.turn.complete(turn)
  await drain()
  w.file = [block('x', '-'), PLAN].join(nl)
  await $.turn.complete({ ...turn, answer: goOn(ASK('A')) })
  await drain()
  w.store[AUTO] = { on: true, max: 5, day: utcDay(w.now), used: 1, lastAt: w.now - 60_000 }
  await $.turn.complete(turn)
  await drain()
  expect(await autoHint($)).toContain('last renewal <1m ago: held: a renewal ran less than 10 min ago')
  w.store[AUTO] = { on: true, max: 5, day: '', used: 0, lastAt: 0 }
  w.agents = [{ id: 'a1', status: 'running' }]
  await $.turn.complete(turn)
  await drain()
  w.agents = []
  await $.turn.complete(turn)
  await drain()
  expect(clears(w)).toBe(1)
  expect(logOf(w)).toEqual([
    ['none', 'block'],
    ['none', 'question'],
    ['none', 'cooldown'],
    ['none', 'running'],
    ['clear', '-'],
  ])
  const last = (w.store['autoLog:s1'] as Record<string, unknown>[]).at(-1)
  expect(last).toEqual({ at: w.now, route: 'clear', msg: w.msg, threshold: 50_000 })
  expect(await autoHint($)).toContain('last renewal <1m ago: cleared this chat')
})

test('a detached chat logs its new tab, a tab that did not open, and no window to open one in', async ($, on) => {
  const w = planWorld()
  engine(on, w)
  await start($, w)
  for (const [windowId, openFails, want] of [['3', false, ['tab', '-']], ['3', true, ['none', 'tab-failed']], ['', false, ['none', 'no-window']]] as const) {
    Object.assign(w, planWorld())
    w.windowId = windowId
    w.openFails = openFails
    w.store['detached:s1'] = true
    await $.turn.complete(turn)
    await drain()
    expect([windowId, openFails, clears(w), logOf(w)]).toEqual([windowId, openFails, 0, [want]])
  }
})

test('the stored log keeps the last 20 sane entries; the hover text of each kind', () => {
  const ok = { at: 1, route: 'none', msg: 1, threshold: 2 }
  const many = Array.from({ length: 25 }, (_, i) => ({ ...ok, at: i }))
  expect(saneAutoLog(many).map(e => e.at)).toEqual(Array.from({ length: 20 }, (_, i) => i + 5))
  expect(saneAutoLog([{ ...ok, route: 'x' }, { ...ok, at: 'x' }, null, { ...ok, error: 'rm -rf', hold: 'nope', msg: -1, extra: 'p' }])).toEqual([{ at: 1, route: 'none', msg: null, threshold: 2 }])
  expect(saneAutoLog('x')).toEqual([])
  const at = (e: object) => autoLastText({ at: 0, msg: null, threshold: 0, route: 'none', ...e } as any, 3 * 60_000)
  expect(at({ route: 'tab' })).toBe('last renewal 3m ago: opened a new tab')
  expect(at({ error: 'clear-refused' })).toBe('last renewal 3m ago: /clear was refused, no new tab')
  expect(at({ route: 'tab', error: 'clear-refused' })).toBe('last renewal 3m ago: /clear was refused, a new tab took it')
  expect(at({ route: 'tab', error: 'untaken' })).toBe('last renewal 3m ago: the new tab did not take the hand-over, it was opened once more')
  expect(at({ error: 'no-window' })).toBe('last renewal 3m ago: no new tab, the VS Code window was not found')
  expect(at({ hold: 'question' })).toBe('last renewal 3m ago: waiting for you: a question')
  expect(autoLastText(null, 0)).toBeNull()
  // a tab in place of a clear names its reason; only fixed words and a time are kept, and none beside a clear
  expect(at({ route: 'tab', noClear: { why: 'detached', at: 60_000 } })).toBe('last renewal 3m ago: opened a new tab instead of a clear: a command run 2m ago may have left a process running')
  expect(saneAutoLog([{ ...ok, route: 'tab', noClear: { why: 'detached', at: 5, cmd: 'secret' } }])).toEqual([{ ...ok, route: 'tab', noClear: { why: 'detached', at: 5 } }])
  expect(saneAutoLog([{ ...ok, route: 'tab', noClear: { why: 'detached', at: 'x' } }])).toEqual([{ ...ok, route: 'tab', noClear: { why: 'detached' } }])
  for (const bad of [{ why: 'rm -rf' }, { why: 'toString' }, {}, 'x', null]) expect(saneAutoLog([{ ...ok, route: 'tab', noClear: bad }])).toEqual([{ ...ok, route: 'tab' }])
  expect(saneAutoLog([{ ...ok, route: 'clear', noClear: { why: 'cron' } }])).toEqual([{ ...ok, route: 'clear' }])
  // an unknown hold names why the chat's changes cannot be told apart
  expect(at({ hold: 'unknown', why: { cause: 'truncated', where: 'bash', chars: 65_536, ms: 40 } })).toBe(
    "last renewal 3m ago: held: uncommitted files it cannot tell from other chats' (git status came back cut at 65536 characters, around a Bash or PowerShell call)",
  )
  expect(at({ hold: 'unknown', why: { cause: 'error', where: 'hold', ms: 5_012 } })).toBe(
    "last renewal 3m ago: held: uncommitted files it cannot tell from other chats' (git status failed after 5012 ms, at the turn end)",
  )
  expect(at({ hold: 'unknown', why: { cause: 'exit', where: 'bash', exit: 128, ms: 3 } })).toContain('(git status exited 128, around a Bash or PowerShell call)')
  expect(at({ hold: 'unknown', why: { cause: 'cap', where: 'bash', n: 201 } })).toContain('(more than 200 changed paths, around a Bash or PowerShell call)')
  // a why is kept only on an unknown hold and only with fixed words and bounded whole numbers
  const why = { cause: 'truncated', where: 'bash', chars: 10, ms: 1 }
  expect(saneAutoLog([{ ...ok, hold: 'unknown', why }])).toEqual([{ ...ok, hold: 'unknown', why }])
  expect(saneAutoLog([{ ...ok, hold: 'question', why }])).toEqual([{ ...ok, hold: 'question' }])
  for (const bad of [{ ...why, cause: 'rm -rf' }, { ...why, where: 'x' }, { ...why, chars: -1 }, { ...why, ms: 1.5 }, { ...why, exit: 'x' }, 'x', null])
    expect(saneAutoLog([{ ...ok, hold: 'unknown', why: bad }])).toEqual([{ ...ok, hold: 'unknown' }])
  expect(saneAutoLog([{ ...ok, hold: 'unknown', why: { ...why, cmd: 'secret' } }])).toEqual([{ ...ok, hold: 'unknown', why }])
})

test('a press of Auto on an idle chat acts as its turn end under the threshold; pressed while a turn runs it waits for that end', async ($, on) => {
  const w = runWorld()
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  engine(on, w)
  await start($, w)
  await press($, 'oto', true)
  expect((w.store[AUTO] as { on: boolean }).on).toBe(true)
  expect(sent(w)).toEqual([])
  await press($, 'oto')
  expect((w.store[AUTO] as { on: boolean }).on).toBe(false)
  expect(sent(w)).toEqual([])
  await press($, 'oto')
  expect(sent(w)).toEqual(['continue from .task/w.md: 2. b wrapped'])
  expect(w.store[RUN]).toEqual({ sent: 1, same: 0, open: 2, why: null })
})

test('past the threshold a press of Auto on an idle chat clears it with the step', async ($, on) => {
  const w = planWorld()
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  engine(on, w)
  await start($, w)
  await press($, 'oto')
  expect(clears(w)).toBe(1)
  expect(slot(w, 'handover')).toEqual({ cwd: 'C:/repo', at: w.now, text: SEED, goal: null, file: 'w.md', via: 'clear', from: 's1' })
})
const S41 = 'continue from .task/w.md: X-S41 red test — grep -n "queryStore"'

test('past the threshold a press of Auto after an answer with no handoff line hands over its ➡️ Next and its words', async ($, on) => {
  const w = planWorld()
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  engine(on, w)
  await start($, w)
  await $.turn.complete({ ...turn, answer: goOn(SAVED) })
  await drain()
  expect(clears(w)).toBe(0)
  await press($, 'oto')
  expect(clears(w)).toBe(1)
  expect((slot(w, 'handover') as any).text).toBe([S41, LAST_SEED, SAVED].join(nl))
})

test('the last answer outlives a reload: a press of Auto with only the store copy hands it over', async ($, on) => {
  const w = planWorld()
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  w.store['seen:s1'] = { last: SAVED, next: 'X-S41 red test — grep -n "queryStore"', asks: [], at: 1 }
  engine(on, w)
  await start($, w)
  await press($, 'oto')
  expect((slot(w, 'handover') as any).text).toBe([S41, LAST_SEED, SAVED].join(nl))
})

for (const [name, bad] of [['too long', { last: 'x'.repeat(6_001), next: null, asks: [] }], ['empty', { last: '', next: null, asks: [] }], ['a string', 'x'], ['null', null]] as const) {
  test(`a bad store copy of the last answer (${name}) is none: the press hands over the first open step alone`, async ($, on) => {
    const w = planWorld()
    w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
    w.store['seen:s1'] = bad
    engine(on, w)
    await start($, w)
    await press($, 'oto')
    expect((slot(w, 'handover') as any).text).toBe(SEED)
  })
}

test('a question answer kept in the store holds a press of Auto after a reload', async ($, on) => {
  const w = planWorld()
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  w.store['seen:s1'] = { last: ASK('A'), next: null, asks: ['Question: I recommend: A — do you approve?'], at: 1 }
  engine(on, w)
  await start($, w)
  await press($, 'oto')
  expect(clears(w)).toBe(0)
  expect(slot(w, 'handover') ?? null).toBeNull()
})

test("past the threshold a press of Auto with neither atom nor store copy hands over the answer from the chat's transcript", async ($, on) => {
  const w = planWorld()
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  w.transcript = T42
  engine(on, w)
  await start($, w)
  await press($, 'oto')
  expect((slot(w, 'handover') as any).text).toBe([S41, LAST_SEED, SAVED].join(nl))
  expect(w.reads).toEqual(['D:/config/projects/C--repo/s1.jsonl'])
})

test("a transcript path that is not this chat's file is not read", async ($, on) => {
  const w = planWorld()
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  w.transcript = T42
  w.transcriptPath = 'D:/config/projects/C--repo/other.jsonl'
  engine(on, w)
  await start($, w)
  await press($, 'oto')
  expect((slot(w, 'handover') as any).text).toBe(SEED)
  expect(w.reads ?? []).toEqual([])
})

test('a transcript that ends on a prompt, or none, gives nothing: the press hands over the first open step', async ($, on) => {
  const w = planWorld()
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  w.transcript = T42 + jl({ type: 'user', message: { content: 'continue from .task/w.md: P6.1' } })
  engine(on, w)
  await start($, w)
  await press($, 'oto')
  expect((slot(w, 'handover') as any).text).toBe(SEED)
})

test('under the threshold an answer with no handoff line gets its ➡️ Next, not the first open box', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  await $.turn.complete({ ...turn, answer: goOn(SAVED) })
  await settle()
  expect(sent(w)).toEqual([S41])
})

// a question the model tagged reversible is accepted under the plan's opt-in; a protected or untagged one waits
const REV = (q = 'A') => `Question: [reversible] I recommend: ${q} — do you approve?`
const answered = (...asks: string[]) => ({ ...turn, answer: goOn(['Finding.', '', ...asks].join(nl)) })
const ACCEPTED = 'taskpass (Auto, not the person): take your recommendation on each question above, write each into .task/w.md as a decision, then go on with the plan.'
const acceptOn = (w: World) => (w.store[AUTO] = { on: true, max: 5, day: '', used: 0, lastAt: 0, accept: true })

test('Accept ticked, every question tagged reversible: taskpass sends the accept, framed as its own, and counts it', async ($, on) => {
  const w = runWorld()
  acceptOn(w)
  engine(on, w)
  await start($, w)
  await $.turn.complete(answered(REV('A'), REV('B')))
  await drain()
  expect(w.submitted).toEqual([ACCEPTED])
  expect(w.asUser).toEqual([false])
  expect(w.store[RUN]).toEqual({ sent: 1, same: 0, open: 2, why: null })
})

test('nothing is accepted untagged, with a protected tag beside, on prod text, with Accept off or at the cap', async ($, on) => {
  const cases: [string, (w: World) => void, any][] = [
    ['untagged', () => {}, answered('Question: I recommend: A — do you approve?')],
    ['mixed', () => {}, answered(REV('A'), 'Question: [money] I recommend: pay $5 — do you approve?')],
    ['outward', () => {}, answered('Question: [outward] I recommend: push — do you approve?')],
    ['prod under reversible', () => {}, answered(REV("ship it to prod"))],
    ['unknown tag', () => {}, answered('Question: [maybe] I recommend: A — do you approve?')],
    ['accept off', w => (w.store[AUTO] = { on: true, max: 5, day: '', used: 0, lastAt: 0 }), answered(REV())],
    ['auto off', w => (w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0, accept: true }), answered(REV())],
  ]
  const w = runWorld()
  engine(on, w)
  for (const [name, set, t] of cases) {
    Object.assign(w, runWorld())
    acceptOn(w)
    set(w)
    await start($, w)
    await $.turn.complete(t)
    await drain()
    expect([name, w.submitted]).toEqual([name, []])
  }
  Object.assign(w, runWorld())
  acceptOn(w)
  w.store[AUTO] = { ...(w.store[AUTO] as object), acts: [[hourOf(w.now), 5]] }
  await start($, w)
  await $.turn.complete(answered(REV()))
  await drain()
  expect(w.submitted).toEqual([])
  expect([w.toasts, (w.store[AUTO] as { on: boolean }).on]).toEqual([[DAY_TOAST], true])
})

test('a question tagged person holds the run and the Auto hover row names it', async ($, on) => {
  const w = runWorld()
  acceptOn(w)
  engine(on, w)
  await start($, w)
  await $.turn.complete(answered(REV(), 'Question: [person] I recommend: check it in your Google account — will you do it?'))
  await drain()
  expect(w.submitted).toEqual([])
  expect(await hintOf($)).toContain('your account, device, browser or eyes')
  expect(w.toasts.some(t => t.includes('your account, device, browser or eyes'))).toBe(true)
})

test('past the threshold an accepted question renews: the seed carries the step, the question lines and the accept', async ($, on) => {
  const w = planWorld()
  // the block names the question as open: an accepted one renews all the same
  w.file = [block('x', 'A or B?'), PLAN].join(nl)
  acceptOn(w)
  engine(on, w)
  await start($, w)
  await $.turn.complete(answered(REV('A')))
  await drain()
  expect(clears(w)).toBe(1)
  const text = [SEED, LAST_SEED, answered(REV('A')).answer.replace(/\n<!-- Auto: go -->$/, ''), 'The previous chat stopped on the questions above. Auto accepted the recommendation of each (taskpass, not the person): record each in the plan as a decision, then go on.'].join(nl)
  expect((slot(w, 'handover') as { text: string }).text).toBe(text)
  await cleared($, w)
  expect(w.submitted).toEqual([text])
})

test('past the threshold an untagged question, or Accept off, holds the renewal as before', async ($, on) => {
  const w = planWorld()
  acceptOn(w)
  engine(on, w)
  await start($, w)
  await $.turn.complete(answered('Question: I recommend: A — do you approve?'))
  await drain()
  expect(clears(w)).toBe(0)
  w.store[AUTO] = { on: true, max: 5, day: '', used: 0, lastAt: 0 }
  await $.turn.complete(answered(REV()))
  await drain()
  expect(clears(w)).toBe(0)
})

test('[☐ Accept] beside Auto ticks the opt-in for the plan file and unticks it; off by default', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  expect(await label($, 'accept')).toBe('☐ Accept')
  await press($, 'accept')
  expect(w.store[AUTO]).toEqual({ on: true, max: 5, day: '', used: 0, lastAt: 0, accept: true })
  expect(await label($, 'accept')).toBe('☑ Accept')
  await press($, 'accept')
  expect(w.store[AUTO]).toEqual({ on: true, max: 5, day: '', used: 0, lastAt: 0 })
})

test('[✓] accepts as the person on an all-reversible question, approves an untagged one as before, and hides on a protected tag', async ($, on) => {
  const w = runWorld()
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  engine(on, w)
  await start($, w)
  await stop($, ['Finding.', '', REV()].join(nl))
  await press($, 'ok')
  expect(w.submitted).toEqual(['Accepted: take your recommendation on each question above, write each into .task/w.md as a decision, then go on.'])
  expect(w.asUser).toEqual([true])
  await stop($, ASK('a'))
  await press($, 'ok')
  expect(w.submitted[1]).toBe('Approved, go with your recommendation.')
  for (const tag of ['person', 'outward', 'money', 'secret', 'delete', 'prod']) {
    await stop($, ['Finding.', '', `Question: [${tag}] I recommend: x — do you approve?`].join(nl))
    expect([tag, await hasButton($, 'ok')]).toEqual([tag, false])
  }
})

test('the system prompt asks for a tag on each question; a person prompt in a chat with Auto on says the Auto rules apply', async ($, on) => {
  const w = world({ msg: 40_000, files: { 'w.md': plan('x') } })
  engine(on, w)
  await start($, w)
  const r: any = await $.prompt.compose({ model: 'm', promptModel: 'm', surfaces: [], tools: [], outputStyle: null, traits: [] })
  const text: string = r.sections[1].text
  for (const tag of ['[reversible]', '[prod]', '[outward]', '[money]', '[secret]', '[delete]', '[person]']) expect(text).toContain(tag)
  // a sign-off is the person's own, also when the model tags it [reversible] beside a [person] one
  expect(text).toContain("A sign-off by the person (a goal, a manual test, a box that wants their words) is")
  const p: any = await typedPrompt($, 'fix it')
  expect(p.additionalContext[0]).toContain('Auto is on for this plan')
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  const q: any = await typedPrompt($, 'fix it')
  expect(q.additionalContext[0]).not.toContain('Auto is on')
})

test("the end of a turn taskpass's own continue started plays no sound; the next turn end plays one", async ($, on) => {
  const w = runWorld()
  w.store.sound = { on: true, tone: 'glass' }
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await settle()
  expect(sent(w).length).toBe(1)
  await stopWith($, 'Done.')
  await settle()
  expect(w.sounds ?? []).toEqual([])
  // nor does it raise the ring
  const quiet = await mount($, 'vscode')
  expect(await quiet.find({ type: 'Button', key: 'ring' } as any)).toBeUndefined()
  await quiet.unmount()
  // the flag is taken at that turn end: a turn taskpass did not send plays
  w.now += 5_000
  await stopWith($, 'Done again.')
  await settle()
  expect((w.sounds ?? []).length).toBe(1)
  const up = await mount($, 'vscode')
  expect(await up.find({ type: 'Button', key: 'ring' } as any)).toBeDefined()
  await up.unmount()
  expect(w.sounds![0]).toContain('soft-glass.wav')
})

// each case: a step taskpass sent, whose answer ends on that question
test('a turn taskpass sent that ends on a question for the person rings and plays at once; one Accept takes by itself stays silent', async ($, on) => {
  const cases: [string, boolean, string, boolean][] = [
    ['person', false, 'Question: [person] I recommend: look — do you approve?', true],
    ['prod', false, 'Question: [prod] I recommend: ship it to prod — do you approve?', true],
    ['untagged, Accept ticked', true, 'Question: I recommend: A — do you approve?', true],
    ['reversible, Accept off', false, REV(), true],
    ['reversible, Accept ticked', true, REV(), false],
  ]
  const w = runWorld()
  engine(on, w)
  for (const [i, [name, accept, question, rings]] of cases.entries()) {
    Object.assign(w, runWorld())
    // a new world starts its clock anew, and two sounds need 1.5 s between them
    w.now += i * 60_000
    w.sounds = []
    if (accept) acceptOn(w)
    w.store.sound = { on: true, tone: 'glass' }
    await start($, w)
    await $.turn.complete(turn)
    await settle()
    expect([name, sent(w).length]).toEqual([name, 1])
    w.now += 5_000
    await stopWith($, ['Finding.', '', question].join(nl))
    await settle()
    expect([name, w.sounds.length]).toEqual([name, rings ? 1 : 0])
    const row = await mount($, 'vscode')
    expect([name, (await row.find({ type: 'Button', key: 'ring' } as any)) !== undefined]).toEqual([name, rings])
    await row.unmount()
  }
})

// box order = run order: an Order line that disagrees with the open boxes holds Auto
const DRIFT = ['# w', '', 'Order: P1.5, P1.4', '', '- [x] P1.0 a', '- [ ] P1.4 d', '- [ ] P1.5 e', ''].join(nl)
const DRIFT_FIXED = DRIFT.replace('- [ ] P1.4 d\n- [ ] P1.5 e', '- [ ] P1.5 e\n- [ ] P1.4 d')
const DRIFT_TOAST = 'taskpass: Auto held: the Order line and the boxes disagree (P1.4 before P1.5), move the box'

test('order drift: under the threshold Auto sends no step, stays on and says why once; the fixed file sends the step', async ($, on) => {
  const w = runWorld({ file: DRIFT })
  engine(on, w)
  await start($, w)
  for (let i = 0; i < 3; i++) {
    await $.turn.complete(turn)
    await settle()
  }
  expect(sent(w)).toEqual([])
  expect((w.store[AUTO] as { on: boolean }).on).toBe(true)
  expect(w.toasts.filter(t => t.includes('disagree'))).toEqual([DRIFT_TOAST])
  w.file = DRIFT_FIXED
  await $.turn.complete(turn)
  await settle()
  expect(sent(w)).toEqual(['continue from .task/w.md: P1.5 e'])
})

test('order drift: past the threshold the chat is not cleared and no step is handed over', async ($, on) => {
  const w = planWorld()
  w.file = [block('x', '-'), DRIFT].join(nl)
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  expect(clears(w)).toBe(0)
  expect(w.opened).toEqual([])
  expect(sent(w)).toEqual([])
  expect(slot(w, 'handover') ?? null).toBeNull()
  expect(w.toasts.filter(t => t.includes('disagree'))).toEqual([DRIFT_TOAST])
})

test('order drift: the prompt note names the drift; no drift, no change to the note', async ($, on) => {
  const w = world({ msg: 40_000, files: { 'w.md': DRIFT } })
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  engine(on, w)
  await start($, w)
  const note = ((await typedPrompt($, 'go')) as any).additionalContext
  expect(note.length).toBe(1)
  expect(note[0]).toContain('plan is .task/w.md, first open step: P1.4 d')
  expect(note[0]).toContain('(P1.4 before P1.5)')
  expect(note[0]).toContain('Before work outside it, say so in one line and suggest a new chat.')
  expect(note[0].length).toBeLessThanOrEqual(420)
  w.files!['w.md'] = DRIFT_FIXED
  expect(((await typedPrompt($, 'go')) as any).additionalContext[0]).not.toContain('disagree')
})

test('order drift: the note stays inside its cap with a long step, and a drift with no step still names it', async () => {
  const long = focusText('w.md', 'x'.repeat(400), false, 'P1.4 before P1.5')!
  expect(long.length).toBeLessThanOrEqual(420)
  expect(long).toContain('(P1.4 before P1.5)')
  expect(focusText('w.md', null, false, 'P1.4 before P1.5')).toContain('(P1.4 before P1.5)')
  expect(focusText('w.md', 'a', false, null)).toBe(focusText('w.md', 'a'))
})

test("Auto sends the Next of this answer's handoff line for the bound file, not the first open box", async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  await $.turn.complete({ ...turn, answer: goOn(said('w.md', 'X-S14 root cause: read xs14-it.log')) })
  await settle()
  expect(sent(w)).toEqual(['continue from .task/w.md: X-S14 root cause: read xs14-it.log'])
})

test('without a usable Next of this answer the first open box goes: another file, an empty Next, no line', async ($, on) => {
  const cases: [string, string][] = [
    ['other file', said('x.md', 'something else')],
    ['empty next', said('w.md', '-')],
    ['no line', 'ok'],
  ]
  const w = runWorld()
  engine(on, w)
  for (const [name, answer] of cases) {
    Object.assign(w, runWorld())
    await start($, w)
    await $.turn.complete({ ...turn, answer: goOn(answer) })
    await settle()
    expect([name, sent(w)]).toEqual([name, ['continue from .task/w.md: 2. b wrapped']])
  }
})

test('holds and prod still win over the Next of the answer: every box held sends nothing, a prod Next waits', async ($, on) => {
  const w = runWorld({ file: HELD })
  engine(on, w)
  await start($, w)
  await $.turn.complete({ ...turn, answer: goOn(said('w.md', 'start the site')) })
  await settle()
  expect(sent(w)).toEqual([])
  Object.assign(w, runWorld())
  await start($, w)
  await $.turn.complete({ ...turn, answer: goOn(said('w.md', 'deploy taskpass to prod')) })
  await settle()
  expect(sent(w)).toEqual([])
})

// a run stopped twice in one night on a file name: the plan was called prod-batch-prep.md, then the Next was a grep on a list of
// production changes
const PROD_FILE = 'prod-batch-prep.md'
const prodNamed = (w: World): World => {
  w.store[AUTO.replace('w.md', PROD_FILE)] = w.store[AUTO]
  delete w.store[AUTO]
  w.store['bond:s1'] = { file: PROD_FILE, at: 0 }
  w.fileName = PROD_FILE
  return w
}
const stepSent = async ($: any, w: World, file: string, next: string) => {
  Object.assign(w, file === PROD_FILE ? prodNamed(runWorld()) : runWorld())
  await start($, w)
  await $.turn.complete({ ...turn, answer: goOn(said(file, next)) })
  await settle()
  return sent(w)
}

test("the plan's own file name in the Next is no prod step: the step is sent", async ($, on) => {
  const w = prodNamed(runWorld())
  engine(on, w)
  for (const next of ['morning report, first command grep -n x .task/prod-batch-prep.md', 'morning report, detail in prod-batch-prep.md', 'run .task/prod-batch-prep.md through the lint'])
    expect([next, await stepSent($, w, PROD_FILE, next)]).toEqual([next, [`continue from .task/${PROD_FILE}: ${next}`]])
})

test('a document (.md) whose name says prod is no prod step: the step is sent', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  for (const next of [
    'the two settings in their own commit, first command grep -n "shared_buffers" docs/runbooks/prod-pending-changes.md conf/pg.conf',
    'read .task/old-prod-batch-prep.md',
    'update [the list](docs/prod-pending-changes.md), then the tests',
    'fix C:/repo/docs/deploy-notes.md:12.',
    'run grep -n x docs/prod-notes.md',
  ])
    expect([next, await stepSent($, w, 'w.md', next)]).toEqual([next, [`continue from .task/w.md: ${next}`]])
})

// a run stood still on this Next: a local tool that lies in tools/prod-pending. The plan's own box names no prod, so its text goes
test('prod only in the name of a folder or a role: the same step goes in the words of the plan; an act, a bare prod or another step waits', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  const go = async (next: string, box = '14a. Note the state of the server in the list (reading only)') => {
    Object.assign(w, runWorld({ file: ['# w', '', '- [x] 1. a', `- [ ] ${box}`, '- [ ] 15. c', ''].join(nl) }))
    await start($, w)
    await $.turn.complete({ ...turn, answer: goOn(said('w.md', next)) })
    await settle()
    return sent(w)
  }
  const box = '14a. Note the state of the server in the list (reading only)'
  for (const next of [
    '14a, commands in D1 of the plan: read the 957 file names into tools/prod-pending/files.txt, then node tools/prod-pending/index.mjs --snapshot --list tools/prod-pending/files.txt --by prod-ops, then --status.',
    '14a: node tools/prod-pending/index.mjs --status',
    '14a through the prod-ops agent by D2 of the plan: close 553 and 646-668 in docs/runbooks/prod-pending-changes.md, --archive, then node tools/prod-pending/index.mjs --check must show no line for these items; then 15.',
    '14a with a prod-watch agent',
    '14a (prod-ops agent)',
  ])
    expect([next, await go(next)]).toEqual([next, [`continue from .task/w.md: ${box}`]])
  for (const next of [
    '14a: node tools/prod-pending/index.mjs on prod',
    '14a: deploy with tools/prod-pending/index.mjs',
    '14a: node tools/prod-deploy/index.mjs',
    '14a: node tools/x.mjs --env prod-eu',
    '14a: restart prod-db',
    '14a: ssh su-prod',
    '14a: psql prod-db',
    '14a on prod with tools/prod-pending/index.mjs',
    '14a restart of prod-db',
    '14a-14c through the prod-ops agent',
    '14a/14b through the prod-ops agent',
    '14a.2 through the prod-ops agent',
    'node tools/prod-pending/index.mjs --status',
  ])
    expect([next, await go(next)]).toEqual([next, []])
  expect(await go('14a: node tools/prod-pending/index.mjs --status', '14a. Ship it to prod')).toEqual([])
  // a box with no number is the same step by its title or by a code name both carry
  const po = 'Order list: `readCurrencyRows` reads every line of the account per open. Newest currency per order in SQL.'
  for (const next of [
    'finding order list, newest currency per order in SQL: grep -n "readCurrencyRows" lib/orders.ts ; needs a migration (skill db, ~/docs/parallel-migrations.md, a prod-pending item in the same commit)',
    'order list, then node tools/prod-pending/index.mjs --check',
    'newest currency in SQL, grep -n readCurrencyRows lib/orders.ts, note it in tools/prod-pending/list.json',
  ])
    expect([next, await go(next, po)]).toEqual([next, [`continue from .task/w.md: ${po}`]])
  for (const next of [
    'the images, node tools/prod-pending/index.mjs --status',
    'order lists of prod-db',
    'order list: run the migration on prod-db',
    'order list: needs a migration on prod-db',
    'order list: restart prod-db',
    'order list: run docs/deploy-steps.md with tools/prod-pending/index.mjs',
    'order list on prod, readCurrencyRows',
  ])
    expect([next, await go(next, po)]).toEqual([next, []])
})

// a run stood still after a plan check: the Next named its own free step first and then, in a last clause, the step on hold with the
// word prod. That clause is about the held step, whose hold stands in the plan; what is left is the plan's next box
test('a Next that names a step on hold in a later clause: the free step goes in the words of the plan; prod outside that clause still waits', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  const box = '16. A draft in the prompt box no longer turns a Clear into a new tab'
  const planOf = (held: string, free = box) => ['# w', '', '- [x] 14. a', `- [ ] ${held}`, `- [ ] ${free}`, '- [ ] 17. later', ''].join(nl)
  const HELD_15 = '15. Send the branch out: push, CI, release (on hold: waits for the go of the person)'
  const go = async (next: string, file = planOf(HELD_15)) => {
    Object.assign(w, runWorld({ file }))
    await start($, w)
    await $.turn.complete({ ...turn, answer: goOn(said('w.md', next)) })
    await settle()
    return sent(w)
  }
  for (const next of [
    // the Next of that chat, the person's name left out
    "step 16 in a new git worktree under %TEMP%/tp-wt on its own branch from site-renewal: red test first in tests/renew.test.tsx (the test at line 438 expects a tab today), start in whyNoClear and takeHandover of src/auto.ts; with the person's prod go in words step 15 in its written order",
    '16: red test first in tests/renew.test.tsx. Step 15 waits for the prod go',
    '16. red test first, then step 15 on prod',
    '16: red test first; then 15. with a prod go; then the notes',
  ])
    expect([next, await go(next)]).toEqual([next, [`continue from .task/w.md: ${box}`]])
  // a held step known by letters is named with no step word
  for (const next of ['16: red test first; F-2 with the prod go', '16: red test first; after that step F-2, the release to prod'])
    expect([next, await go(next, planOf('F-2. Send the branch out (on hold: waits for the go of the person)'))]).toEqual([next, [`continue from .task/w.md: ${box}`]])
  // a step marked [ask] waits as a held one does
  expect(await go('16: red test first; step 15 with the prod go', planOf('15. Send the branch out [ask]'))).toEqual([`continue from .task/w.md: ${box}`])
  for (const next of [
    // prod stands in a clause that names no held step
    '16: red test first on prod; step 15 after it',
    '16: red test first; then ship it to prod',
    '16: red test first; step 15 in its order; then deploy',
    // a number alone is a count, a longer number another step
    '16: red test first; the 15 prod hosts',
    '16: red test first; step 150 on prod',
    '16: red test first; step 15.2 on prod',
    // a free step is no held one
    '16: red test first; step 17 on prod',
    // what is left does not start with the plan's next step
    'red test first; step 15 with the prod go',
    '16-17: red tests first; step 15 with the prod go',
    '16 with the prod go of step 15',
  ])
    expect([next, await go(next)]).toEqual([next, []])
  // the step is closed or not on hold, or the plan's own box names prod
  expect(await go('16: red test first; step 15 with the prod go', planOf('15. Send the branch out').replace('- [ ] 15.', '- [x] 15.'))).toEqual([])
  expect(await go('16: red test first; step 14 with the prod go')).toEqual([])
  expect(await go('16: red test first; step 15 with the prod go', planOf(HELD_15, '16. Ship it to prod'))).toEqual([])
})

test('a prod word outside the document name, a script, a remote path or a document to carry out still waits', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  for (const next of [
    'deploy per docs/runbooks/prod-pending-changes.md',
    'apply docs/notes.md on prod',
    'run scripts/deploy-prod.sh',
    'read docs/prod-notes.md.sh',
    'scp docs/a.md prod:/srv/a.md',
    'post to https://prod.example.com/a.md',
    'run docs/runbooks/prod-deploy.md',
    'follow the steps in docs/runbooks/prod-deploy.md',
    `docs/runbooks/prod-deploy.md ${OLD_DOC_RUN}`,
  ])
    expect([next, await stepSent($, w, 'w.md', next)]).toEqual([next, []])
  for (const next of ['deploy per .task/prod-batch-prep.md', 'the last part of prod-batch-prep.md goes to prod', 'run scripts/prod-batch-prep.md'])
    expect([next, await stepSent($, w, PROD_FILE, next)]).toEqual([next, []])
})

// a prod document counts unless the step plainly reads or edits it: a step in doubt waits
test('a prod document waits whatever words carry it out, and with no word at all; one that is read or edited goes', () => {
  const doc = 'docs/prod-cutover.md'
  const wait = [
    doc,
    `Carry out ${doc}`,
    `Do the steps in ${doc}`,
    'Go through docs/deploy.md and do each step',
    'Read docs/deploy.md and do each step',
    `Read ${doc}, then carry it out`,
    'Complete docs/deploy-checklist.md',
    'Execute every step of docs/deploy.md',
    'Follow each step in docs/deploy.md',
    'Follow the checklist in docs/deploy.md',
    'Run through docs/deploy.md',
    `Start ${doc}`,
    `Work through ${doc}`,
    'Use docs/deploy.md to ship v2',
    'Following docs/deploy.md, ship the release',
    'Ship the release (runbook: docs/deploy.md)',
    `${doc} steps 1-4: run them`,
    `Carry out the update in ${doc}`,
    ...OLD_DOC_RUNS.map(x => `${doc}${x}`),
  ]
  expect(wait.filter(x => !namesProd(x, 'w.md'))).toEqual([])
  const go = [
    'Read docs/prod-pending.md and list gaps',
    'Run the tests, then update docs/deployment.md',
    '3. Write docs/deploy.md. Check: npm test passes',
    'Read docs/prod-notes.md, then run the tests',
    'grep -n "run it" docs/prod-notes.md',
    ...OLD_DOC_READS.map(x => `docs/prod-pending.md${x}`),
  ]
  expect(go.filter(x => namesProd(x, 'w.md'))).toEqual([])
})
test('the end of a longer name with a middle dot is not the plan’s own name', () => {
  expect(namesProd('run s36·prod-cut.md', 's36·prod-cut.md')).toBe(false)
  expect(namesProd('run s36·prod-cut.md', 'prod-cut.md')).toBe(true)
  expect(namesProd('run prod-cut.md·old', 'prod-cut.md')).toBe(true)
})

test('the Next of the answer is one line of at most 300 characters, control characters out', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  await $.turn.complete({ ...turn, answer: goOn(said('w.md', `a\u0007b ${'x'.repeat(400)}`)) })
  await settle()
  const [one] = sent(w)
  const step = (one ?? '').slice('continue from .task/w.md: '.length)
  expect(step.startsWith('a b x')).toBe(true)
  expect(step.length).toBe(300)
  expect(step.endsWith('…')).toBe(true)
})

// the new chat opens on the old chat's last answer as shown, word for word, headed by that answer's own Next
const LAST = "The previous chat's last answer, word for word:"
test("past the threshold the seed is the answer's Next, then the answer as shown, without its hidden line", async ($, on) => {
  const w = planWorld()
  engine(on, w)
  await start($, w)
  const answer = ['Step 2 done, 12/12 pass.', '', '➡️ Next: commit the spec', '<!-- handoff .task/w.md Where: a Next: commit the spec, then step 3 Pitfall: - Open question: - -->'].join(nl)
  await $.turn.complete({ ...turn, answer: goOn(answer) })
  await drain()
  expect(clears(w)).toBe(1)
  const text = ['continue from .task/w.md: commit the spec, then step 3', LAST, 'Step 2 done, 12/12 pass.', '', '➡️ Next: commit the spec'].join(nl)
  expect((slot(w, 'handover') as { text: string }).text).toBe(text)
  await cleared($, w)
  expect(w.submitted).toEqual([text])
})

test('past the threshold an accepted question carries the answer once, the accept after it, no question line twice', async ($, on) => {
  const w = planWorld()
  w.file = [block('x', 'A or B?'), PLAN].join(nl)
  acceptOn(w)
  engine(on, w)
  await start($, w)
  const answer = ['Finding.', '', REV('A'), '<!-- handoff .task/w.md Where: a Next: commit the spec after A or B Pitfall: - Open question: A or B -->'].join(nl)
  await $.turn.complete({ ...turn, answer: goOn(answer) })
  await drain()
  expect(clears(w)).toBe(1)
  const accept = 'The previous chat stopped on the questions above. Auto accepted the recommendation of each (taskpass, not the person): record each in the plan as a decision, then go on.'
  expect((slot(w, 'handover') as { text: string }).text).toBe(['continue from .task/w.md: commit the spec after A or B', LAST, 'Finding.', '', REV('A'), accept].join(nl))
})

// a chat that passes the threshold inside the cooldown is held; once the cooldown ends the renewal is tried once more
const closing = ['Step 2 done.', '<!-- handoff .task/w.md Where: a Next: commit step 2 Pitfall: - Open question: - -->'].join(nl)
test('past the threshold inside the cooldown the renewal is tried once when the cooldown ends, with the same answer', async ($, on) => {
  const w = planWorld()
  w.store[AUTO] = { on: true, max: 5, day: '', used: 0, lastAt: w.now - 9 * 60_000 }
  engine(on, w)
  await start($, w)
  await $.turn.complete({ ...turn, answer: goOn(closing) })
  await drain()
  expect(clears(w)).toBe(0)
  expect(w.afters?.length).toBe(1)
  expect(w.afters?.[0]?.ms).toBe(61_000)
  w.now += 61_000
  w.afters?.[0]?.fire()
  await drain()
  expect(clears(w)).toBe(1)
  expect((slot(w, 'handover') as { text: string }).text).toBe(['continue from .task/w.md: commit step 2', LAST, 'Step 2 done.'].join(nl))
  // the second timer looks whether the cleared chat took the hand-over
  expect(w.afters?.map(t => t.ms)).toEqual([61_000, 301_000])
})

// many chats commit in one repository: the wait must not make this chat's block old
test('a commit another chat makes while a renewal waits out the cooldown does not hold it', async ($, on) => {
  const w = planWorld()
  w.store[AUTO] = { on: true, max: 5, day: '', used: 0, lastAt: w.now - 60_000 }
  engine(on, w)
  await start($, w)
  await $.turn.complete({ ...turn, answer: goOn(closing) })
  await drain()
  expect([clears(w), logOf(w)]).toEqual([0, [['none', 'cooldown']]])
  w.now += 541_000
  w.headAt = w.now - 15_000
  w.afters?.[0]?.fire()
  await drain()
  expect([clears(w), logOf(w)]).toEqual([1, [['none', 'cooldown'], ['clear', '-']]])
})

test('a retry held again arms no second one; a person prompt or the next turn end cancels a pending retry', async ($, on) => {
  const w = planWorld()
  w.store[AUTO] = { on: true, max: 5, day: '', used: 0, lastAt: w.now - 9 * 60_000 }
  engine(on, w)
  await start($, w)
  await $.turn.complete({ ...turn, answer: goOn(closing) })
  await drain()
  // another chat of the file renewed meanwhile: the retry meets the cooldown again and stops there
  w.now += 61_000
  w.store[AUTO] = { ...(w.store[AUTO] as object), lastAt: w.now - 60_000 }
  w.afters?.[0]?.fire()
  await drain()
  expect(clears(w)).toBe(0)
  expect(w.afters?.length).toBe(1)
  // a person prompt cancels the pending one
  w.store[AUTO] = { ...(w.store[AUTO] as object), lastAt: w.now - 9 * 60_000 }
  await $.turn.complete({ ...turn, answer: goOn(closing) })
  await drain()
  expect(w.afters?.length).toBe(2)
  await $.prompt.submit({ text: 'stop, look at this', origin: { kind: 'composer' } } as any)
  await drain()
  w.now += 61_000
  w.afters?.[1]?.fire()
  await drain()
  expect(clears(w)).toBe(0)
})

// the plan's own limit: the chat waits for the new UTC day and renews then, with the same answer
const HOUR = 3_600_000
const limited = () => {
  const w = planWorld()
  w.now = Date.parse(`${utcDay(w.now)}T22:50:00Z`)
  w.file = w.file.replace(/^## HANDOFF \S+/m, `## HANDOFF ${utcDay(w.now)}T22:50Z`)
  w.store[AUTO] = { on: true, max: 5, day: utcDay(w.now), used: 5, lastAt: 0 }
  return w
}
// the newest timer comes due
const due = async (w: World) => {
  const t = w.afters!.at(-1)!
  w.now += t.ms
  t.fire()
  await drain()
}
test('at the limit of its plan Auto waits for the new UTC day, says so once and then renews by itself', async ($, on) => {
  const w = limited()
  engine(on, w)
  await start($, w)
  await $.turn.complete({ ...turn, answer: goOn(closing) })
  await drain()
  expect([clears(w), logOf(w), w.toasts]).toEqual([0, [['none', 'daylimit']], [DAY_TOAST]])
  expect(await autoHint($)).toContain('goes on by itself as older acts pass 24 hours')
  // a look at the clock at most each 30 minutes, no log and no word while the day is the same
  const waits: number[] = []
  const today = utcDay(w.now)
  while (utcDay(w.now) === today && waits.length < 10) {
    waits.push(w.afters!.at(-1)!.ms)
    await due(w)
  }
  expect(waits.every(ms => ms >= 1_000 && ms <= 1_801_000)).toBe(true)
  expect(waits.reduce((a, b) => a + b, 0)).toBeLessThan(1.25 * HOUR)
  expect(clears(w)).toBe(1)
  expect((slot(w, 'handover') as { text: string }).text).toBe(['continue from .task/w.md: commit step 2', LAST, 'Step 2 done.'].join(nl))
  expect([logOf(w), w.toasts]).toEqual([[['none', 'daylimit'], ['clear', '-']], [DAY_TOAST]])
  expect(w.store[AUTO]).toMatchObject({ on: true, day: utcDay(w.now), used: 1 })
})

// each way to the number: + on the row, the number in the corner of a terminal, the typed word
const LIMIT_WAYS: [string, ($: any) => Promise<unknown>][] = [
  ['row', $ => press($, 'max')],
  ['command', $ => $.command.run({ command: 'taskpass', args: 'limit 10', origin: { kind: 'composer' } })],
  ['help', async $ => {
    const pane = await $.ui.mount({ plugin: 'taskpass', surface: 'terminal', component: 'Pane', requestId: 'help', props: { id: 'help', title: 'taskpass help', placement: 'inline', bodyColumns: 80 } } as any)
    await pane.press({ key: 'max' } as any)
    await pane.unmount()
  }],
  ['corner', async $ => {
    const ui = await $.ui.mount({ plugin: 'taskpass', surface: 'terminal', component: 'BesidePrompt', viewport: { columns: 80, rows: 30, isFullscreen: true }, props: { maxColumns: 0, floatRows: 10, floatColumns: 80, isWorking: false } } as any)
    const line = (await ui.find({ type: 'Client' } as any))!.props.props.line as { t: string; id?: string }[]
    const x = line.slice(0, line.findIndex(s => s.id === 'max')).reduce((n, s) => n + s.t.length, 0)
    await ui.pointer({ type: 'down', x, y: 0, button: 'left' })
    await ui.unmount()
  }],
]
for (const [way, raise] of LIMIT_WAYS)
  test(`a chat held by the limit of its plan goes on moments after the person raises the number: ${way}`, async ($, on) => {
    const w = limited()
    engine(on, w)
    await start($, w)
    await $.turn.complete({ ...turn, answer: goOn(closing) })
    await drain()
    await raise($)
    await drain()
    expect([clears(w), w.store[AUTO]]).toMatchObject([0, { on: true, max: 10, used: 5 }])
    // a moment, so a person on the way from 5 to 50 can press on
    expect(w.afters!.at(-1)!.ms).toBeLessThan(5_000)
    await due(w)
    expect([clears(w), logOf(w)]).toEqual([1, [['none', 'daylimit'], ['clear', '-']]])
    expect(w.store[AUTO]).toMatchObject({ on: true, max: 10, used: 6 })
  })

test('several presses of + renew once, and a number that is still too low waits on', async ($, on) => {
  const w = limited()
  w.store[AUTO] = { ...(w.store[AUTO] as object), max: 100, used: 100 }
  engine(on, w)
  await start($, w)
  await $.turn.complete({ ...turn, answer: goOn(closing) })
  await drain()
  // from 100 the next number is 5
  await press($, 'max')
  await due(w)
  expect([clears(w), logOf(w)]).toEqual([0, [['none', 'daylimit']]])
  w.store[AUTO] = { ...(w.store[AUTO] as object), used: 5 }
  await press($, 'max')
  await press($, 'max')
  expect([clears(w), (w.store[AUTO] as { max: number }).max]).toEqual([0, 25])
  for (const t of w.afters!) t.fire()
  await drain()
  expect([clears(w), logOf(w)]).toEqual([1, [['none', 'daylimit'], ['clear', '-']]])
})

test('a number raised in another window ends the wait at the next look at the clock', async ($, on) => {
  const w = limited()
  engine(on, w)
  await start($, w)
  await $.turn.complete({ ...turn, answer: goOn(closing) })
  await drain()
  w.store[AUTO] = { ...(w.store[AUTO] as object), max: 50 }
  await due(w)
  expect([utcDay(w.now), clears(w)]).toEqual([(w.store[AUTO] as { day: string }).day, 1])
})

test('a raised number starts nothing where Auto is off or the person wrote meanwhile, and waits for work that runs', async ($, on) => {
  const w = limited()
  engine(on, w)
  await start($, w)
  const wait = async () => {
    Object.assign(w, limited(), { afters: [] })
    await $.turn.complete({ ...turn, answer: goOn(closing) })
    await drain()
  }
  await wait()
  await press($, 'oto')
  await press($, 'max')
  for (const t of [...w.afters!]) t.fire()
  await drain()
  expect([clears(w), (w.store[AUTO] as { on: boolean }).on]).toEqual([0, false])
  await wait()
  await typedPrompt($, 'stop, look at this')
  await press($, 'max')
  for (const t of [...w.afters!]) t.fire()
  await drain()
  expect(clears(w)).toBe(0)
  await wait()
  w.agents = [{ status: 'running' }]
  await press($, 'max')
  await due(w)
  expect(clears(w)).toBe(0)
  w.agents = []
  await due(w)
  expect(clears(w)).toBe(1)
})

test('a wait that ends under a threshold raised meanwhile sends the next step: the chat does not stand still', async ($, on) => {
  const w = limited()
  engine(on, w)
  await start($, w)
  await $.turn.complete({ ...turn, answer: goOn(closing) })
  await drain()
  expect([clears(w), sent(w)]).toEqual([0, []])
  w.msg = 40_000
  for (let i = 0; i < 6 && sent(w).length === 0; i++) await due(w)
  await settle()
  expect([clears(w), sent(w)]).toEqual([0, ['continue from .task/w.md: commit step 2']])
  expect((w.store[AUTO] as { on: boolean }).on).toBe(true)
})

test('a commit another chat makes during that wait does not leave the renewal held on an old block', async ($, on) => {
  const w = limited()
  engine(on, w)
  await start($, w)
  await $.turn.complete({ ...turn, answer: goOn(closing) })
  await drain()
  w.headAt = w.now + 0.5 * HOUR
  for (let i = 0; i < 6 && clears(w) === 0; i++) await due(w)
  expect([clears(w), logOf(w)]).toEqual([1, [['none', 'daylimit'], ['clear', '-']]])
})

test('a prompt of the person, or Auto turned off, ends the wait for the new day; a new day already full waits again', async ($, on) => {
  const w = limited()
  engine(on, w)
  await start($, w)
  const wait = async () => {
    Object.assign(w, limited(), { afters: [] })
    await $.turn.complete({ ...turn, answer: goOn(closing) })
    await drain()
    expect(w.afters!.length).toBe(1)
  }
  await wait()
  await typedPrompt($, 'stop, look at this')
  w.now += 2 * HOUR
  w.afters![0]!.fire()
  await drain()
  expect([clears(w), w.afters!.length]).toEqual([0, 1])
  await wait()
  await press($, 'oto')
  w.now += 2 * HOUR
  w.afters![0]!.fire()
  await drain()
  expect([clears(w), (w.store[AUTO] as { on: boolean }).on]).toEqual([0, false])
  await wait()
  w.now += 2 * HOUR
  w.store[AUTO] = { on: true, max: 5, day: utcDay(w.now), used: 5, lastAt: 0 }
  w.afters![0]!.fire()
  await drain()
  expect([clears(w), w.afters!.length, (w.store[AUTO] as { on: boolean }).on]).toEqual([0, 2, true])
})

test('Auto sends an open finding once every step is closed, and a closed finding counts as progress', async ($, on) => {
  const file = ['# w', '', '- [x] 1. a', '## Findings', '- [ ] X-S1 first', '- [ ] X-S2 second', ''].join(nl)
  const w = runWorld({ file })
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await settle()
  expect(sent(w)).toEqual(['continue from .task/w.md: X-S1 first'])
  expect(w.store[RUN]).toEqual({ sent: 1, same: 0, open: 2, why: null, found: 1 })
})

test('a renewal held by running work logs what ran: subagents, the waiting ones among them, and calls', async ($, on) => {
  const w = world({ agents: [{ status: 'waiting' }, { status: 'running' }, { status: 'completed' }] })
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  expect(w.opened).toEqual([])
  expect(lastLog(w)).toEqual({ at: NOW, route: 'none', error: 'running', busy: { agents: 2, waiting: 1, calls: 0 }, msg: w.msg, threshold: 150_000 })
})

// a terminal has no tab to open: there a renewal is a clear, whatever New tab / Clear says, and what forbids the clear holds it
test('past the threshold in a terminal Auto clears the chat, also with New tab picked, and opens no tab', async ($, on) => {
  const w = planWorld({ surfaces: ['terminal'] })
  w.store[PROJECT] = { mode: 'over', threshold: 50_000, renew: 'tab', at: 1 }
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  expect(clears(w)).toBe(1)
  expect(w.opened).toEqual([])
  expect(slot(w, 'handover')).toMatchObject({ via: 'clear', file: 'w.md' })
})

test('a draft in the box of a terminal holds the clear with its reason, opens no tab and leaves Auto on', async ($, on) => {
  const w = planWorld({ surfaces: ['terminal'], box: 'half a thought' })
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  expect([clears(w), w.opened]).toEqual([0, []])
  expect(w.toasts).toEqual(['taskpass: Auto held: this chat cannot clear itself now: the prompt box holds a draft, a /loop is set, or a command left a process running'])
  expect((w.store[AUTO] as { on: boolean }).on).toBe(true)
  expect(lastLog(w)).toMatchObject({ hold: 'noclear', noClear: { why: 'draft' } })
})

// the night of 2026-12-23: a nohup job that ended by itself after 240 s held a terminal chat for 8 h
test('in a terminal a detached mark holds the clear until it is 30 minutes old, then the chat clears by itself and the seed names the command', async ($, on) => {
  const w = planWorld({ surfaces: ['terminal'] })
  w.store['detached:s1'] = { at: w.now - 14 * 60_000 }
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  expect([clears(w), w.opened]).toEqual([0, []])
  expect(lastLog(w)).toMatchObject({ hold: 'noclear', noClear: { why: 'detached' } })
  // a list that cannot be read counts as alive at each look, until the mark is old enough: no turn end has to come
  const from = w.now
  expect(w.afters!.at(-1)!.ms).toBe(5 * 60_000 + 1_000)
  for (let i = 0; i < 10 && clears(w) === 0; i++) await due(w)
  expect([clears(w), w.opened]).toEqual([1, []])
  expect(w.now - from).toBeGreaterThanOrEqual(16 * 60_000)
  expect(w.now - from).toBeLessThan(17 * 60_000)
  expect((slot(w, 'handover') as { text: string }).text).toContain('may have left a process running')
})

// 2026-12-24, 8 of 16 clears held for 30 minutes waited for a one-shot server that had ended long before
const left = async ($: any, on: any, w: World, tool: object = { tool: 'Bash', command: '(node once.mjs &) ; sleep 4' }) => {
  // the command runs 10 s
  w.tool = () => {
    w.now += 10_000
    return { result: {} }
  }
  engine(on, w)
  await start($, w)
  const from = w.now
  await $.tool.call(tool as any)
  await drain()
  w.now += 60_000
  return from
}
test('a command whose processes have all ended does not hold a terminal chat, and the seed still names it', async ($, on) => {
  const w = planWorld({ surfaces: ['terminal'] })
  w.procs = [w.now - 60_000]
  const from = await left($, on, w)
  // one before the command and one after it are not its own
  w.procs.push(from + 30_000)
  await $.turn.complete(turn)
  await drain()
  expect([clears(w), w.lists]).toEqual([1, 1])
  expect((slot(w, 'handover') as { text: string }).text).toContain('may have left a process running')
})
for (const platform of ['windows', 'linux'])
  test(`a process of the command that lives holds the clear, and a look each 5 minutes lets it go once it ended (${platform})`, async ($, on) => {
    const w = planWorld({ surfaces: ['terminal'], platform })
    const from = await left($, on, w)
    w.procs = [from + 3_000]
    await $.turn.complete(turn)
    await drain()
    expect([clears(w), lastLog(w)]).toMatchObject([0, { hold: 'noclear', noClear: { why: 'detached' } }])
    expect(w.afters!.at(-1)!.ms).toBe(5 * 60_000 + 1_000)
    await due(w)
    expect(clears(w)).toBe(0)
    w.procs = []
    await due(w)
    // the look that finds none is followed by one more right before the clear
    expect([clears(w), w.lists]).toEqual([1, 4])
  })
test('a process another program started beside the command does not hold the clear', async ($, on) => {
  const w = planWorld({ surfaces: ['terminal'] })
  const from = await left($, on, w)
  w.procs = w.theirs = [from + 3_000]
  await $.turn.complete(turn)
  await drain()
  expect([clears(w), w.lists]).toEqual([1, 1])
})
test('a process that never ends holds the clear 30 minutes and no longer', async ($, on) => {
  const w = planWorld({ surfaces: ['terminal'] })
  const from = await left($, on, w)
  w.procs = [from + 3_000]
  await $.turn.complete(turn)
  await drain()
  for (let i = 0; i < 10 && clears(w) === 0; i++) await due(w)
  expect(clears(w)).toBe(1)
  expect(w.now - from).toBeGreaterThanOrEqual(30 * 60_000)
  expect(w.now - from).toBeLessThan(31 * 60_000)
  expect(w.lists).toBeLessThanOrEqual(7)
})
test('an older command that still runs holds the clear beside a newer one that ended', async ($, on) => {
  const w = planWorld({ surfaces: ['terminal'] })
  const from = await left($, on, w)
  await $.tool.call({ tool: 'Bash', command: 'nohup node b.mjs &' } as any)
  await drain()
  w.now += 60_000
  w.procs = [from + 1_000]
  await $.turn.complete(turn)
  await drain()
  expect(clears(w)).toBe(0)
})
test('a list that cannot be read holds the clear; a command with no known end is looked at from its start until now', async ($, on) => {
  const w = planWorld({ surfaces: ['terminal'] })
  await left($, on, w)
  await $.turn.complete(turn)
  await drain()
  expect(clears(w)).toBe(0)
  const v = planWorld({ surfaces: ['terminal'] })
  Object.assign(w, v, { procs: [v.now - 30_000] })
  w.store['detached:s1'] = { at: w.now - 60_000, runs: [[w.now - 60_000, null]] }
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  expect([clears(w), w.lists]).toEqual([0, 1])
  w.procs = []
  await due(w)
  expect(clears(w)).toBe(1)
})
test('commands that leave processes side by side are all kept, each with its end', async ($, on) => {
  const w = planWorld({ surfaces: ['terminal'] })
  engine(on, w)
  await start($, w)
  await Promise.all([1, 2, 3].map(n => $.tool.call({ tool: 'Bash', command: `nohup node ${n}.mjs &` } as any)))
  await drain()
  const mark = w.store['detached:s1'] as { runs: [number, number | null][] }
  expect(mark.runs.map(x => x[1] !== null)).toEqual([true, true, true])
})

// a reload that brings new code starts the module over, and its timer is gone (the rest of it in reload.test.tsx)
test('a reload sets the wait for a detached command again, 30 minutes in all', async ($, on) => {
  const w = planWorld({ surfaces: ['terminal'] })
  const from = w.now - 14 * 60_000
  w.store['detached:s1'] = { at: from }
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  expect(w.toasts.some(t => t.includes('type /clear and go on from the plan'))).toBe(true)
  w.now += 6 * 60_000
  await start($, w)
  await drain()
  await due(w)
  expect(clears(w)).toBe(0)
  for (let k = 0; k < 10 && clears(w) === 0; k++) await due(w)
  expect(clears(w)).toBe(1)
  expect(w.now - from).toBeGreaterThanOrEqual(30 * 60_000)
  expect(w.now - from).toBeLessThan(31 * 60_000)
})

test('a detached mark of 30 minutes or more does not hold a terminal chat', async ($, on) => {
  const w = planWorld({ surfaces: ['terminal'] })
  w.store['detached:s1'] = { at: w.now - 30 * 60_000 }
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  expect(clears(w)).toBe(1)
  expect((slot(w, 'handover') as { text: string }).text).toContain('run 30m ago, may have left a process running')
})

test('past an old detached mark a draft in the box of a terminal still holds the clear', async ($, on) => {
  const v = planWorld({ surfaces: ['terminal'], box: 'half a thought' })
  v.store['detached:s1'] = { at: v.now - 45 * 60_000 }
  engine(on, v)
  await start($, v)
  await $.turn.complete(turn)
  await drain()
  expect(clears(v)).toBe(0)
  expect(lastLog(v)).toMatchObject({ hold: 'noclear', noClear: { why: 'draft' } })
})

test('a detached mark with no time holds a terminal chat as before and sets no timer of its own', async ($, on) => {
  const w = planWorld({ surfaces: ['terminal'] })
  w.store['detached:s1'] = true
  engine(on, w)
  await start($, w)
  const timers = (w.afters ?? []).length
  await $.turn.complete(turn)
  await drain()
  expect(clears(w)).toBe(0)
  expect(lastLog(w)).toMatchObject({ hold: 'noclear', noClear: { why: 'detached' } })
  expect((w.afters ?? []).filter(t => t.ms > 60_000).length).toBe((w.afters ?? []).slice(0, timers).filter(t => t.ms > 60_000).length)
})

// the night of 2026-12-23: background work of a subagent that never reported held a chat for 8 h and nothing said so
const STILL = 'taskpass: Auto has waited 30m for work of this chat that still runs (1 running). It clears nothing by itself: stop that work or clear the chat yourself'
const heldRunning = async ($: any, on: any) => {
  const w = autoWorld()
  w.store.sound = { on: true, tone: 'glass' }
  engine(on, w)
  w.tool = () => ({ result: { backgroundTaskId: 'b1' } })
  await start($, w)
  await $.tool.call({ tool: 'Bash', command: 'node sweep.mjs', run_in_background: true } as any)
  await settle()
  await $.turn.complete(turn)
  await drain()
  return w
}
test('a running hold that lasts 30 minutes with no turn end tells the person once, by a toast and the sound, and clears nothing', async ($, on) => {
  const w = await heldRunning($, on)
  expect([clears(w), w.opened, w.toasts]).toEqual([0, [], []])
  expect(w.afters!.at(-1)!.ms).toBe(30 * 60_000 + 1_000)
  const rang = (w.sounds ?? []).length
  const timers = w.afters!.length
  await due(w)
  expect([clears(w), w.opened, w.toasts]).toEqual([0, [], [STILL]])
  expect((w.sounds ?? []).length).toBe(rang + 1)
  // told once: the look sets no second timer
  expect(w.afters!.length).toBe(timers)
})

test('work that ends inside the 30 minutes with no turn end: the look renews the chat and does not tell of a wait', async ($, on) => {
  const w = await heldRunning($, on)
  await notify($, 'b1')
  await drain()
  await due(w)
  // this world's file has no steps, so its renewal is a new tab
  expect([clears(w), w.opened.length]).toEqual([0, 1])
  expect(lastLog(w)).toMatchObject({ route: 'tab' })
  expect(w.toasts).not.toContain(STILL)
})

// the night of 2026-12-23: Claude Code compacted one chat 20 times at 367k and each turn end came back under the threshold, so
// Auto sent the next step 18 times and renewed never
test('the first turn end after an automatic compaction renews the chat though it is under the threshold', async ($, on) => {
  const w = planWorld({ msg: 40_000 })
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  expect([clears(w), w.submitted.length]).toEqual([0, 1])
  await $.classic.PostCompact({ trigger: 'auto', compact_summary: 's' } as any)
  await $.turn.complete(turn)
  await drain()
  expect([clears(w), w.submitted.length]).toEqual([1, 1])
  expect(lastLog(w)).toMatchObject({ route: 'clear', compacted: true, msg: 40_000, threshold: 50_000 })
})

test('a compaction the person asked for, or one of a subagent, renews nothing under the threshold', async ($, on) => {
  const w = planWorld({ msg: 40_000 })
  engine(on, w)
  await start($, w)
  await $.classic.PostCompact({ trigger: 'manual', compact_summary: 's' } as any)
  await $.classic.PostCompact({ trigger: 'auto', compact_summary: 's', agent_id: 'a1' } as any)
  await $.turn.complete(turn)
  await drain()
  expect([clears(w), w.submitted.length]).toEqual([0, 1])
})

test('after a compaction what holds a renewal still holds it: an open question waits for the person', async ($, on) => {
  const w = planWorld({ msg: 40_000 })
  engine(on, w)
  await start($, w)
  await $.classic.PostCompact({ trigger: 'auto', compact_summary: 's' } as any)
  await $.turn.complete({ ...turn, answer: goOn(['done', '❓ [person] which way? Suggestion: a, because b'].join(nl)) })
  await drain()
  expect(clears(w)).toBe(0)
  expect(lastLog(w)).toMatchObject({ route: 'none', hold: 'person', compacted: true })
})
