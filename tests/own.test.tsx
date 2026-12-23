// The files a chat changed, told apart from other chats' changes.
import { expect, test } from 'claude-code/testing'
import { bash, cleared, clears, drain, engine, LAST_SEED, lastLog, NEW_TAB, nl, NOW, planWorld, PROJECT, SEED, slot, start, TAB, turn, world } from './world.ts'

test("Auto opens past another chat's dirty files when this chat changed nothing", async ($, on) => {
  const w = world()
  engine(on, w)
  await start($, w)
  w.dirty = ' M other.ts'
  await $.turn.complete(turn)
  expect(w.opened.length).toBe(1)
})

test("the files a Bash call of this chat added go on, named in the seed as the next chat's; another chat's stay out", async ($, on) => {
  const v = world()
  engine(on, v)
  await start($, v)
  v.dirty = ' M other.ts'
  v.tool = () => {
    v.dirty = ' M other.ts\n?? made.ts'
    return { result: {} }
  }
  await $.tool.call({ tool: 'Bash', command: 'node gen.mjs' } as any)
  await $.turn.complete(turn)
  expect(v.opened.length).toBe(1)
  expect(slot(v, 'handover')).toEqual({
    cwd: 'C:/repo',
    at: NOW,
    text: `continue from .task/w.md${nl}Uncommitted from the previous chat, yours: made.ts. Check git diff and commit them as your own.`,
    goal: null,
    file: 'w.md',
    from: 's1',
    own: ['made.ts'],
  })
})

test('the files a PowerShell call of this chat added are its own as those of a Bash call are', async ($, on) => {
  const w = world()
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

test('a stored hand-over passes on only sane file names', async ($, on) => {
  const w = world({ startedAt: NOW + 1_000, now: NOW + 5_000 })
  w.store.handover = { cwd: 'C:/repo', at: NOW, text: 'continue', goal: null, file: 'w.md', own: [5, 'x'.repeat(300), '', 'ok.ts'] }
  engine(on, w)
  await start($, w)
  await drain()
  expect(w.submitted).toEqual(['continue'])
  expect((w.store['touched:s1'] as { paths: string[] }).paths).toEqual([':(top)ok.ts'])
})

test('Bash calls that move the chat to a folder with no git repo do not hold its renewal', async ($, on) => {
  const w = world({ repo: 'C:/repo' })
  w.store[PROJECT] = TAB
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
  expect(w.store['touched:s1']).toEqual({ paths: [':(top)a.ts'], full: false, at: NOW })
  await $.turn.complete(turn)
  expect(w.opened).toEqual([NEW_TAB])
  expect((slot(w, 'handover') as { own?: string[] }).own).toEqual(['a.ts'])
})

test('one git status that fails after a command costs that command alone: the next good one names its files', async ($, on) => {
  const w = world()
  w.store[PROJECT] = TAB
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
  expect(w.opened).toEqual([NEW_TAB])
  expect((slot(w, 'handover') as { own?: string[] }).own).toEqual(['mine.ts'])
})
