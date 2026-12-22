// The check at a handoff: past the threshold the chat brings its plan up to date in the same answer; a chat that did not, tells the next.
import { expect, test } from 'claude-code/testing'
import { ASK, asChat, drain, engine, LAST_SEED, nl, OK, planWorld, press, prompt, SEED, slot, start, stop, turn, unbound, write } from './world.ts'
import type { World } from './world.ts'

const GAP = 'Files or HEAD changed in the previous chat and .task/w.md did not.'
const FRESHEN = 'If the plan file is behind this chat, bring it up to date first, in this same answer:'
const seedOf = (w: World) => (slot(w, 'handover') as { text: string } | null)?.text ?? ''
const begin = async ($: any, w: World) => {
  await start($, w)
  await prompt($, 'go on')
  w.now += 1_000
}
const end = async ($: any, answer = 'ok') => {
  await $.turn.complete({ ...turn, answer })
  await drain()
}
// a turn that wrote a file of the project
const worked = ($: any) => write($, 'C:/repo/src/a.ts')
// the plan under a threshold not passed, for the turns before a press
const calm = (over: Partial<World> = {}) => planWorld({ msg: 10_000, store: { ...planWorld().store, 'autoChat:c:/repo#w.md': { on: false, max: 5, day: '', used: 0, lastAt: 0 } }, ...over })

test('past the threshold the note on a prompt and the one in a turn ask for the plan too; a chat with no plan file is not asked', async ($, on) => {
  const w = planWorld()
  engine(on, w)
  await start($, w)
  const over = (((await prompt($, 'go on')) as any).additionalContext ?? []).join(nl)
  expect(over).toContain(FRESHEN)
  expect(over.indexOf(FRESHEN)).toBeLessThan(over.indexOf('End this answer with the handoff line'))
  const mid = (((await worked($)) as any).context ?? []).join(nl)
  expect(mid).toContain(FRESHEN)
  expect(mid.indexOf(FRESHEN)).toBeLessThan(mid.indexOf('Write its block'))
  Object.assign(w, unbound({ msg: 60_000 }))
  asChat(w, 's9', 9)
  expect((((await prompt($, 'hello')) as any).additionalContext ?? []).join(nl)).not.toContain(FRESHEN)
})

test('under the threshold no prompt asks for the plan', async ($, on) => {
  const w = calm()
  engine(on, w)
  await start($, w)
  expect((((await prompt($, 'go on')) as any).additionalContext ?? []).join(nl)).not.toContain(FRESHEN)
})

const TURNS: [string, ($: any, w: World) => Promise<unknown> | void, boolean][] = [
  ['a file written, the plan as it was', $ => worked($), true],
  ['a commit, the plan as it was', (_, w) => void (w.headAt += 1_000), true],
  ['a file written and only the handoff block new', async ($, w) => {
    await worked($)
    w.file = w.file.replace('Where: a', 'Where: something else')
  }, true],
  ['a file written and a step ticked', async ($, w) => {
    await worked($)
    w.file = w.file.replace('- [ ] 3. c', '- [x] 3. c')
  }, false],
  ['a file written and a decision added', async ($, w) => {
    await worked($)
    w.file = `${w.file}## Decisions${nl}- tabs${nl}`
  }, false],
  ['only talk', () => {}, false],
]
for (const [name, act, told] of TURNS) test(`the seed of a renewal ${told ? 'names' : 'does not name'} a plan left behind: ${name}`, async ($, on) => {
  const w = planWorld()
  engine(on, w)
  await begin($, w)
  await act($, w)
  await end($)
  const seed = seedOf(w)
  expect(seed.startsWith(OK(SEED))).toBe(true)
  expect(seed.includes(GAP)).toBe(told)
  if (told) expect(seed).toContain('`git log`')
})

test('[New chat] tells it too, still after a turn of talk, and no more once the plan was changed', async ($, on) => {
  const w = calm()
  engine(on, w)
  await begin($, w)
  await worked($)
  await end($)
  await prompt($, 'and what is this?')
  await end($)
  await press($, 'newchat')
  const seed = seedOf(w)
  expect(seed.indexOf(GAP)).toBeGreaterThan(seed.indexOf(LAST_SEED))
  expect(seed.endsWith('Continue with your recommendations.')).toBe(true)
  // the person ticks the box in the editor, then presses again
  for (const k of Object.keys(w.store).filter(k => k.startsWith('handover'))) delete w.store[k]
  w.file = w.file.replace('- [ ] 3. c', '- [x] 3. c')
  await press($, 'newchat')
  expect(seedOf(w)).toContain(LAST_SEED)
  expect(seedOf(w)).not.toContain(GAP)
})

test('[Clear & answer] tells it above the line for the answer', async ($, on) => {
  const w = planWorld()
  engine(on, w)
  await begin($, w)
  await worked($)
  await stop($, ASK('A'))
  await end($, ASK('A'))
  await press($, 'answer')
  const seed = seedOf(w)
  expect(seed).toContain(GAP)
  expect(seed.endsWith('My answer: ')).toBe(true)
})

test('a subagent turn, another chat and another plan leave no word', async ($, on) => {
  const w = planWorld()
  engine(on, w)
  await begin($, w)
  await worked($)
  await $.turn.complete({ ...turn, agentId: 'a1' })
  asChat(w, 's2', 2)
  w.store['bond:s2'] = { file: 'w.md', at: 0 }
  await prompt($, 'go on')
  await end($)
  expect(seedOf(w)).toContain(SEED)
  expect(seedOf(w)).not.toContain(GAP)
})
