// The home folder and the plan folder of a chat that moves around, and what tells whether its handoff block is up to date.
import { expect, test } from 'claude-code/testing'
import { drain as drainForDelivery, asChat, AUTO, bash, block, bondOf, engine, hasButton, LEASE, lineFor, NEW_TAB, nl, NOW, PROJECT, runWorld, saves, sent, settle, slot, start, STEP, stopWith, TAB, turn, work, world } from './world.ts'

test('a turn that ends while the chat stands outside the project still renews, in the project', async ($, on) => {
  const w = world({ repo: 'C:/repo', taskDirs: ['C:/repo/.task'] })
  w.store[PROJECT] = TAB
  engine(on, w)
  await start($, w)
  w.cwd = 'C:/tmp/sim'
  await $.turn.complete(turn)
  expect(w.opened).toEqual([NEW_TAB])
  expect(slot(w, 'handover')).toBeNull()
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
  await $.classic.SessionStart({ source: 'clear', session_id: w.session, cwd: 'C:/tmp/sim' } as any)
  await drainForDelivery()
  expect(slot(w, 'handover')).toBeNull()
  expect(w.store['bond:s2']).toEqual({ ...bondOf('w.md'), at: w.now })
  expect(w.submitted).toHaveLength(1)
})

// a block is up to date when no commit came after it: where that commit is read, for each way a folder can sit in a repo
const HOUR = 3_600_000
const HEAD_OF: [string, Record<string, string | number>, string][] = [
  ['a worktree', { 'C:/repo/.git': `gitdir: C:/main/.git/worktrees/repo${nl}` }, 'C:/main/.git/worktrees/repo/logs/HEAD'],
  ['a submodule, named by a relative path', { 'C:/repo/.git': `gitdir: ../.git/modules/repo${nl}` }, 'C:/.git/modules/repo/logs/HEAD'],
  ['a plan in a subfolder of the repo', { 'C:/.git': 1 }, 'C:/.git/logs/HEAD'],
]
for (const [name, files, log] of HEAD_OF) test(`${name}: a commit after the block asks for a new one, a block after it lets Auto renew`, async ($, on) => {
  const w = world({ file: ['# w', '- [x] one', '- [ ] two', '', block('x', '-')].join(nl), now: NOW + 2 * HOUR, git: { ...files, [log]: NOW + HOUR } })
  engine(on, w)
  await start($, w)
  expect([await hasButton($, 'handoff'), await hasButton($, 'newchat')]).toEqual([true, false])
  await $.turn.complete(turn)
  expect(w.goals).toEqual([])
  w.git![log] = NOW - HOUR
  await $.turn.complete(turn)
  await settle()
  expect(w.goals).toEqual(['clear: '])
  expect([await hasButton($, 'handoff'), await hasButton($, 'newchat')]).toEqual([false, true])
})

test('no git: a block is up to date until this chat changes a file more than 3 min after it', async ($, on) => {
  const w = world({ git: {}, repo: 'C:/elsewhere' })
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  engine(on, w)
  await start($, w)
  expect([await hasButton($, 'handoff'), await hasButton($, 'newchat')]).toEqual([false, true])
  w.now = NOW + HOUR
  await $.tool.call({ tool: 'Edit', file_path: 'C:/repo/a.ts', old_string: 'a', new_string: 'b' } as any)
  await $.turn.complete(turn)
  expect([await hasButton($, 'handoff'), await hasButton($, 'newchat')]).toEqual([true, false])
})

test('no block, no New chat, with git or without', async ($, on) => {
  const w = world({ git: {}, file: ['# w', '- [ ] two', ''].join(nl) })
  engine(on, w)
  await start($, w)
  expect(await hasButton($, 'newchat')).toBe(false)
})

for (const to of ['//evil/share/x', '\\\\evil\\share', 'C:/x'.repeat(2_000)]) test(`a .git file that names a network folder or is too long is not followed: ${to.slice(0, 12)}`, async ($, on) => {
  const w = world({ git: { 'C:/repo/.git': `gitdir: ${to}${nl}` } })
  engine(on, w)
  await start($, w)
  expect(w.gitAsked!.filter(p => !p.endsWith('/.git') && !p.endsWith('/.git/logs/HEAD'))).toEqual([])
})
