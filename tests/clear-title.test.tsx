// The title a chat still carries after a /clear: taskpass's own follows the plan, a person's stays.
import { expect, test } from 'claude-code/testing'
import { codeAt } from '../src/title.ts'
import type { World } from './world.ts'
import { block, clears, COUNT, drain, engine, FIRST, NAMED, OK, planWorld, renames, SEED, settle, start, turn, typedPrompt, unbound } from './world.ts'

const OTHER = 'continue from .task/other.md'
const OTHER_COUNT = 'chatCount:c:/repo/.task#other.md'
const twoPlans = () => unbound({ files: { 'w.md': block('a', '-'), 'other.md': block('b', '-') } })
// /clear on 2.1.358: a new session in the same worker, taskpass's atoms gone, the title still on the chat. The hooks stand before the
// first call, as the test kit asks; the clear is the call given back
const clearing = ($: any, on: any, w: World) => {
  const gone = new Set<string>()
  on('state.get', async (_: any, e: any, next: any) => {
    const r = await next(e)
    return gone.has(e.key) && r.value ? { value: { ...r.value, value: null } } : r
  })
  on('state.set', (_: any, e: any, next: any) => {
    gone.delete(e.key)
    return next(e)
  })
  return async (title: string, inStart = true) => {
    w.session = 's2'
    w.startedAt = w.now + 1_000
    for (const key of ['titled', 'titleDue', 'ownTitle']) gone.add(key)
    await $.classic.SessionStart({ source: 'clear', session_id: w.session, cwd: 'C:/repo', ...(inStart ? { session_title: title } : {}) } as any)
    await drain()
  }
}

for (const inStart of [true, false])
  test(`the title taskpass gave follows the plan the new chat names (title ${inStart ? 'at the start' : 'on the prompt alone'})`, async ($, on) => {
    const w = twoPlans()
    engine(on, w)
    const clear = clearing($, on, w)
    await start($, w)
    expect((await typedPrompt($, NAMED)).sessionTitle).toBe(`${FIRST}-w-1`)
    await clear(`${FIRST}-w-1`, inStart)
    expect((await typedPrompt($, OTHER, 'composer', `${FIRST}-w-1`)).sessionTitle).toBe(`${codeAt(2)}-other-1`)
    // once: the next prompt makes no other title
    expect((await typedPrompt($, 'go', 'composer', `${codeAt(2)}-other-1`)).sessionTitle).toBeUndefined()
    expect(w.store[OTHER_COUNT]).toBe(1)
  })

test('a chat that goes on with the same plan keeps its title and counts no new chat', async ($, on) => {
  const w = twoPlans()
  engine(on, w)
  const clear = clearing($, on, w)
  await start($, w)
  await typedPrompt($, NAMED)
  await clear(`${FIRST}-w-1`)
  expect((await typedPrompt($, NAMED, 'composer', `${FIRST}-w-1`)).sessionTitle).toBeUndefined()
  await $.turn.complete(turn)
  await settle()
  expect(renames(w)).toEqual([])
  expect(w.store[COUNT]).toBe(1)
})

test('an Auto hand-over keeps the title of its plan', async ($, on) => {
  const w = planWorld()
  engine(on, w)
  const clear = clearing($, on, w)
  await start($, w)
  const title = (await typedPrompt($, NAMED)).sessionTitle as string
  expect(title).toMatch(/-w-1$/)
  await $.turn.complete(turn)
  await drain()
  expect(clears(w)).toBe(1)
  await clear(title)
  expect(w.submitted.at(-1)).toBe(OK(SEED))
  await $.turn.complete(turn)
  await drain()
  expect(renames(w)).toEqual([])
  expect(w.store[COUNT]).toBe(1)
})

// w-7: a name of that form no chat of the plan was given
for (const title of ['my work', `${FIRST}-w-1 again`, `${FIRST}-w-7`])
  test(`a title taskpass did not give stays: ${title}`, async ($, on) => {
    const w = twoPlans()
    engine(on, w)
    const clear = clearing($, on, w)
    await start($, w)
    await typedPrompt($, NAMED)
    await clear(title)
    expect((await typedPrompt($, OTHER, 'composer', title)).sessionTitle).toBeUndefined()
    await $.turn.complete(turn)
    await settle()
    expect(renames(w)).toEqual([])
    expect(w.store[OTHER_COUNT]).toBeUndefined()
  })
