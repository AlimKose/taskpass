// Letter case in paths: Linux has /srv/Repo and /srv/repo side by side, Windows and a Mac's own volumes do not.
import { expect, test } from 'claude-code/testing'
import { normPath, samePath } from '../src/text.ts'
import { asChat, clears, drain, engine, planWorld, runWorld, sent, settle, slot, start, STEP, turn } from './world.ts'

test('a Windows path and a path on a Mac volume are one key in any case, a Linux path keeps its case', () => {
  const same = [['C:\\Users\\A\\Repo\\', 'c:/users/a/repo'], ['\\\\Host\\Share\\Repo', '//host/share/repo'], ['/Users/a/Repo', '/users/a/repo'], ['/Volumes/Data/Repo/', '/volumes/data/repo'], ['/private/tmp/Repo', '/private/tmp/repo']] as const
  for (const [p, key] of same) expect(normPath(p)).toBe(key)
  for (const p of ['/home/a/Repo', '/srv/Repo', '/mnt/c/Users/a/Repo', '/usersdata/Repo']) expect(normPath(`${p}/`)).toBe(p)
  expect(samePath('/srv/Repo', '/srv/repo')).toBe(false)
  expect(samePath('C:/Repo', 'c:\\repo')).toBe(true)
})

test('a path inside a repo goes by the case rule of the folder it is in', () => {
  expect(normPath('src/A.ts', '/srv/repo')).toBe('src/A.ts')
  expect(normPath('src/A.ts', 'C:/repo')).toBe('src/a.ts')
})

for (const [cwd, name] of [['/srv/repo', 'on Linux A.ts, changed by another chat, is not this a.ts'], ['C:/repo', 'on Windows A.ts, changed by another chat, is this a.ts']] as const)
  test(name, async ($, on) => {
    const w = planWorld({ cwd, repo: cwd, dirty: ' M a.ts' })
    w.store[`project:${cwd.toLowerCase()}`] = { mode: 'over', threshold: 50_000, renew: 'clear', at: 1 }
    w.store[`autoChat:${cwd.toLowerCase()}#w.md`] = { on: true, max: 5, day: '', used: 0, lastAt: 0 }
    w.store['touched:peer'] = { paths: [':(top)A.ts'], full: false, at: w.now }
    w.store['touched:s1'] = { paths: [`${cwd}/a.ts`], full: false, at: w.now }
    engine(on, w)
    await start($, w)
    await $.turn.complete(turn)
    await drain()
    expect(clears(w)).toBe(1)
    expect((slot(w, 'handover') as { text: string }).text.includes('also changed by another chat')).toBe(cwd === 'C:/repo')
  })

test('two Linux folders that differ in case only have a lease each: the second chat drives its own plan', async ($, on) => {
  const w = runWorld({ cwd: '/srv/Repo' })
  const auto = { on: true, max: 5, day: '', used: 0, lastAt: 0 }
  for (const dir of ['/srv/Repo', '/srv/repo']) {
    w.store[`autoChat:${dir}#w.md`] = { ...auto }
    w.store[`project:${dir}`] = { mode: 'over', threshold: 150_000, renew: 'clear', at: 1 }
  }
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await settle()
  expect(sent(w)).toEqual([STEP])
  w.now += 60_000
  asChat(w, 's2', w.now)
  w.cwd = '/srv/repo'
  w.submitted = []
  await start($, w)
  await $.prompt.submit({ text: 'continue from .task/w.md' })
  await settle()
  w.submitted = []
  await $.turn.complete(turn)
  await settle()
  expect(sent(w)).toEqual([STEP])
  expect(Object.keys(w.store).filter(k => k.startsWith('lease:')).sort()).toEqual(['lease:/srv/Repo#w.md', 'lease:/srv/repo#w.md'])
})
