// The home folder and the plan folder of a chat that moves around.
import { expect, test } from 'claude-code/testing'
import { asChat, AUTO, bash, block, bondOf, engine, LEASE, lineFor, NEW_TAB, nl, NOW, PROJECT, runWorld, saves, sent, settle, slot, start, STEP, stopWith, TAB, turn, work, world } from './world.ts'

test('a turn that ends while the chat stands outside the project still renews, in the project', async ($, on) => {
  const w = world({ repo: 'C:/repo', taskDirs: ['C:/repo/.task'] })
  w.store[PROJECT] = TAB
  engine(on, w)
  await start($, w)
  w.cwd = 'C:/tmp/sim'
  await $.turn.complete(turn)
  expect(w.opened).toEqual([NEW_TAB])
  expect((slot(w, 'handover') as { cwd: string }).cwd).toBe('C:/repo')
})

test('a chat that moves to a subfolder with its own .task keeps its plan, block, lease and Auto switch', async ($, on) => {
  const w = runWorld({ repo: 'C:/repo', taskDirs: ['C:/repo/.task', 'C:/repo/apps/x/.task'] })
  engine(on, w)
  await start($, w)
  w.cwd = 'C:/repo/apps/x'
  work(w)
  await stopWith($, lineFor('w.md'))
  await $.turn.complete(turn)
  await settle()
  expect(saves(w)).toHaveLength(1)
  expect(w.runCwds).toEqual(['C:/repo'])
  expect(Object.keys(w.store).filter(key => key.startsWith('lease:'))).toEqual([LEASE])
  expect(Object.keys(w.store).filter(key => key.startsWith('autoChat:'))).toEqual([AUTO])
  expect(sent(w)).toEqual([STEP])
})

test('an engine restart while the chat stands elsewhere keeps the home and the plan its bond names', async ($, on) => {
  const w = runWorld({ repo: 'C:/repo', cwd: 'C:/repo/apps/x', taskDirs: ['C:/repo/.task', 'C:/repo/apps/x/.task'] })
  w.store['bond:s1'] = bondOf('w.md')
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await settle()
  expect(sent(w)).toEqual([STEP])
  expect(Object.keys(w.store).filter(key => key.startsWith('lease:'))).toEqual([LEASE])
})

test('a chat started above every project keeps the plan it was bound to when it moves to another project', async ($, on) => {
  const w = runWorld({ cwd: 'C:/all', taskDirs: ['C:/all/p/.task', 'C:/all/q/.task'] })
  delete w.store['bond:s1']
  engine(on, w)
  await start($, w)
  w.cwd = 'C:/all/p'
  await $.prompt.submit({ text: 'continue from .task/w.md' })
  await settle()
  expect(w.store['bond:s1']).toEqual({ file: 'w.md', at: NOW, dir: 'C:/all/p/.task', home: 'C:/all' })
  w.cwd = 'C:/all/q'
  await stopWith($, lineFor('w.md'))
  await settle()
  expect(w.runCwds).toEqual(['C:/all/p'])
  expect(Object.keys(w.store).filter(key => key.startsWith('lease:'))).toEqual(['lease:c:/all/p#w.md'])
})

test('a handoff-write run in another .task folder does not move the chat off its plan', async ($, on) => {
  const w = runWorld({ repo: 'C:/repo', taskDirs: ['C:/repo/.task', 'C:/repo/apps/x/.task'] })
  engine(on, w)
  await start($, w)
  w.cwd = 'C:/repo/apps/x'
  await bash($, 'node ~/.claude/handoff-write.mjs .task/other.md')
  expect((w.store['bond:s1'] as { file: string }).file).toBe('w.md')
})

test('a /clear from outside the project still takes the hand-over', async ($, on) => {
  const w = world({ file: ['# w', '- [x] one', '- [ ] two', '', block('x', '-')].join(nl), repo: 'C:/repo', taskDirs: ['C:/repo/.task'] })
  engine(on, w)
  await start($, w)
  w.cwd = 'C:/tmp/sim'
  await $.turn.complete(turn)
  expect(w.goals).toEqual(['clear: '])
  asChat(w, 's2', w.now + 1_000)
  w.now += 2_000
  await $.classic.SessionStart({ source: 'clear', cwd: 'C:/tmp/sim' } as any)
  expect(slot(w, 'handover')).toBeNull()
  expect(w.store['bond:s2']).toEqual({ ...bondOf('w.md'), at: w.now })
  expect(w.submitted).toHaveLength(1)
})
