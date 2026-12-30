// With no step left to send Auto works the findings, and one finding brings the next: at most three go out in a row with no word of the
// person, also across a clear. Seen 2026-12-29: every step on hold, 19 findings closed, 15 of them off the plan's goal.
import { expect, test } from 'claude-code/testing'
import { blockSection } from '../src/handoff.ts'
import { checkText, endText, heldText } from '../src/send.ts'
import { saneRun } from '../src/store.ts'
import { AUTO, block, cleared, clears, drain, engine, goOn, mount, nl, notify, planWorld, RUN, runWorld, sent, settle, slot, start, turn, typedPrompt } from './world.ts'
import type { World } from './world.ts'

const HELD = '- [ ] 2. b (on hold: a date)'
// n findings, the first `closed` of them ticked
const plan = (closed: number, n = 9, step = HELD) =>
  ['# w', '', '- [x] 1. a', step, '## Findings', ...Array.from({ length: n }, (_, i) => `- [${i < closed ? 'x' : ' '}] F${i + 1}. label ${i + 1}`), ''].join(nl)
const TOAST = 'taskpass: Auto held: 3 findings went out in a row'
const auto = (w: World) => w.store[AUTO] as { on: boolean; findings?: boolean }
const count = (w: World) => (w.store[RUN] as { found?: number } | undefined)?.found
const answer = async ($: any, text = 'ok') => {
  await $.turn.complete({ ...turn, answer: goOn(text) })
  await drain()
}
// closes findings one a turn until k are closed
const work = async ($: any, w: World, from: number, k: number) => {
  for (let i = from; i <= k; i++) {
    w.file = plan(i)
    await answer($)
  }
}
const type = async ($: any, w: World, args: string) => {
  await $.command.run({ command: 'taskpass', args, origin: { kind: 'composer' } } as any)
  await settle()
  const due = (w.afters ?? []).filter(t => t.ms === 20)
  w.afters = (w.afters ?? []).filter(t => t.ms !== 20)
  for (const t of due) t.fire()
  await drain()
}
const begin = async ($: any, on: any, w: World) => {
  engine(on, w)
  await start($, w)
}

test('three findings go out in a row, the fourth waits: Auto stays on, says so once and names it on the row', async ($, on) => {
  const w = runWorld({ file: plan(0) })
  await begin($, on, w)
  await work($, w, 0, 3)
  expect(sent(w).map(t => t.slice(-7))).toEqual(['label 1', 'label 2', 'label 3'])
  // a job's report ends a turn that changed nothing: that is no reason to stop
  await answer($)
  await answer($)
  expect(sent(w).length).toBe(3)
  expect(auto(w).on).toBe(true)
  expect(w.toasts.filter(t => t.startsWith(TOAST)).length).toBe(1)
  const band = await mount($, 'vscode')
  expect(JSON.stringify(await band.find({ type: 'Button', key: 'oto' } as any)).toLowerCase()).toContain('hold: findings')
  await band.unmount()
})

test('a finding held, deleted or closed with others counts as the one that was sent', async ($, on) => {
  const w = runWorld({ file: plan(0) })
  await begin($, on, w)
  await answer($)
  w.file = plan(0).replace('label 1', 'label 1 (on hold: off goal)')
  await answer($)
  w.file = w.file.replace('- [ ] F2. label 2' + nl, '')
  await answer($)
  w.file = w.file.replace('[ ] F3', '[x] F3').replace('[ ] F4', '[x] F4').replace('[ ] F5', '[x] F5')
  await answer($)
  expect(sent(w).length).toBe(3)
})

test('the person\'s prompt lets three more go, a step sent between starts the count over', async ($, on) => {
  const w = runWorld({ file: plan(0) })
  w.store[AUTO] = { on: true, max: 25, day: '', used: 0, lastAt: 0 }
  await begin($, on, w)
  await work($, w, 0, 3)
  await typedPrompt($, 'go on with them')
  await work($, w, 3, 5)
  expect(sent(w).length).toBe(6)
  w.file = plan(6)
  await answer($)
  expect(sent(w).length).toBe(6)
  w.file = plan(6, 9, '- [ ] 2. b')
  await answer($)
  expect(sent(w)[6]).toBe('continue from .task/w.md: 2. b')
  w.file = plan(6, 9, '- [x] 2. b')
  await answer($)
  expect(sent(w)[7]).toContain('label 7')
})

test('/taskpass findings on lets a held chat go on at once and stays for the plan, off brings the limit back', async ($, on) => {
  const w = runWorld({ file: plan(0) })
  w.store[AUTO] = { on: true, max: 25, day: '', used: 0, lastAt: 0 }
  await begin($, on, w)
  await work($, w, 0, 3)
  await type($, w, 'findings on')
  expect(auto(w).findings).toBe(true)
  expect(w.toasts).toContain('taskpass: Auto works all findings of .task/w.md')
  expect(sent(w).length).toBe(4)
  await work($, w, 4, 6)
  expect(sent(w).length).toBe(7)
  await type($, w, 'findings off')
  expect(auto(w).findings).toBe(undefined)
  w.file = plan(7)
  await answer($)
  expect(sent(w).length).toBe(7)
})

test('findings on sends nothing where Auto is off', async ($, on) => {
  const w = runWorld({ file: plan(3) })
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  await begin($, on, w)
  await type($, w, 'findings on')
  expect([w.submitted, auto(w).on, auto(w).findings]).toEqual([[], false, true])
})

test('at the limit a reversible question is not accepted', async ($, on) => {
  const w = runWorld({ file: plan(0) })
  w.store[AUTO] = { on: true, max: 25, day: '', used: 0, lastAt: 0, accept: true }
  await begin($, on, w)
  await work($, w, 0, 3)
  const n = w.submitted.length
  // the turn did something, so only the limit can hold it
  w.file = plan(4)
  await answer($, '❗ [reversible] Rename it? Suggestion: yes, because shorter')
  expect(w.submitted.length).toBe(n)
})

test('a stored count that is no whole number of 0 to 3 is none, as with every stored value', () => {
  const kept = (found: unknown) => (saneRun({ sent: 0, same: 0, open: null, why: null, found }) as { found?: number }).found
  expect([3, 1, 0, -1, 4, 1.5, '3', null, Number.NaN, undefined].map(kept).map(v => v ?? 0)).toEqual([3, 1, 0, 0, 0, 0, 0, 0, 0, 0])
})

const past = (closed: number, step = HELD) => [plan(closed, 9, step), block(`F${closed + 1}. label ${closed + 1}`, '-')].join(nl)
const run = (found: number) => ({ sent: found, same: 0, open: null, why: null, found })

test('past the threshold: at the limit the chat is not cleared for a finding', async ($, on) => {
  const w = planWorld({ file: past(3) })
  w.store[RUN] = run(3)
  await begin($, on, w)
  await answer($)
  expect([clears(w), slot(w, 'handover')]).toEqual([0, null])
  expect(w.toasts.filter(t => t.startsWith(TOAST)).length).toBe(1)
  expect(JSON.stringify(w.store['autoLog:s1'])).toContain('"hold":"findings"')
})

test('past the threshold: a finding that goes out in the cleared chat counts there, once', async ($, on) => {
  const w = planWorld({ file: past(2) })
  w.store[RUN] = run(2)
  await begin($, on, w)
  await answer($)
  expect([clears(w), count(w)]).toEqual([1, 2])
  await cleared($, w)
  expect(w.submitted.length).toBe(1)
  expect(w.submitted[0]).toContain('label 3')
  expect(count(w)).toBe(3)
})

test('past the threshold: a step that goes out in the cleared chat starts the count over', async ($, on) => {
  const w = planWorld({ file: [plan(3, 9, '- [ ] 2. b'), block('2. b', '-')].join(nl) })
  w.store[RUN] = run(3)
  await begin($, on, w)
  await answer($)
  await cleared($, w)
  expect(w.submitted[0]).toContain('2. b')
  expect(count(w) ?? 0).toBe(0)
})

test('a turn behind a queued clear leaves only findings at the limit: the next chat has the plan in its box, not sent', async ($, on) => {
  const w = planWorld({ file: [plan(3, 9, '- [ ] 2. b'), block('2. b', '-')].join(nl) })
  w.store[RUN] = run(3)
  await begin($, on, w)
  await answer($)
  expect(clears(w)).toBe(1)
  await notify($, 'b1')
  await $.turn.start({ text: 'report', turnId: 'b' })
  w.file = past(3, '- [x] 2. b')
  await $.classic.Stop({ hook_event_name: 'Stop', stop_hook_active: false, session_id: 's1', transcript_path: 't', cwd: 'C:/repo', last_assistant_message: goOn('done') } as any)
  await drain()
  await cleared($, w)
  // the report is a prompt too
  expect(w.submitted.filter(t => !t.startsWith('<task-notification>'))).toEqual([])
  expect(w.fills[0]).toContain('continue from .task/w.md')
})

test('Claude is told to compare a finding with the goal, in the rules and in each ask that brings findings', () => {
  for (const text of [blockSection('❗', '❓').text, checkText('w.md'), endText('w.md'), heldText('w.md')]) {
    expect(text).toContain('`Goal:`')
    expect(text).toContain('`(on hold: off goal)`')
  }
  expect(blockSection('❗', '❓').text).toContain('at most 3 in a row')
  // the work that serves the goal had no box, so Auto never sent it
  for (const text of [endText('w.md'), heldText('w.md')]) expect(text).toContain('work agreed here that has no box')
})
