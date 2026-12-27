// What the plugin refuses: links out of .task, stored records out of bounds, text that would make a regex run for minutes.
import { expect, test } from 'claude-code/testing'
import { newestBlock, turnBlock, withoutBlock } from '../src/block.ts'
import { orderDrift } from '../src/plan-order.mjs'
import { aheadOf, scanPlan } from '../src/plan.ts'
import { chatUrl } from '../src/platform.ts'
import { saneAuto, saneBond, saneHandover } from '../src/store.ts'
import { SAFE_FILE } from '../src/text.ts'
import { planCode } from '../src/title.ts'
import { AUTO, block, clears, DAY, drain, engine, LINE, lineFor, logOf, nl, planWorld, prompt, renames, saves, start, stop, turn, unbound, world } from './world.ts'

// each took seconds to minutes at these sizes before; the limit is wide so a loaded machine passes
const quick = (f: () => unknown) => {
  const t0 = Date.now()
  f()
  expect(Date.now() - t0).toBeLessThan(1_000)
}
// for a call that is near that limit on a busy machine by its size alone: four times the input takes about four times as long,
// sixteen times when each line looks at all the others. The best of three tries at each size, so one pause does not count
const linear = (name: string, f: (n: number) => unknown, n: number) => {
  const best = (size: number) => Math.min(...[1, 2, 3].map(() => {
    const t0 = performance.now()
    f(size)
    return performance.now() - t0
  }))
  expect([name, best(4 * n) / Math.max(1, best(n)) < 10]).toEqual([name, true])
}

test('an unclosed handoff comment full of spaces is read in one pass', () => {
  const open = '<!-- handoff .task/a.md ' + ' '.repeat(6_000) + 'x'
  quick(() => withoutBlock(open))
  quick(() => turnBlock(open))
  quick(() => withoutBlock(open.repeat(20)))
  quick(() => withoutBlock('<!-- handoff .task/a.md a' + ' '.repeat(200_000) + 'x'))
})

test('the turn-end line reads as before: the last thing of the answer, trailing space allowed, a quoted one is text', () => {
  expect(turnBlock(`ok${nl}${LINE}${nl} `)?.file).toBe('w.md')
  expect(withoutBlock(`ok${nl}${LINE}${nl} `)).toBe(`ok${nl}`)
  expect(turnBlock(`${LINE}${nl}after`)).toBeNull()
  expect(withoutBlock(`${LINE}${nl}after`)).toBe(`${LINE}${nl}after`)
  expect(turnBlock(`${LINE}${nl}text${nl}<!-- handoff .task/b.md Where: x Next: y -->`)?.file).toBe('w.md')
  expect(turnBlock('<!-- handoff .task/a.md ' + 'x'.repeat(6_001) + ' -->')).toBeNull()
})

test('a plan file made to be slow is read fast', () => {
  const spaces = ' '.repeat(150_000)
  quick(() => planCode(`Code:a${spaces}b`))
  quick(() => planCode(`ID:a${spaces}b`))
  quick(() => scanPlan(`# findings${spaces}x`))
  quick(() => newestBlock(Array.from({ length: 20_000 }, (_, i) => `## HANDOFF ${new Date(i * 60_000 + 1.6e12).toISOString().slice(0, 16)}Z`).join(nl), 'a.md'))
})

// one test each: together they passed the kit's 5 s limit on a loaded machine
const boxes = (n: number) => Array.from({ length: n }, (_, i) => `- [ ] A${i} x`).join(nl)
const GROWTH: [string, (n: number) => unknown, number][] = [
  ['aheadOf', n => aheadOf(boxes(n), `B1${' '.repeat(150_000)}`), 10_000],
  ['aheadOf, a later step', n => aheadOf(boxes(n), `A${n - 1} x`), 5_000],
  ['orderDrift', n => orderDrift('Order: A1' + nl + boxes(n)), 10_000],
]
for (const [name, f, n] of GROWTH) test(`a plan file made to be slow: the time of ${name} grows with its length, not its square`, () => linear(name, f, n))

test('a plan name is 80 characters at most and ends in .md', () => {
  for (const ok of ['w.md', 'a-b_c.1.md', `${'a'.repeat(77)}.md`]) expect(SAFE_FILE.test(ok)).toBe(true)
  for (const bad of ['..', '.', 'w', 'w.md.exe', 'a b.md', 'a&b.md', 'a/b.md', `w.md${nl}`, `${'a'.repeat(78)}.md`]) expect(SAFE_FILE.test(bad)).toBe(false)
})
test('a plan name may have a middle dot, U+00B7, and no other sign outside ASCII', () => {
  for (const ok of ['s0.md', 's36·local·full·sweep.md', `${'·'.repeat(77)}.md`]) expect(SAFE_FILE.test(ok)).toBe(true)
  for (const bad of ['s36•local.md', 's36‧local.md', 's36·a b.md', 's36·é.md', `${'·'.repeat(78)}.md`, 's36\\302\\267local.md']) expect(SAFE_FILE.test(bad)).toBe(false)
  expect(turnBlock('ok' + nl + '<!-- handoff .task/s36·local.md Where: x Next: y -->')?.file).toBe('s36·local.md')
})

test('a stored hand-over, Auto record or bond out of its bounds counts as none', () => {
  const h = { cwd: 'C:/repo', at: 1, text: 'continue', goal: null, file: 'w.md' }
  expect(saneHandover(h)?.text).toBe('continue')
  for (const bad of [{ at: Infinity }, { at: -1 }, { text: '' }, { text: 'x'.repeat(40_001) }, { cwd: '' }, { cwd: 'x'.repeat(1_025) }, { cwd: `C:/a${nl}b` }]) expect(saneHandover({ ...h, ...bad })).toBeNull()
  const a = { on: true, max: 5, day: DAY, used: 1, lastAt: 1 }
  expect(saneAuto(a)?.used).toBe(1)
  for (const bad of [{ used: 101 }, { used: -1 }, { lastAt: Infinity }, { lastAt: -1 }, { day: 'x'.repeat(9_999) }]) expect(saneAuto({ ...a, ...bad })).toBeNull()
  expect(saneBond({ file: 'w.md', at: Infinity })).toBeNull()
})

test('only the chat URL reaches cmd, whatever a caller hands over', () => {
  const url = 'vscode://anthropic.claude-code/open'
  expect(chatUrl(null, null)).toBe(url)
  expect(chatUrl('continue from .task/w.md', null)).toBe(url + '?prompt=continue+from+.task/w.md')
  expect(chatUrl('continue from .task/s36·local.md', null)).toBe(url + '?prompt=continue+from+.task/s36·local.md')
  expect(chatUrl(null, 4)).toBe(url + '?windowId=4')
  for (const bad of ['', 'a&calc', 'a b%PATH%', 'a"b', 'a^b', `a${nl}b`, 'x'.repeat(201)]) expect(chatUrl(bad, null)).toBeNull()
  for (const bad of [0, 10_000, 1.5, -1, NaN]) expect(chatUrl(null, bad)).toBeNull()
})

// the plan is a plain file in a plain .task folder: a cloned repo may carry links that lead out of it
test('a linked plan file is not bound, titled or written', async ($, on) => {
  const w = unbound({ links: /w\.md$/ })
  engine(on, w)
  await start($, w)
  await prompt($, 'continue from .task/w.md')
  await drain()
  expect(w.writes).toEqual([])
  expect(renames(w)).toEqual([])
})

test('a linked .task folder is no .task folder: no block is saved', async ($, on) => {
  const w = world({ file: block('a', '-'), links: /\.task$/ })
  engine(on, w)
  await start($, w)
  await stop($, lineFor('w.md'))
  await drain()
  expect(saves(w)).toEqual([])
  expect(w.writes).toEqual([])
})

test("the task list of a turn end is cut to its bounds; an entry that is no task still counts as running", async ($, on) => {
  const w = planWorld()
  engine(on, w)
  await start($, w)
  await stop($, 'ok', [null, { id: 5, type: 'x'.repeat(9_999) }])
  await $.turn.complete(turn)
  await drain()
  expect(logOf(w)).toEqual([['none', 'running']])
})
