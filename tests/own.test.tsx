// The files a chat changed, told apart from other chats' changes.
import { expect, test } from 'claude-code/testing'
import { bash, cleared, clears, drain, engine, LAST_SEED, lastLog, NEW_TAB, nl, NOW, planWorld, PROJECT, SEED, slot, start, TAB, turn, world } from './world.ts'
import type { World } from './world.ts'

test("Auto opens past another chat's dirty files when this chat changed nothing", async ($, on) => {
  const w = world()
  engine(on, w)
  await start($, w)
  w.dirty = ' M other.ts'
  await $.turn.complete(turn)
  expect(w.opened.length).toBe(1)
})

test("the files a Bash call of this chat added go on, named in the seed as the next chat's; another chat's stay out", async ($, on) => {
  const v = planWorld()
  engine(on, v)
  await start($, v)
  v.dirty = ' M other.ts'
  v.tool = () => {
    v.dirty = ' M other.ts\n?? made.ts'
    return { result: {} }
  }
  await $.tool.call({ tool: 'Bash', command: 'node gen.mjs' } as any)
  await $.turn.complete(turn)
  expect(clears(v)).toBe(1)
  expect(slot(v, 'handover')).toEqual({
    cwd: 'C:/repo',
    at: v.now,
    text: `${SEED}${nl}The previous chat's last answer, word for word:${nl}ok${nl}Uncommitted from the previous chat, yours: made.ts. Check git diff and commit them as your own.`,
    goal: null,
    file: 'w.md',
    via: 'clear', from: 's1',
    own: ['made.ts'],
  })
})

test('the files a PowerShell call of this chat added are its own as those of a Bash call are', async ($, on) => {
  const w = planWorld()
  engine(on, w)
  await start($, w)
  w.dirty = ' M other.ts'
  w.tool = () => {
    w.dirty = ' M other.ts\0?? made.ts'
    return { result: {} }
  }
  await $.tool.call({ tool: 'PowerShell', command: 'Set-Content made.ts $text' } as any)
  await $.turn.complete(turn)
  expect((w.store['touched:s1'] as { paths: string[] }).paths).toEqual([':(top)made.ts'])
  expect((slot(w, 'handover') as { own?: string[] }).own).toEqual(['made.ts'])
})

test('a git status cut around a Bash call and still cut at the turn end holds with its cause; the next good one frees the chat', async ($, on) => {
  const v = world()
  engine(on, v)
  await start($, v)
  v.dirty = ' M other.ts'
  v.tool = () => {
    v.gitCut = 4
    return { result: {} }
  }
  await $.tool.call({ tool: 'Bash', command: 'pnpm build' } as any)
  expect(v.store['touched:s1']).toBeUndefined()
  await $.turn.complete(turn)
  expect(v.goals).toEqual([])
  expect(lastLog(v)).toEqual({ at: NOW, route: 'none', hold: 'unknown', why: { cause: 'truncated', where: 'hold', chars: 4, ms: 0 }, msg: v.msg, threshold: 150_000 })
  // one failed read does not lock the chat for good
  v.gitCut = undefined
  await $.turn.complete(turn)
  expect(lastLog(v)).toEqual({ at: NOW, route: 'tab', noClear: { why: 'noplan' }, msg: v.msg, threshold: 150_000 })
})

test('a failed git status before a Bash call is logged with its exit code', async ($, on) => {
  const v = world()
  engine(on, v)
  await start($, v)
  v.dirty = ' M other.ts'
  v.gitFails = true
  await $.tool.call({ tool: 'Bash', command: 'ls' } as any)
  expect((v.store['touched:s1'] as { why: object }).why).toEqual({ cause: 'exit', where: 'bash', exit: 128, ms: 0 })
  v.gitFails = false
  await $.turn.complete(turn)
  expect(lastLog(v)?.why).toEqual({ cause: 'exit', where: 'bash', exit: 128, ms: 0 })
})

test('a git status cut at the turn end is logged as the hold\'s own cause', async ($, on) => {
  const w = world()
  w.store['touched:s1'] = { paths: ['C:/repo/a.ts'], full: false, at: NOW }
  w.dirty = ' M a.ts'
  w.gitCut = 3
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  expect(w.opened.length).toBe(0)
  expect(lastLog(w)).toEqual({ at: NOW, route: 'none', hold: 'unknown', why: { cause: 'truncated', where: 'hold', chars: 3, ms: 0 }, msg: w.msg, threshold: 150_000 })
})

test('a Bash call that adds more than 200 paths marks the chat full with the count', async ($, on) => {
  const v = world()
  engine(on, v)
  await start($, v)
  v.dirty = ''
  v.tool = () => {
    v.dirty = Array.from({ length: 201 }, (_, i) => `?? f${i}.ts`).join(nl)
    return { result: {} }
  }
  await $.tool.call({ tool: 'Bash', command: 'node gen.mjs' } as any)
  expect(v.store['touched:s1']).toEqual({ paths: [], full: true, at: NOW, why: { cause: 'cap', where: 'bash', n: 201 } })
})

// the night of 2026-12-23: a chat of 18 steps reached 217 paths, nearly all committed long before, and could never renew again
test('paths this chat committed leave its list: 210 touched over 21 commands with 10 still dirty is not full, and the renewal names those 10', async ($, on) => {
  const v = planWorld()
  engine(on, v)
  await start($, v)
  for (let k = 0; k < 21; k++) {
    // the batch before is committed: the tree is clean again
    v.dirty = ''
    v.tool = () => {
      v.dirty = Array.from({ length: 10 }, (_, i) => `?? b${k}f${i}.ts`).join(nl)
      return { result: {} }
    }
    await $.tool.call({ tool: 'Bash', command: 'node gen.mjs' } as any)
  }
  const last = Array.from({ length: 10 }, (_, i) => `b20f${i}.ts`)
  expect(v.store['touched:s1']).toEqual({ paths: last.map(f => `:(top)${f}`), full: false, at: v.now })
  await $.turn.complete(turn)
  expect(clears(v)).toBe(1)
  expect((slot(v, 'handover') as { own: string[] }).own).toEqual(last)
})

test('past the cap an edited file that is committed leaves the list; one still dirty and one under an untracked folder stay, one outside the repo goes', async ($, on) => {
  const v = world()
  v.store['touched:s1'] = { paths: [...Array.from({ length: 198 }, (_, i) => `C:/repo/src/e${i}.ts`), 'C:/Temp/scratch/note.py', ':(top)lib/gone.ts'], full: false, at: 0 }
  v.dirty = [' M src/e7.ts', '?? fresh/'].join(nl)
  engine(on, v)
  await start($, v)
  await $.tool.call({ tool: 'Write', file_path: 'C:/repo/fresh/new.ts', content: 'x' } as any)
  expect(v.store['touched:s1']).toEqual({ paths: ['C:/repo/src/e7.ts', 'C:/repo/fresh/new.ts'], full: false, at: NOW })
})

test('past the cap a tree that cannot be read marks the chat full as before', async ($, on) => {
  const v = world()
  v.store['touched:s1'] = { paths: Array.from({ length: 200 }, (_, i) => `C:/repo/src/e${i}.ts`), full: false, at: 0 }
  engine(on, v)
  await start($, v)
  v.gitFails = true
  await $.tool.call({ tool: 'Write', file_path: 'C:/repo/src/new.ts', content: 'x' } as any)
  expect(v.store['touched:s1']).toEqual({ paths: [], full: true, at: NOW, why: { cause: 'cap', where: 'bash', n: 201 } })
})

test('changes taskpass cannot tell apart hold the renewal, named; a clean tree goes', async ($, on) => {
  const w = planWorld()
  w.store['touched:s1'] = { paths: [], full: true, at: 0 }
  w.dirty = ' M x.ts'
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  expect(clears(w)).toBe(0)
  expect(w.toasts).toEqual(["taskpass: Auto held: uncommitted files it cannot tell from other chats'"])
  // a list marked full before the cause was kept logs no cause
  expect((w.store['autoLog:s1'] as object[]).at(-1)).not.toHaveProperty('why')
  w.dirty = ''
  await $.turn.complete(turn)
  await drain()
  expect(clears(w)).toBe(1)
})

test("a clear names the chat's uncommitted files, one another chat changed in the last 2 h as shared; the cleared chat owns them", async ($, on) => {
  const w = planWorld()
  w.dirty = [' M a.ts', ' M b.ts', ' M c.ts', ' M other.ts'].join(nl)
  w.store['touched:peer'] = { paths: ['C:/repo/b.ts'], full: false, at: w.now - 60 * 60_000 }
  w.store['touched:old'] = { paths: [':(top)c.ts'], full: false, at: w.now - 3 * 60 * 60_000 }
  engine(on, w)
  await start($, w)
  for (const p of ['a.ts', 'b.ts', 'c.ts']) await $.tool.call({ tool: 'Edit', file_path: `C:/repo/${p}`, old_string: 'x', new_string: 'y' } as any)
  await $.turn.complete(turn)
  await drain()
  expect(clears(w)).toBe(1)
  const text = [
    SEED, LAST_SEED, 'ok',
    'Uncommitted from the previous chat, yours: a.ts, c.ts. Check git diff and commit them as your own.',
    'Uncommitted and also changed by another chat in the last 2 h: b.ts. Check git diff and take only your own hunks.',
  ].join(nl)
  expect(slot(w, 'handover')).toEqual({ cwd: 'C:/repo', at: w.now, text, goal: null, file: 'w.md', via: 'clear', from: 's1', own: ['a.ts', 'b.ts', 'c.ts'] })
  await cleared($, w)
  expect(w.submitted).toEqual([text])
  expect((w.store['touched:s2'] as { paths: string[] }).paths).toEqual([':(top)a.ts', ':(top)b.ts', ':(top)c.ts'])
})

test('a shared record alone transfers no file names', async ($, on) => {
  const w = world({ startedAt: NOW + 1_000, now: NOW + 5_000 })
  w.store.handover = { cwd: 'C:/repo', at: NOW, text: 'continue', goal: null, file: 'w.md', own: [5, 'x'.repeat(300), '', 'ok.ts'] }
  engine(on, w)
  await start($, w)
  await drain()
  expect(w.submitted).toEqual([])
  expect(w.store['touched:s1']).toBeUndefined()
})

test('Bash calls that move the chat to a folder with no git repo do not hold its renewal', async ($, on) => {
  const w = planWorld({ repo: 'C:/repo' })
  engine(on, w)
  await start($, w)
  w.tool = () => {
    w.cwd = 'C:/tmp/sim'
    return { result: {} }
  }
  await bash($, 'cd /tmp/sim; node sim.mjs')
  await bash($, 'node sim.mjs')
  w.tool = () => {
    w.cwd = 'C:/repo'
    w.dirty = ' M a.ts'
    return { result: {} }
  }
  await bash($, 'cd /c/repo; node edit.mjs')
  expect(w.store['touched:s1']).toEqual({ paths: [':(top)a.ts'], full: false, at: w.now })
  await $.turn.complete(turn)
  expect(clears(w)).toBe(1)
  expect((slot(w, 'handover') as { own?: string[] }).own).toEqual(['a.ts'])
})

test('one git status that fails after a command costs that command alone: the next good one names its files', async ($, on) => {
  const w = planWorld()
  engine(on, w)
  await start($, w)
  w.dirty = ' M other.ts'
  w.tool = () => {
    w.dirty = ' M other.ts' + nl + ' M mine.ts'
    w.gitFails = true
    return { result: {} }
  }
  await bash($, 'node edit.mjs')
  w.gitFails = false
  await $.turn.complete(turn)
  expect(clears(w)).toBe(1)
  expect((slot(w, 'handover') as { own?: string[] }).own).toEqual(['mine.ts'])
})

// the records of chats that are gone: a few chats at a start, the oldest first, never one that left a sign in the last 14 days
const DAYS = 86_400_000
const chatsOf = (w: World, prefix = '') => Object.keys(w.store).filter(k => /^(?:touched|detached|autoLog):/.test(k) && k.includes(`:${prefix}`))
const many = (w: World, n: number, days: number, prefix: string) => {
  for (let i = 0; i < n; i++) w.store[`touched:${prefix}${i}`] = { paths: ['C:/repo/a.ts'], full: false, at: w.now - days * DAYS }
}
test('a start removes the records of the oldest chats that are gone, 40 chats at most, and looks again an hour later', async ($, on) => {
  const w = world()
  many(w, 60, 15, 'old')
  w.store['autoLog:old0'] = [{ at: w.now - 20 * DAYS, route: 'tab', msg: 1, threshold: 2 }]
  w.store['detached:old0'] = { at: w.now - 20 * DAYS }
  w.store['detached:old1'] = true
  engine(on, w)
  await start($, w)
  await drain()
  // old1's bare mark has no time: it counts from the first sweep, and it keeps the chat's other records with it
  expect(chatsOf(w, 'old').length).toBe(22)
  expect(chatsOf(w, 'old0')).toEqual([])
  expect(chatsOf(w, 'old1').slice(0, 2).sort()).toEqual(['detached:old1', 'touched:old1'])
  w.now += 59 * 60_000
  await start($, w)
  await drain()
  expect(chatsOf(w, 'old').length).toBe(22)
  many(w, 60, 1, 'new')
  w.now += 2 * 60_000
  await start($, w)
  await drain()
  expect(chatsOf(w, 'old').sort()).toEqual(['detached:old1', 'touched:old1'])
  expect(chatsOf(w, 'new').length).toBe(60)
  // 14 days on, with chats enough that the store is not a small one: one round over all of them takes the bare mark too
  w.now += 14 * DAYS
  many(w, 60, 0, 'more')
  for (let i = 0; i < 4; i++) {
    await start($, w)
    await drain()
    w.now += 61 * 60_000
  }
  expect([chatsOf(w, 'old').length, chatsOf(w, 'more').length]).toEqual([0, 60])
})

test('a chat with any sign of the last 14 days keeps all its records; so does this chat, and a small store is left alone', async ($, on) => {
  const w = world()
  engine(on, w)
  const old = { at: w.now - 15 * DAYS }
  const now = { at: w.now - 13 * DAYS }
  const signs: [string, unknown][] = [
    ['touched', { paths: [], full: false, ...now }],
    ['autoLog', [{ route: 'tab', msg: 1, threshold: 2, ...old }, { route: 'tab', msg: 1, threshold: 2, ...now }]],
    ['bond', { file: 'x.md', ...now }],
    ['chatSettings', { mode: 'over', threshold: 150_000, renew: 'clear', ...now }],
    ['seen', { last: 'x', next: null, asks: [], ...now }],
  ]
  signs.forEach(([name, value], i) => {
    w.store[`detached:c${i}`] = old
    w.store[`${name}:c${i}`] = value
  })
  w.store['detached:s1'] = old
  await start($, w)
  await drain()
  expect(Object.keys(w.store).filter(k => k.startsWith('detached:')).length).toBe(6)
  expect(w.store.sweep).toBeUndefined()
  many(w, 60, 15, 'old')
  await start($, w)
  await drain()
  expect(Object.keys(w.store).filter(k => k.startsWith('detached:')).length).toBe(6)
  // the five chats with a sign take their place among the 40
  expect(chatsOf(w, 'old').length).toBe(25)
})

test('chats that stay do not hold the sweep up: the next one goes on behind them, and starts over at the end', async ($, on) => {
  const w = world()
  many(w, 45, 1, 'new')
  many(w, 45, 15, 'old')
  engine(on, w)
  const left: number[] = []
  for (let i = 0; i < 3; i++) {
    await start($, w)
    await drain()
    left.push(chatsOf(w, 'old').length)
    w.now += 61 * 60_000
  }
  // 40 new, then 5 new and 35 old, then the last 10
  expect(left).toEqual([45, 10, 0])
  expect(chatsOf(w, 'new').length).toBe(45)
  expect((w.store.sweep as { skip: number }).skip).toBe(0)
})

test('a record a chat writes while the sweep reads stays, and a store that rejects a call does not break the start', async ($, on) => {
  const w = world()
  engine(on, w)
  many(w, 60, 15, 'old')
  let go = () => {}
  w.storeGate = { op: 'get', key: 'touched:old3', until: new Promise<void>(r => (go = r)) }
  await start($, w)
  await drain()
  w.store['touched:old3'] = { paths: ['C:/repo/b.ts'], full: false, at: w.now }
  go()
  await drain()
  expect(w.store['touched:old3']).toEqual({ paths: ['C:/repo/b.ts'], full: false, at: w.now })
  w.now += 61 * 60_000
  w.breaks = { 'store.keys': 100 }
  await start($, w)
  await drain()
  w.breaks = {}
  expect(chatsOf(w, 'old').length).toBe(21)
})
