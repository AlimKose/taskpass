// A chat's mode, threshold and renew choice, and what Off keeps quiet.
import { expect, test } from 'claude-code/testing'
import { AUTO, bond, CHAT, cleared, clears, DAY, drain, engine, hasButton, label, LINE, mount, NAMED, nl, NOW, OK, planWorld, press, PROJECT, prompt, renames, runWorld, SEED, settle, shown, slot, start, stop, stopWith, turn, typedPrompt, unbound, world, write, WRITER } from './world.ts'

test('a limit stored under the old steps moves up to 5 and keeps the switch and the count', async ($, on) => {
  const w = world()
  w.store[AUTO] = { on: true, max: 3, day: DAY, used: 2, lastAt: 0 }
  engine(on, w)
  await start($, w)
  const ui = await mount($, 'vscode')
  await ui.press({ key: 'max' } as any)
  expect(w.store[AUTO]).toEqual({ on: true, max: 10, day: DAY, used: 2, lastAt: 0 })
  await ui.unmount()
})

test('Off: no due line past the threshold and Auto holds', async ($, on) => {
  const w = world()
  w.store[PROJECT] = { at: 1, mode: 'off', threshold: 150_000 }
  engine(on, w)
  await start($, w)
  const r: any = await prompt($, NAMED)
  expect(r.additionalContext ?? []).toEqual([])
  await $.turn.complete(turn)
  expect(w.opened).toEqual([])
})

test("a click writes this chat's key and its project's; a running chat keeps its own, a new chat starts from the project's", async ($, on) => {
  const w = world()
  w.store[PROJECT] = { at: 1, mode: 'off', threshold: 50_000 }
  engine(on, w)
  await start($, w)
  await press($, 'mode')
  expect(w.store[CHAT('s1')]).toEqual({ mode: 'over', threshold: 50_000, renew: 'tab', at: NOW })
  expect(w.store[PROJECT]).toEqual({ mode: 'over', threshold: 50_000, renew: 'tab', at: NOW })
  await press($, 'step')
  expect(w.store[CHAT('s1')]).toEqual({ mode: 'over', threshold: 100_000, renew: 'tab', at: NOW })
  expect(w.store[PROJECT]).toEqual({ mode: 'over', threshold: 100_000, renew: 'tab', at: NOW })
  // another chat of the folder reads the project's last click and writes no key of its own
  w.session = 's2'
  await start($, w)
  expect(await label($, 'mode')).toBe('On')
  expect(await label($, 'step')).toBe('100k')
  expect(w.store[CHAT('s2')]).toBeUndefined()
  // a chat that clicked keeps its own value after the project moved on
  await press($, 'mode')
  expect(w.store[PROJECT]).toEqual({ mode: 'off', threshold: 100_000, renew: 'tab', at: NOW })
  w.session = 's1'
  await start($, w)
  expect(await label($, 'mode')).toBe('On')
  expect(await label($, 'step')).toBe('100k')
})

test('a project nobody clicked in starts Off at 300k; the old global key is deleted and read by no chat', async ($, on) => {
  const w = world()
  delete w.store[PROJECT]
  w.store.settings = { mode: 'all', threshold: 50_000 }
  engine(on, w)
  await start($, w)
  w.store['project:c:/other'] = { mode: 'all', threshold: 50_000, at: 1 }
  await start($, w)
  expect(await label($, 'mode')).toBe('Off')
  expect('settings' in w.store && w.store.settings != null).toBe(false)
  // Off hides the threshold button; one click shows the default threshold
  await press($, 'mode')
  expect(await label($, 'step')).toBe('300k')
})

test('the project key follows the folder, whatever its case or slash; 250k is a step between 200k and 300k', async ($, on) => {
  const w = world({ cwd: 'C:\\Repo\\' })
  w.store[PROJECT] = { at: 1, mode: 'all', threshold: 200_000 }
  engine(on, w)
  await start($, w)
  expect(await label($, 'mode')).toBe('On')
  await press($, 'step')
  expect(await label($, 'step')).toBe('250k')
  expect((w.store[PROJECT] as { threshold: number }).threshold).toBe(250_000)
  await press($, 'step')
  expect(await label($, 'step')).toBe('300k')
})

test("a chat's stored values outlive a reload; an out-of-bound one falls back to the store's default", async ($, on) => {
  const w = world()
  w.store[CHAT('s1')] = { mode: 'all', threshold: 300_000, at: 1 }
  engine(on, w)
  await start($, w)
  expect(await label($, 'step')).toBe('300k')
  // 160k of messages is under this chat's 300k: no due note
  expect(((await prompt($, 'next')) as any).additionalContext ?? []).toEqual([])
  for (const bad of [{ mode: 'all', threshold: 123, at: 1 }, { mode: 'loud', threshold: 50_000, at: 1 }, 'x', null]) {
    w.store[CHAT('s1')] = bad
    await start($, w)
    expect(await label($, 'step')).toBe('150k')
    expect(((await prompt($, 'next')) as any).additionalContext.length).toBe(1)
  }
})

// renew rides with mode and threshold; none stored, or an unknown one, reads as a new tab
test('renew: a value stored without it or with an unknown one reads tab; a click keeps a stored clear; a carry passes it on', async ($, on) => {
  const w = world()
  w.store[PROJECT] = { at: 1, mode: 'off', threshold: 150_000 }
  engine(on, w)
  for (const [stored, read] of [[undefined, 'tab'], ['loud', 'tab'], [1, 'tab'], ['tab', 'tab'], ['clear', 'clear']] as const) {
    w.store[CHAT('s1')] = { mode: 'all', threshold: 50_000, at: 1, ...(stored === undefined ? {} : { renew: stored }) }
    await start($, w)
    await press($, 'step')
    expect(w.store[CHAT('s1')]).toEqual({ mode: 'all', threshold: 100_000, renew: read, at: NOW })
    expect(w.store[PROJECT]).toEqual({ mode: 'all', threshold: 100_000, renew: read, at: NOW })
  }
  // a hand-over carries the clear to the next chat
  await start($, w)
  await $.turn.complete(turn)
  expect(w.opened.length).toBe(1)
  expect((slot(w, 'carry') as { settings: unknown }).settings).toEqual({ mode: 'all', threshold: 100_000, renew: 'clear' })
  w.session = 's2'
  w.startedAt = NOW + 1_000
  w.now = NOW + 5_000
  await start($, w)
  expect(w.store[CHAT('s2')]).toEqual({ mode: 'all', threshold: 100_000, renew: 'clear', at: NOW + 5_000 })
})

test("a /clear renewal carries the sender's values to the cleared chat", async ($, on) => {
  const w = planWorld()
  w.store[PROJECT] = { at: 1, mode: 'off', threshold: 150_000 }
  w.store[CHAT('s1')] = { mode: 'all', threshold: 50_000, renew: 'clear', at: 1 }
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  expect(clears(w)).toBe(1)
  expect(slot(w, 'carry')).toEqual({ cwd: 'C:/repo', at: w.now, from: 's1', settings: { mode: 'all', threshold: 50_000, renew: 'clear' } })
  await cleared($, w)
  expect(w.submitted).toEqual([OK(SEED)])
  expect(w.store[CHAT('s2')]).toEqual({ mode: 'all', threshold: 50_000, renew: 'clear', at: w.now })
  expect(slot(w, 'carry')).toBeNull()
  expect(await label($, 'mode')).toBe('On')
})

test("a new tab and [Clear & answer] carry the sender's values; a stale or foreign carry is not taken", async ($, on) => {
  const w = world()
  w.store[PROJECT] = { at: 1, mode: 'off', threshold: 150_000 }
  w.store[CHAT('s1')] = { mode: 'over', threshold: 100_000, at: 1 }
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  expect(w.opened.length).toBe(1)
  expect(slot(w, 'carry')).toEqual({ cwd: 'C:/repo', at: NOW, from: 's1', settings: { mode: 'over', threshold: 100_000, renew: 'tab' } })
  // the sender itself, restarted, does not take its own carry
  await start($, w)
  expect(w.store[CHAT('s1')]).toEqual({ mode: 'over', threshold: 100_000, at: 1 })
  expect(slot(w, 'carry')).not.toBeNull()
  w.session = 's2'
  w.startedAt = NOW + 1_000
  w.now = NOW + 5_000
  await start($, w)
  expect(w.store[CHAT('s2')]).toEqual({ mode: 'over', threshold: 100_000, renew: 'tab', at: NOW + 5_000 })
  expect(slot(w, 'carry')).toBeNull()
  // past the TTL, or in another folder, the carry is left and the chat reads the default
  for (const carry of [{ cwd: 'C:/repo', at: 0, from: 's1', settings: { mode: 'all', threshold: 50_000 } }, { cwd: 'C:/other', at: NOW, from: 's1', settings: { mode: 'all', threshold: 50_000 } }]) {
    w.store.carry = carry
    w.session = 's3'
    delete w.store[CHAT('s3')]
    await start($, w)
    expect(w.store[CHAT('s3')]).toBeUndefined()
    expect(await label($, 'mode')).toBe('Off')
  }

  const v = planWorld()
  v.store[PROJECT] = { at: 1, mode: 'off', threshold: 150_000 }
  v.store[CHAT('s1')] = { mode: 'all', threshold: 50_000, at: 1 }
  v.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  Object.assign(w, v)
  await start($, w)
  await stop($, ['Finding.', '', 'Question: I recommend: A — do you approve?'].join(nl))
  await press($, 'answer')
  expect(clears(w)).toBe(1)
  await cleared($, w)
  expect(w.store[CHAT('s2')]).toEqual({ mode: 'all', threshold: 50_000, renew: 'tab', at: w.now })
})

test('Off keeps its records and says nothing: bind, title, saved block, saved label and touched list stay; no note, no toast', async ($, on) => {
  const w = unbound()
  w.store[PROJECT] = { at: 1, mode: 'off', threshold: 150_000 }
  const other = { mode: 'all', threshold: 300_000, at: 7 }
  w.store[CHAT('s9')] = other
  engine(on, w)
  await start($, w)
  const r: any = await typedPrompt($, NAMED)
  // nothing said to the model: no focus line, no note; the bind and the chat's title are kept
  expect(r.additionalContext ?? []).toEqual([])
  expect(r.sessionTitle).toBe('p7-w-1')
  expect(bond(w)).toBe('w.md')
  await settle()
  await write($, 'C:/repo/.task/plan.md')
  await $.tool.call({ tool: 'Edit', file_path: 'C:/repo/a.ts', old_string: 'x', new_string: 'y' } as any)
  expect((w.store['touched:s1'] as { paths: string[] }).paths).toEqual(['C:/repo/.task/plan.md', 'C:/repo/a.ts'])
  await $.tool.call({ tool: 'Bash', command: 'printf x | node ~/.claude/handoff-write.mjs .task/w.md' } as any)
  expect(bond(w)).toBe('w.md')
  await stopWith($, `done${nl}${LINE}`)
  expect(w.argv).toEqual(['node', expect.stringMatching(WRITER), '.task/w.md', '--supersede'])
  expect(w.writes).toEqual(['w.md'])
  expect(((await shown($, `done${nl}${LINE}`)) as any).displayContent).toBe(`done${nl}${nl}saved: .task/w.md`)
  await $.turn.complete(turn)
  await drain()
  expect(renames(w)).toEqual([])
  expect(w.toasts).toEqual([])
  // the person's own prompt alone, nothing of taskpass's
  expect(w.submitted).toEqual([NAMED])
  expect(w.store[CHAT('s9')]).toEqual(other)
  expect(w.store[CHAT('s1')]).toBeUndefined()
})

test('Off in a bound plan chat: no focus line, no Auto send; the row keeps only the figures and the mode button', async ($, on) => {
  const w = runWorld()
  w.store[CHAT('s1')] = { mode: 'off', threshold: 50_000, at: 1 }
  engine(on, w)
  await start($, w)
  const r: any = await typedPrompt($, 'fix taskpass')
  expect(r.additionalContext ?? []).toEqual([])
  await $.turn.complete(turn)
  await drain()
  expect(w.submitted).toEqual(['fix taskpass'])
  for (const key of ['ctx', 'mode']) expect([key, await hasButton($, key)]).toEqual([key, true])
  for (const key of ['step', 'handoff', 'oto', 'max', 'goal', 'tasks', 'newchat', 'help']) expect([key, await hasButton($, key)]).toEqual([key, false])
  // a click turns it back on, for this chat alone
  await press($, 'mode')
  expect(w.store[CHAT('s1')]).toEqual({ mode: 'over', threshold: 50_000, renew: 'tab', at: NOW })
  expect(await hasButton($, 'oto')).toBe(true)
})

test("past 500 chats' values the oldest go, down to 400; the clicking chat's stay", async ($, on) => {
  const w = world()
  for (let i = 0; i < 500; i++) w.store[CHAT(`old${i}`)] = { mode: 'over', threshold: 150_000, at: i }
  engine(on, w)
  await start($, w)
  await press($, 'mode')
  const left = Object.keys(w.store).filter(k => k.startsWith('chatSettings:'))
  expect(left.length).toBe(400)
  expect(w.store[CHAT('s1')]).toEqual({ mode: 'off', threshold: 150_000, renew: 'clear', at: NOW })
  expect(w.store[CHAT('old0')]).toBeUndefined()
  expect(w.store[CHAT('old499')]).toBeDefined()
})

test('a stored 150k is read as 150k, whenever it was clicked', async ($, on) => {
  const w = world()
  w.store[CHAT('s1')] = { mode: 'all', threshold: 150_000, renew: 'tab', at: Date.parse('2026-12-20T12:00:00Z') }
  engine(on, w)
  await start($, w)
  expect(await label($, 'step')).toBe('150k')
})

// a press beside a turn end's reading of the store: on a loaded machine either can wait for seconds. The row showed Auto off while it
// was on (seen live), and the press meant to turn it on turned it off
const litAuto = async ($: any) => {
  const band = await mount($, 'vscode')
  const variant = ((await band.find({ type: 'Button', key: 'oto' } as any)) as any)?.props.variant
  await band.unmount()
  return variant === 'primary'
}
for (const [name, op] of [['the reading holds the value from before the press', 'get'], ['the press is still being stored when the reading starts', 'set']] as const)
  for (const was of [false, true]) test(`the row shows what a press of Auto stored, ${was ? 'off' : 'on'}, also when ${name}`, async ($, on) => {
    const w = runWorld()
    w.store[AUTO] = { on: was, max: 5, day: '', used: 0, lastAt: 0 }
    engine(on, w)
    await start($, w)
    let go = () => {}
    w.storeGate = { op, key: AUTO, until: new Promise<void>(r => (go = r)) }
    const end = () => $.turn.complete(turn)
    let held: Promise<unknown> | undefined
    if (op === 'get') {
      held = end()
      await drain()
      await press($, 'oto', true)
    } else {
      await press($, 'oto', true)
      await end()
    }
    expect(w.storeGate).toBeUndefined()
    go()
    await held
    await drain()
    expect((w.store[AUTO] as { on: boolean }).on).toBe(!was)
    // pressed on, the plan check stands in the button's place: its × is there only while Auto is on
    expect(await litAuto($) || (await label($, 'oto')) === '×').toBe(!was)
  })
