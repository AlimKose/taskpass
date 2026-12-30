// A question about other, held boxes and a terminal draft at the threshold.
import { expect, test } from 'claude-code/testing'
import { block, clears, drain, engine, goOn, lastLog, nl, planWorld, PROJECT, slot, start, turn, typedPrompt } from './world.ts'
import type { World } from './world.ts'

const later = 'P9d and P11a need the contact address'
const next = 'P12. check local data'
const file = (question: string, step = next) =>
  ['# plan', '- [ ] P9d. collect (on hold: contact)', '- [ ] P11a. download (on hold: contact)', '- [ ] ' + step, block(next, question)].join(nl)
const reply = (question: string) => 'Done.' + nl + '<!-- handoff .task/w.md Where: done Next: ' + next + ' Pitfall: - Open question: ' + question + ' Auto: go -->'

for (const surface of ['terminal', 'vscode'] as const)
  test(surface + ' renews the independent step while two named decisions stay on hold', async ($, on) => {
    const w = planWorld({ file: file(later), surfaces: [surface] })
    if (surface === 'vscode') w.store[PROJECT] = { at: 1, mode: 'over', threshold: 50_000, renew: 'tab' }
    engine(on, w)
    await start($, w)
    await $.turn.complete({ ...turn, answer: reply(later) })
    await drain()
    expect([clears(w), w.opened.length]).toEqual(surface === 'terminal' ? [1, 0] : [0, 1])
    if (surface === 'vscode') {
      expect(slot(w, 'handover')).toBeNull()
      expect(w.toasts.join(' ')).toContain('continue from .task/w.md')
      return
    }
    expect((slot(w, 'handover') as any)?.text).toContain('continue from .task/w.md: P12. check local data')
    expect((slot(w, 'handover') as any)?.text).toContain('No approval was given.')
  })

test('a question about a step marked [ask] does not stop the next independent box either', async ($, on) => {
  const w = planWorld({ file: file(later).replace('(on hold: contact)', '[ask]'), surfaces: ['terminal'] })
  engine(on, w)
  await start($, w)
  await $.turn.complete({ ...turn, answer: reply(later) })
  await drain()
  expect(clears(w)).toBe(1)
  expect((slot(w, 'handover') as any)?.text).toContain('continue from .task/w.md: P12. check local data')
})

test('numbered held steps do not stop the next independent box', async ($, on) => {
  const q = '14. access and 11. sign-off pending'
  const w = planWorld({ file: file(q).replace('P9d.', '11.').replace('P11a.', '14.').replaceAll('P12.', '6.') })
  engine(on, w)
  await start($, w)
  await $.turn.complete({ ...turn, answer: reply(q).replace('P12.', '6.') })
  await drain()
  expect(clears(w)).toBe(1)
})
test('a local test directory in the answer does not replace the command in the box', async ($, on) => {
  const said = 'P12. pnpm -C C:/work/wt-prod-tests test'
  const w = planWorld({ file: file(later).replace('Next: ' + next, 'Next: ' + said) })
  engine(on, w)
  await start($, w)
  await $.turn.complete({ ...turn, answer: reply(later).replace(next, said) })
  await drain()
  expect((slot(w, 'handover') as any)?.text).toContain(next)
  expect((slot(w, 'handover') as any)?.text).not.toContain('wt-prod-tests')
})

for (const [name, question, step, answer] of [
  ['unscoped', 'permission required', next, reply('permission required')],
  ['current', 'P9d and P12 need permission', next, reply('P9d and P12 need permission')],
  ['current in prose', 'P9d and step 12 need permission', next, reply('P9d and step 12 need permission')],
  ['unknown', 'P9d and P13 require approval', next, reply('P9d and P13 require approval')],
  ['different box', later, 'P13. check local data', reply(later)],
  ['prod', later, 'P12. deploy to prod', reply(later)],
  ['visible question', later, next, '❗ [person] Approve?' + nl + reply(later)],
  ['wait', later, next, reply(later).replace('Auto: go', 'Auto: wait')],
  ['unrelated answer', later, next, goOn('done')],
] as const)
  test('renewal still waits: ' + name, async ($, on) => {
    const w = planWorld({ file: file(question, step), surfaces: ['terminal'] })
    engine(on, w)
    await start($, w)
    await $.turn.complete({ ...turn, answer })
    await drain()
    expect([clears(w), w.opened.length, slot(w, 'handover')]).toEqual([0, 0, null])
  })

test('an existing plain Stop block without a Next can renew the first free finding', async ($, on) => {
  const plain = block('-', '-').replace('Where: a', 'Where: plain block by the Stop hook, no model turn: HEAD abc1234 fix')
  const w = planWorld({ file: ['# plan', '- [ ] 1. blocked (on hold: review)', '## Findings', '- [ ] F17. fix the label', plain].join(nl) })
  engine(on, w)
  await start($, w)
  await $.turn.complete({ ...turn, answer: goOn('Done.') })
  await drain()
  expect((slot(w, 'handover') as any)?.text).toContain('F17. fix the label')
})

const tick = async (w: World) => {
  const t = w.afters?.pop()
  if (!t) return false
  w.now += t.ms
  t.fire()
  await drain()
  return true
}
for (const action of ['empty', 'type', 'keep', 'new session', 'changed plan'])
  test('a terminal draft holds, then ' + action, async ($, on) => {
    const w = planWorld({ surfaces: ['terminal'], box: 'my draft' })
    engine(on, w)
    await start($, w)
    w.afters = []
    await $.turn.complete(turn)
    await drain()
    expect(lastLog(w)).toMatchObject({ noClear: { why: 'draft' } })
    expect(await tick(w)).toBe(true)
    expect([w.box, clears(w)]).toEqual(['my draft', 0])
    if (action === 'type') await typedPrompt($, 'wait')
    if (action === 'new session') w.session = 's2'
    if (action === 'changed plan') w.file = w.file.replace('2. b', '2. different')
    if (action !== 'keep') w.box = ''
    for (let i = 0; i < 5; i++) if (!(await tick(w))) break
    expect(clears(w)).toBe(action === 'empty' ? 1 : 0)
    if (action === 'keep') expect([w.box, w.afters?.length]).toEqual(['my draft', 1])
  })

test('a terminal draft emptied after an hour still lets the clear go, and is spoken of once', async ($, on) => {
  const w = planWorld({ surfaces: ['terminal'], box: 'my draft' })
  engine(on, w)
  await start($, w)
  w.afters = []
  await $.turn.complete(turn)
  await drain()
  const from = w.now
  while (w.now - from < 60 * 60_000 && (await tick(w))) {}
  expect([w.box, clears(w), w.toasts.filter(t => /kept the draft/.test(t)).length]).toEqual(['my draft', 0, 1])
  w.box = ''
  await tick(w)
  expect(clears(w)).toBe(1)
})
