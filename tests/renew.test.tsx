// A renewal and [New chat]: the /clear, the new tab, the hand-over and what the next chat starts with.
import { expect, test } from 'claude-code/testing'
import { asChat, ASK, AUTO, autoHint, block, CHAT, cleared, clears, DAY, drain, engine, hasButton, label, LAST_SEED, logOf, mount, nl, NOW, OK, PLAN, planWorld, press, PROJECT, RUN, runWorld, said, SEED, sent, settle, slot, start, stop, turn, typedPrompt, utcDay, world, LEASE } from './world.ts'
import { detaches, detachesPs } from '../src/running.ts'
import type { World } from './world.ts'

test('[New chat] with a live Goal line opens a bare tab and hands the goal over; a failed open leaves nothing', async ($, on) => {
  const w = world({ file: ['# w', 'Goal: all tests pass', '- [ ] two', '', block('x', '-')].join(nl) })
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  engine(on, w)
  await start($, w)
  const ui = await mount($, 'vscode')
  await ui.press({ key: 'newchat' } as any)
  await new Promise(r => setTimeout(r, 0))
  expect(w.opened).toEqual(['vscode://anthropic.claude-code/open'])
  expect(slot(w, 'handover')).toEqual({ cwd: 'C:/repo', at: NOW, text: 'continue from .task/w.md', goal: 'all tests pass (continue from .task/w.md; or stop after 20 turns)', file: 'w.md' })

  w.openFails = true
  await ui.press({ key: 'newchat' } as any)
  await new Promise(r => setTimeout(r, 0))
  expect(slot(w, 'handover')).toBeNull()
  await ui.unmount()
})

test('oto opens one bare tab, records the hand-over and counts it', async ($, on) => {
  const w = world()
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  expect(w.opened).toEqual(['vscode://anthropic.claude-code/open?windowId=4'])
  expect(slot(w, 'handover')).toEqual({ cwd: 'C:/repo', at: NOW, text: 'continue from .task/w.md', goal: null, file: 'w.md', from: 's1' })
  expect(w.store[AUTO]).toEqual({ on: true, max: 5, day: DAY, used: 1, lastAt: NOW })
})

for (const windowId of ['', '0', '12345', '4&calc']) {
  test(`oto opens no tab and turns off when its window reads "${windowId}"`, async ($, on) => {
    const w = world({ windowId })
    engine(on, w)
    await start($, w)
    await $.turn.complete(turn)
    expect(w.opened).toEqual([])
    expect(slot(w, 'handover')).toBeNull()
    expect((w.store[AUTO] as { on: boolean }).on).toBe(false)
    expect(w.toasts).toEqual(['taskpass: could not open a new chat, Auto chat is off'])
  })
}

test('a new chat in the same folder presses Enter once; the hand-over is spent', async ($, on) => {
  const w = world({ startedAt: NOW + 1_000, now: NOW + 5_000, cwd: 'c:\\repo' })
  w.store.handover = { cwd: 'C:/repo', at: NOW, text: 'continue' }
  engine(on, w)
  await start($, w)
  expect(w.submitted).toEqual(['continue'])
  expect(slot(w, 'handover')).toBeNull()
})

test('a Goal line beside an open step starts no /goal: Auto clears and the cleared session gets the step', async ($, on) => {
  const w = world({ file: ['# w', 'Goal: all tests pass', '- [x] one', '- [ ] two', '', block('x', '-')].join(nl) })
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await settle()
  expect(slot(w, 'handover')).toEqual({ cwd: 'C:/repo', at: NOW, text: OK('continue from .task/w.md: two'), goal: null, file: 'w.md', via: 'clear', from: 's1' })
  w.session = 's2'
  w.startedAt = NOW + 1_000
  await $.classic.SessionStart({ source: 'clear', cwd: 'C:/repo' } as any)
  await settle()
  expect(w.goals.filter(g => g.startsWith('goal'))).toEqual([])
  expect(w.submitted).toEqual([OK('continue from .task/w.md: two')])
})

test('no goal when the line is a dash, too long or every checkbox is done', async ($, on) => {
  const w = world()
  engine(on, w)
  await start($, w)
  const cases = [['Goal: -', '- [ ] open'], [`Goal: ${'x'.repeat(501)}`, '- [ ] open'], ['Goal: all tests pass', '- [x] closed']]
  for (const [line, box] of cases) {
    w.file = ['# w', line as string, box as string, '', block('x', '-')].join(nl)
    w.store[AUTO] = { on: true, max: 5, day: '', used: 0, lastAt: 0 }
    await $.turn.complete(turn)
    expect((slot(w, 'handover') as { goal: string | null } | null)?.goal ?? null).toBeNull()
  }
})

test('the new chat runs /goal once and sends no continue beside it', async ($, on) => {
  const w = world({ startedAt: NOW + 1_000, now: NOW + 5_000 })
  w.store.handover = { cwd: 'C:/repo', at: NOW, text: 'continue', goal: 'g (continue; or stop after 20 turns)' }
  engine(on, w)
  await start($, w)
  await new Promise(r => setTimeout(r, 0))
  expect(w.goals).toEqual(['goal: g (continue; or stop after 20 turns)'])
  expect(w.submitted).toEqual([])
  expect(slot(w, 'handover')).toBeNull()
})

test('a refused /goal falls back to continue; a goal from the store over its cap is dropped', async ($, on) => {
  const w = world({ startedAt: NOW + 1_000, now: NOW + 5_000, refuseGoal: true })
  w.store.handover = { cwd: 'C:/repo', at: NOW, text: 'continue', goal: 'g' }
  engine(on, w)
  await start($, w)
  await new Promise(r => setTimeout(r, 0))
  expect(w.submitted).toEqual(['continue'])

  w.refuseGoal = false
  w.submitted = []
  w.store.handover = { cwd: 'C:/repo', at: NOW, text: 'continue', goal: 'x'.repeat(4_001) }
  await start($, w)
  await new Promise(r => setTimeout(r, 0))
  expect(w.goals).toEqual([])
  expect(w.submitted).toEqual(['continue'])
})

test('a new chat in another folder does not press Enter and leaves the hand-over and its Auto alone; a stale one goes', async ($, on) => {
  const w = world({ startedAt: NOW + 1_000, now: NOW + 5_000, cwd: 'C:/other' })
  w.store.handover = { cwd: 'C:/repo', at: NOW, text: 'continue' }
  w.store['autoChat:c:/repo'] = { on: true, max: 5, day: '', used: 0, lastAt: 0 }
  engine(on, w)
  await start($, w)
  expect(w.submitted).toEqual([])
  expect(slot(w, 'handover')).toEqual({ cwd: 'C:/repo', at: NOW, text: 'continue' })
  expect((w.store['autoChat:c:/repo'] as { on: boolean }).on).toBe(true)
  expect(w.toasts).toEqual([])

  w.now = NOW + 6 * 60_000
  await start($, w)
  expect(w.submitted).toEqual([])
  expect(slot(w, 'handover')).toBeNull()
  expect((w.store['autoChat:c:/repo'] as { on: boolean }).on).toBe(true)
})

// a chat opened by hand in another folder starts a few seconds before the tab Auto opened
test('a chat of another folder that starts first does not take the tab\'s hand-over', async ($, on) => {
  const w = world({ startedAt: NOW + 1_000, now: NOW + 5_000, cwd: 'C:/other' })
  w.store.handover = { cwd: 'C:/repo', at: NOW, text: 'continue' }
  engine(on, w)
  await start($, w)
  expect(w.submitted).toEqual([])

  w.session = 's2'
  w.cwd = 'C:/repo'
  w.startedAt = NOW + 2_000
  w.now = NOW + 30_000
  await start($, w)
  expect(w.submitted).toEqual(['continue'])
  expect(slot(w, 'handover')).toBeNull()
})

test('a late chat does not press Enter; a reload of an older chat leaves a live hand-over alone', async ($, on) => {
  const w = world({ startedAt: 1, now: NOW + 5_000 })
  w.store.handover = { cwd: 'C:/repo', at: NOW, text: 'continue' }
  engine(on, w)
  await start($, w)
  expect(w.submitted).toEqual([])
  expect(slot(w, 'handover')).toEqual({ cwd: 'C:/repo', at: NOW, text: 'continue' })

  w.startedAt = NOW + 1_000
  w.now = NOW + 6 * 60_000
  await start($, w)
  expect(w.submitted).toEqual([])
  expect(slot(w, 'handover')).toBeNull()
})

test('a slow SessionStart hook does not lose the hand-over', async ($, on) => {
  const w = world({ startedAt: NOW + 1_000, now: NOW + 4 * 60_000 })
  w.store.handover = { cwd: 'C:/repo', at: NOW, text: 'continue' }
  engine(on, w)
  await start($, w)
  expect(w.submitted).toEqual(['continue'])
  expect(slot(w, 'handover')).toBeNull()
})

test('[New chat] shows on VS Code with a fresh block and types continue without sending it', async ($, on) => {
  const w = world()
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  engine(on, w)
  await start($, w)
  const ui = await mount($, 'vscode')
  expect(await ui.find({ type: 'Button', key: 'newchat' } as any)).toBeDefined()
  await ui.press({ key: 'newchat' } as any)
  expect(w.opened).toEqual(['vscode://anthropic.claude-code/open?prompt=continue+from+.task/w.md'])
  expect(w.argv.slice(0, 4)).toEqual(['cmd', '/c', 'set', 'ELECTRON_RUN_AS_NODE=&'])
  expect(w.submitted).toEqual([])
  await ui.unmount()

  const term = await mount($, 'terminal')
  expect(await term.find({ type: 'Button', key: 'newchat' } as any)).toBeUndefined()
  expect(await term.find({ type: 'Button', key: 'oto' } as any)).toBeUndefined()
  await term.unmount()
})

test('a file name that is not safe for cmd never reaches the URL', async ($, on) => {
  const w = world({ fileName: 'a&calc.md' })
  w.store['bond:s1'] = { file: 'a&calc.md', at: 0 }
  engine(on, w)
  await start($, w)
  const ui = await mount($, 'vscode')
  expect(await ui.find({ type: 'Button', key: 'newchat' } as any)).toBeUndefined()
  await ui.unmount()
  expect(w.opened).toEqual([])
})

test('a new chat in another folder leaves that folder\'s own Auto on', async ($, on) => {
  const w = world({ startedAt: NOW + 1_000, now: NOW + 5_000, cwd: 'C:/other' })
  w.store.handover = { cwd: 'C:/repo', at: NOW, text: 'continue' }
  w.store['autoChat:c:/repo'] = { on: true, max: 5, day: '', used: 0, lastAt: 0 }
  w.store['autoChat:c:/other#w.md'] = { on: true, max: 5, day: '', used: 0, lastAt: 0 }
  engine(on, w)
  await start($, w)
  expect((w.store['autoChat:c:/repo'] as { on: boolean }).on).toBe(true)
  expect((w.store['autoChat:c:/other#w.md'] as { on: boolean }).on).toBe(true)
})
const OTO_COOLDOWN = 10 * 60_000

test('past the threshold a plan clears the same chat; the cleared session takes the step once and is bound to the file', async ($, on) => {
  const w = planWorld()
  w.store[RUN] = { sent: 5, same: 1, open: 2, why: null }
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  expect(clears(w)).toBe(1)
  expect(w.opened).toEqual([])
  expect(sent(w)).toEqual([])
  expect(slot(w, 'handover')).toEqual({ cwd: 'C:/repo', at: w.now, text: OK(SEED), goal: null, file: 'w.md', via: 'clear', from: 's1' })
  expect(w.store[AUTO]).toEqual({ on: true, max: 5, day: utcDay(w.now), used: 1, lastAt: w.now })
  // a new tab starting now, or a startup or resume, does not take a clear's record
  w.session = 's3'
  w.startedAt = w.now + 500
  await start($, w)
  await $.classic.SessionStart({ source: 'startup', cwd: 'C:/repo' } as any)
  await $.classic.SessionStart({ source: 'resume', cwd: 'C:/repo' } as any)
  await drain()
  expect(w.submitted).toEqual([])
  await cleared($, w)
  expect(w.submitted).toEqual([OK(SEED)])
  expect(w.asUser).toEqual([true])
  expect(slot(w, 'handover')).toBeNull()
  expect((w.store['bond:s2'] as { file: string }).file).toBe('w.md')
  // the counters are the file's: the clear and the seed leave them
  expect(w.store[RUN]).toEqual({ sent: 5, same: 1, open: 2, why: null })
  await $.classic.SessionStart({ source: 'clear', cwd: 'C:/repo' } as any)
  await $.classic.SessionStart({ source: 'startup', cwd: 'C:/repo' } as any)
  await drain()
  expect(w.submitted).toEqual([OK(SEED)])
  expect(clears(w)).toBe(1)
})

test('a refused /clear hands the same record to a new tab in VS Code; the tab takes it', async ($, on) => {
  const w = planWorld()
  w.refuseGoal = true
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  expect(w.opened.length).toBe(1)
  expect(slot(w, 'handover')).toEqual({ cwd: 'C:/repo', at: w.now, text: OK(SEED), goal: null, file: 'w.md', from: 's1' })
  expect((w.store[AUTO] as { on: boolean }).on).toBe(true)
  expect(w.toasts).toEqual([])
  w.session = 's2'
  w.startedAt = w.now + 1_000
  await start($, w)
  await drain()
  expect(w.submitted).toEqual([OK(SEED)])
})

test('a refused /clear with no window to open a tab in turns Auto off with one toast', async ($, on) => {
  const w = planWorld()
  w.refuseGoal = true
  w.windowId = ''
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  expect(w.opened).toEqual([])
  expect(slot(w, 'handover')).toBeNull()
  expect((w.store[AUTO] as { on: boolean }).on).toBe(false)
  expect(w.toasts).toEqual(['taskpass: /clear was refused and no new chat opened, Auto chat is off'])
})

test('a clear nobody took: the same chat\'s next turn end drops it, Auto off, one toast, never a second clear', async ($, on) => {
  const w = planWorld()
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  expect(clears(w)).toBe(1)
  w.now += OTO_COOLDOWN
  await $.turn.complete(turn)
  await drain()
  expect(clears(w)).toBe(1)
  expect(slot(w, 'handover')).toBeNull()
  expect((w.store[AUTO] as { on: boolean }).on).toBe(false)
  expect(w.toasts).toEqual(['taskpass: the cleared chat did not take the hand-over, Auto chat is off'])
  expect(sent(w)).toEqual([])
})

test('a clear record past its TTL is dropped at any chat\'s turn end and its file\'s Auto goes off', async ($, on) => {
  const w = runWorld()
  w.store.handover = { cwd: 'C:/repo', at: w.now - 6 * 60_000, text: SEED, goal: null, file: 'w.md', via: 'clear', from: 'gone' }
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  expect(slot(w, 'handover')).toBeNull()
  expect((w.store[AUTO] as { on: boolean }).on).toBe(false)
  expect(sent(w)).toEqual([])
  // a young one of another chat is left alone
  const v = { cwd: 'C:/repo', at: w.now - 60_000, text: SEED, goal: null, file: 'w.md', via: 'clear', from: 'other' }
  w.store.handover = v
  w.store[AUTO] = { on: true, max: 5, day: '', used: 0, lastAt: 0 }
  await $.turn.complete(turn)
  await drain()
  expect(slot(w, 'handover')).toEqual(v)
  expect(sent(w)).toEqual([SEED])
})

// a renewal can break off at each of its calls: the seed is taken in the end, or the chat stays and the person is told. Never a
// blank chat that says nothing
const renewed = async ($: any, on: any, w: World) => {
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await drain()
}
const fireAll = async (w: World, below = Infinity) => {
  for (const t of (w.afters ?? []).splice(0).filter(t => t.ms < below)) t.fire()
  await drain()
}

test('a store that fails while the cleared chat reads its values does not cost it the seed', async ($, on) => {
  const w = planWorld()
  await renewed($, on, w)
  expect(clears(w)).toBe(1)
  w.breaks = { 'store.keys': 3 }
  await cleared($, w)
  expect(w.submitted).toEqual([OK(SEED)])
})

test('a store that fails through the whole start of the next chat: it looks again by itself and sends the seed once', async ($, on) => {
  const w = planWorld()
  await renewed($, on, w)
  w.breaks = { 'store.keys': 6 }
  await cleared($, w)
  expect(w.submitted).toEqual([])
  expect(slot(w, 'handover')).not.toBeNull()
  w.now += 3_000
  await fireAll(w, 60_000)
  expect(w.submitted).toEqual([OK(SEED)])
  expect(slot(w, 'handover')).toBeNull()
  w.now += 6 * 60_000
  await fireAll(w)
  expect([w.submitted.length, w.toasts]).toEqual([1, []])
})

test('a new tab whose store fails at its start looks again and sends the seed once', async ($, on) => {
  const w = tabWorld()
  await renewed($, on, w)
  expect(w.opened.length).toBe(1)
  w.session = 's2'
  w.startedAt = w.now + 1_000
  w.breaks = { 'store.keys': 6 }
  await start($, w)
  await drain()
  expect(w.submitted).toEqual([])
  w.now += 3_000
  await fireAll(w, 60_000)
  expect(w.submitted).toEqual([OK(SEED)])
})

test('a cleared chat that never took its seed is told to the person with the line to type, and logged', async ($, on) => {
  const w = planWorld()
  await renewed($, on, w)
  w.session = 's2'
  w.startedAt = w.now + 1_000
  w.now += 5 * 60_000 + 1_000
  await fireAll(w)
  expect(w.toasts).toEqual(['taskpass: the cleared chat did not take the hand-over. Type in it: continue from .task/w.md'])
  expect(logOf(w)).toEqual([['clear', '-'], ['none', 'untaken']])
  expect(slot(w, 'handover')).toBeNull()
  expect((w.store[AUTO] as { on: boolean }).on).toBe(true)
})

test('a seed the next chat could not send waits in its prompt box, and the person is told', async ($, on) => {
  const w = planWorld()
  await renewed($, on, w)
  w.breaks = { 'prompt.submit': 1 }
  await cleared($, w)
  expect(w.submitted).toEqual([])
  expect(w.fills).toEqual([OK(SEED)])
  expect(w.toasts).toEqual(['taskpass: could not send the hand-over; it is in the prompt box, press Enter'])
})

test('a store that refuses the hand-over clears nothing, leaves no record, and the renewal is tried once more by itself', async ($, on) => {
  const w = planWorld()
  engine(on, w)
  for (const call of ['set handover', 'set carry', 'set lease']) {
    Object.assign(w, planWorld(), { afters: [], breaks: {} })
    await start($, w)
    // the first lease write is this turn end's own claim
    w.breaks = { [call]: 1 }
    await $.turn.complete(turn)
    await drain()
    if (call !== 'set lease') {
      expect([call, clears(w), slot(w, 'handover'), slot(w, 'carry')]).toEqual([call, 0, null, null])
      expect(logOf(w)).toEqual([['none', 'store']])
      w.now += 31_000
      await fireAll(w, 60_000)
    }
    expect([call, clears(w), (slot(w, 'handover') as { text: string } | null)?.text]).toEqual([call, 1, OK(SEED)])
    expect((w.store[AUTO] as { used: number }).used).toBe(1)
  }
})

test('a write of the lease or of the step count refused twice does not stop a run: the step goes out once', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  for (const call of ['set lease', 'set run', 'set mark']) {
    Object.assign(w, runWorld())
    await start($, w)
    w.breaks = { [call]: 2 }
    await $.turn.complete(turn)
    await drain()
    expect([call, sent(w)]).toEqual([call, [SEED]])
    expect((w.store[RUN] as { sent: number }).sent).toBe(1)
  }
})

test('a write of the lease refused twice past the threshold does not stop the renewal', async ($, on) => {
  const w = planWorld()
  engine(on, w)
  await start($, w)
  w.breaks = { 'set lease': 2 }
  await $.turn.complete(turn)
  await drain()
  expect(clears(w)).toBe(1)
})

test('a draft in the prompt box is not cleared away: the renewal opens a new tab', async ($, on) => {
  const w = planWorld({ box: 'half a thought' })
  await renewed($, on, w)
  expect([clears(w), w.opened.length, logOf(w)]).toEqual([0, 1, [['tab', '-']]])
})

test('a prompt the person sends while the hand-over is written stops the clear and takes the record back', async ($, on) => {
  const w = planWorld()
  let go = () => {}
  engine(on, w)
  await start($, w)
  w.storeGate = { op: 'set', key: 'handover:c:/repo#w.md', until: new Promise<void>(r => (go = r)) }
  const end = $.turn.complete(turn)
  await drain()
  await typedPrompt($, 'wait, one more thing')
  go()
  await end
  await drain()
  expect([clears(w), w.opened.length, slot(w, 'handover'), slot(w, 'carry')]).toEqual([0, 0, null, null])
  expect((w.store[AUTO] as { used: number }).used).toBe(0)
})

test('a session cron sends the renewal to a new tab, never /clear', async ($, on) => {
  const w = planWorld()
  engine(on, w)
  await start($, w)
  await $.classic.Stop({ hook_event_name: 'Stop', stop_hook_active: false, session_id: 's', transcript_path: 't', cwd: 'C:/repo', last_assistant_message: 'ok', background_tasks: [], session_crons: [{ id: 'c1' }] } as any)
  await $.turn.complete(turn)
  await drain()
  expect(clears(w)).toBe(0)
  expect(w.opened.length).toBe(1)
})

// [New tab]/[Clear] beside the threshold, written like the threshold; VS Code only, hidden in Off
test('the renew button shows New tab by default, a click cycles to Clear and back and writes the chat and project keys', async ($, on) => {
  const w = world()
  w.store[PROJECT] = { at: 1, mode: 'over', threshold: 150_000 }
  engine(on, w)
  await start($, w)
  expect(await label($, 'renew')).toBe('New tab')
  await press($, 'renew')
  expect(await label($, 'renew')).toBe('Clear')
  expect(w.store[CHAT('s1')]).toEqual({ mode: 'over', threshold: 150_000, renew: 'clear', at: NOW })
  expect(w.store[PROJECT]).toEqual({ mode: 'over', threshold: 150_000, renew: 'clear', at: NOW })
  await press($, 'renew')
  expect(await label($, 'renew')).toBe('New tab')
  expect(w.store[CHAT('s1')]).toEqual({ mode: 'over', threshold: 150_000, renew: 'tab', at: NOW })
  expect(w.store[PROJECT]).toEqual({ mode: 'over', threshold: 150_000, renew: 'tab', at: NOW })
  expect(await hasButton($, 'renew', 'terminal')).toBe(false)
  // On to Off
  await press($, 'mode')
  expect(await hasButton($, 'renew')).toBe(false)
})

// past the threshold the project's pick routes the renewal; Clear still yields to a detached process
test('renew tab opens a new chat and never clears; renew clear clears when nothing runs and opens a tab beside a detached key', async ($, on) => {
  const routes = (w: World, sid: string) => ((w.store[`autoLog:${sid}`] ?? []) as { route: string }[]).map(e => e.route)
  const w = planWorld()
  engine(on, w)
  for (const [renew, detached, clear] of [[undefined, false, false], ['tab', false, false], ['clear', false, true], ['clear', true, false]] as const) {
    Object.assign(w, planWorld())
    w.store[PROJECT] = { at: 1, mode: 'over', threshold: 50_000, ...(renew === undefined ? {} : { renew }) }
    if (detached) w.store['detached:s1'] = true
    await start($, w)
    await $.turn.complete(turn)
    await drain()
    const want = clear ? 'clear' : 'tab'
    expect([renew, detached, clears(w), w.opened.length, routes(w, 's1')]).toEqual([renew, detached, clear ? 1 : 0, clear ? 0 : 1, [want]])
    expect([renew, (slot(w, 'handover') as { via?: string } | null)?.via]).toEqual([renew, clear ? 'clear' : undefined])
  }
})

// Clear picked and yet a new tab: the person took it for a fault, so one toast and the hover row name the reason
const CRON = [{ id: 'c1' }]
const NO_CLEAR: [string, { store?: unknown; command?: string; crons?: unknown[]; box?: string; bare?: true }, string][] = [
  ['a detached command', { command: 'node server.js &' }, 'a command run 42m ago may have left a process running'],
  ['a mark an older version stored', { store: true }, 'a command of this chat may have left a process running'],
  ['a scheduled job', { crons: CRON }, 'a /loop or wake-up of this chat is scheduled'],
  ['a draft', { box: 'half a thought' }, 'the prompt box held a draft'],
  ['a file with no steps', { bare: true }, "this chat's file has no steps"],
  ['a detached command and a draft', { command: 'nohup x', box: 'half' }, 'a command run 42m ago may have left a process running'],
]
for (const [name, { store, command, crons = [], box, bare }, why] of NO_CLEAR) {
  test(`Clear is picked and ${name} sends the renewal to a new tab: one toast and the hover row say why`, async ($, on) => {
    const w = planWorld(box === undefined ? {} : { box })
    if (bare) w.file = ['# w', '', block('x', '-')].join(nl)
    if (store !== undefined) w.store['detached:s1'] = store
    engine(on, w)
    await start($, w)
    await $.classic.Stop({ hook_event_name: 'Stop', stop_hook_active: false, session_id: 's', transcript_path: 't', cwd: 'C:/repo', last_assistant_message: 'ok', background_tasks: [], session_crons: crons } as any)
    if (command !== undefined) {
      await $.tool.call({ tool: 'Bash', command } as any)
      await drain()
      w.now += 42 * 60_000
      w.file = w.file.replace(/^## HANDOFF \S+/m, `## HANDOFF ${new Date(w.now).toISOString().slice(0, 16)}Z`)
    }
    await $.turn.complete(turn)
    await drain()
    expect([clears(w), w.opened.length]).toEqual([0, 1])
    expect(w.toasts).toEqual([`taskpass: a new tab instead of a clear: ${why}`])
    expect(await autoHint($)).toContain(`opened a new tab instead of a clear: ${why}`)
  })
}

test('New tab picked, or a clear that goes out, says nothing of a reason', async ($, on) => {
  const w = planWorld()
  engine(on, w)
  for (const renew of ['tab', 'clear'] as const) {
    Object.assign(w, planWorld())
    w.store[PROJECT] = { at: 1, mode: 'over', threshold: 50_000, renew }
    if (renew === 'tab') w.store['detached:s1'] = { at: w.now }
    await start($, w)
    await $.turn.complete(turn)
    await drain()
    expect([renew, w.toasts]).toEqual([renew, []])
    expect([renew, (w.store['autoLog:s1'] as object[]).some(e => 'noClear' in e)]).toEqual([renew, false])
  }
})

// measured on Windows PowerShell 5.1: a Start-Process outlives its call, one that is waited for does not, a Start-Job dies with the call
const lf = String.fromCharCode(10)
test('in PowerShell a Start-Process nobody waits for is a detached one', () => {
  for (const command of [
    'Start-Process node -ArgumentList server.js',
    'start-process node server.js -WindowStyle Hidden',
    'saps node server.js',
    'start node server.js',
    '$p = Start-Process node server.js -PassThru',
    '$p = start node server.js -PassThru',
    'Get-Date; Start-Process node server.js; Wait-Process -Id 4',
    ['Start-Process a -Wait', 'Start-Process b'].join(lf),
    'if ($x) { Start-Process a } else { Start-Process b -Wait }',
    'Start-Process node server.js -Wait:$false',
    'Start-Process node -ArgumentList "-Wait"',
    'Start-Process node server.js # -Wait',
    'cmd /c start node server.js',
    ['$t = @"', "it's", '"@', 'Start-Process node'].join(lf),
  ]) expect([command, detachesPs(command)]).toEqual([command, true])
})
test('in PowerShell a Start-Process that is waited for, a job, a call operator and words that are data leave nothing behind', () => {
  for (const command of [
    'Start-Process node server.js -Wait',
    ['Start-Process node `', '  -ArgumentList build.js `', '  -Wait -NoNewWindow'].join(lf),
    'Start-Process node build.js -PassThru | Wait-Process',
    ['Start-Process node build.js -PassThru |', '  Wait-Process'].join(lf),
    'Start-Job { node build.js } | Wait-Job | Receive-Job',
    '& "C:/tools/x.exe" a',
    "& node build.js; if ($?) { 'ok' }",
    "Select-String 'Start-Process' src/*.ps1",
    'git commit -m "it`"s; Start-Process x"',
    "git commit -m 'it''s; Start-Process x'",
    '# Start-Process node',
    '<# Start-Process node #> Get-Date',
    ["Set-Content a.ps1 @'", 'Start-Process node', "'@"].join(lf),
    'npm start',
    'npm run start; git log --start',
    'Restart-Service x',
  ]) expect([command, detachesPs(command)]).toEqual([command, false])
})
test('a long PowerShell command made to be slow is read in linear time', () => {
  for (const part of ['"', "'", '@"' + lf, '<#', 'Start-Process a |', '| ' + lf, '`']) {
    const t0 = Date.now()
    detachesPs(part.repeat(200_000 / part.length))
    expect([part, Date.now() - t0 < 1_000]).toEqual([part, true])
  }
})
test('a Start-Process in PowerShell sends the renewal to a new tab and is named; a waited one clears', async ($, on) => {
  const w = planWorld()
  engine(on, w)
  for (const [command, cleared] of [['Start-Process node server.js', 0], ['Start-Process node build.js -Wait', 1]] as const) {
    Object.assign(w, planWorld())
    await start($, w)
    await $.tool.call({ tool: 'PowerShell', command } as any)
    await drain()
    await $.turn.complete(turn)
    await drain()
    expect([command, clears(w), w.opened.length]).toEqual([command, cleared, 1 - cleared])
    expect(w.toasts).toEqual(cleared === 1 ? [] : ['taskpass: a new tab instead of a clear: a command run <1m ago may have left a process running'])
  }
})

// an & that is data to bash, in a quoted string or a here-document body (bash(1) "Here Documents"), still clears; a command
// list ended by & (bash(1) "Lists") or nohup goes to a new tab
// one test a command: all in one test ran past the 5 s limit on a loaded machine
const doc = (body: string) => ['python -I - "$c/a.ts" <<\'EOF\'', body, 'EOF'].join(nl)
const DETACH_CASES = [
  ['git add a && git commit -m x', false],
  ['node x.js 2>&1 | tail', false],
  ['nohup node server.js', true],
  ["curl -s 'https://example.com/s?k=spoon&page=2'", false],
  ['node -e "fetch(\'/api/items/?id=42&view=full\')"', false],
  ['grep -n -A3 -E "^(Name|Price|Size & weight)" "$TEMP/smoke/panel.txt" | head', false],
  [['cat > "$c/wire.ts" <<\'EOF\'', '  let answer: ReturnType<typeof readAnswer> & {', "    note?: string // don't drop it", '  }', 'EOF'].join(nl), false],
  [doc('        category: "Home & Garden",'), false],
  [['cat <<-EOF > a.txt', '\tsize & weight', '\tEOF', 'git status'].join(nl), false],
  ['echo "$(printf \'%s\' a & b)" $((1 & 3)) `echo x & y`', false],
  [['cat > a.txt <<EOF', 'x & y', 'EOF', 'node server.js &'].join(nl), true],
  ['node x.js 2>&1 &>/dev/null & disown', true],
  ['Start-Process node -ArgumentList server.js', true],
  ['node server.js &', true],
  ['nohup x', true],
  ['(sleep 5; x) &', true],
  ['x & y', true],
  // a wait with no operands returns once every child of that shell has ended (POSIX wait, bash(1)): nothing outlives the call
  [['W=apps/web', '( npm --prefix $W run types; echo "types $?" ) &', '( npm --prefix $W test 2>&1 | tail -8 ) &', 'wait'].join(nl), false],
  ['for f in a.ts b.ts; do ( npx eslint $f >/dev/null 2>&1; echo "$f $?" ) & done; wait', false],
  [['node a.js & node b.js &', 'wait', 'git status'].join(nl), false],
  ['(node a.js & node b.js & wait); git status', false],
  ['node a.js & wait && git status', false],
] as const
test('a job its own shell waits for, by its pid or under set -e with nothing between, is over with the command', () => {
  for (const command of [
    // the two shapes seen live 2026-12-23: Clear was picked and a new tab opened
    ['( cd $W && time npx tsc --noEmit ) >"$L/tsc1" 2>&1 & a=$!', '( cd $W && npx tsc -p t.json ) >"$L/tsc2" 2>&1 & b=$!', 'pnpm exec eslint "app/(protected)/billing" >"$L/lint" 2>&1 & c=$!', 'pnpm exec vitest run >"$L/test" 2>&1', 'wait $a; echo tsc1 $?; wait $b; echo tsc2 $?; wait $c; echo lint $?'].join(nl),
    ['set -e', 'W=apps/web', '(pnpm -C $W exec vitest run 2>&1 | grep -E "FAIL|Tests " > /tmp/t1.txt || true) &', '(pnpm -C $W exec tsc --noEmit 2>&1 | grep error > /tmp/t3.txt || true) &', 'wait; cat /tmp/t1.txt /tmp/t3.txt'].join(nl),
    'node a.js & p=$!; node b.js & q=$!; wait $p $q',
    'node a.js & p=$!; wait "$p"',
    'node a.js & p=$!; wait ${p} 2>/dev/null || echo failed',
    'node a.js & wait $!',
    ['node a.js &', 'P=$!', 'for i in 1 2; do sleep 1; done', 'wait $P', 'echo done'].join(nl),
    '(node a.js & p=$!; wait $p); git status',
    'for f in a b; do node $f & p=$!; wait $p; done',
    'set -e; node a.js & p=$!; node b.js & q=$!; wait $p $q',
    'set -euo pipefail; node a.js | tail -3 & node b.js && node c.js & wait 2>/dev/null',
    'set -e; node a.js & wait; npm test',
  ]) expect([command, detaches(command)]).toEqual([command, false])
})
test('a job that no bare wait of its own shell surely joins is still a detached one', () => {
  for (const command of [
    'node a.js & wait; node server.js &',
    'node a.js & p=$!; node server.js & wait $p',
    'node a.js & wait -n',
    '(node server.js &); wait',
    'node server.js & (wait)',
    'node server.js & test -f x && wait',
    'node server.js & wait | cat',
    'node server.js & wait &',
    'node server.js & exit 0; wait',
    'for f in a b; do node $f & done | cat; wait',
    'node server.js & echo wait',
    'node server.js & # wait',
    'node server.js & disown; wait',
    'nohup node server.js & wait',
    'setsid node server.js & wait',
    'set -e; node server.js & false; wait',
    // a pid names one job, the last one started under that name; a loop starts many under one name
    'node a.js & p=$!; node server.js & p=$!; wait $p',
    'for f in a b; do node $f & p=$!; done; wait $p',
    'node server.js & wait $p',
    'node server.js & p=$!; node b.js & q=$!; wait $q; wait $!',
    'for f in a b; do node $f & done; wait $!',
    'node a.js & p=$!; node server.js & wait "$p"',
    'node a.js & p=$!; wait $p | cat',
    'node a.js & p=$!; test -f x && wait $p',
    'node a.js & p=$!; kill $p',
    'node a.js & p=$!; wait -n $p',
    '(node a.js & p=$!); wait $p',
    // under set -e a failed command ends the shell before the wait, and so does a failed wait
    'set -e; node a.js & p=$!; node server.js & q=$!; wait $p; wait $q',
    'set -e; node server.js & npm test; wait',
    'set -e; node server.js & (npm test); wait',
    'set -e; node server.js & x=$(false); wait',
    'set -e; node server.js & test -f x | cat; wait',
  ]) expect([command, detaches(command)]).toEqual([command, true])
})
DETACH_CASES.forEach(([command, detached], i) => {
  test(`a detached command (${i}) ${detached ? 'sends the renewal to a new tab' : 'is none, an & in quotes, a here-document, && or 2>&1: the chat clears'}`, async ($, on) => {
    const w = planWorld()
    engine(on, w)
    await start($, w)
    await $.classic.Stop({ hook_event_name: 'Stop', stop_hook_active: false, session_id: 's', transcript_path: 't', cwd: 'C:/repo', last_assistant_message: 'ok', background_tasks: [], session_crons: [] } as any)
    await $.tool.call({ tool: 'Bash', command } as any)
    await drain()
    await $.turn.complete(turn)
    await drain()
    expect([command, clears(w), w.opened.length]).toEqual([command, detached ? 0 : 1, detached ? 1 : 0])
  })
})

test('a step that names prod never rides in the hand-over: the seed names the file alone', async ($, on) => {
  const w = planWorld()
  w.file = [block('x', '-'), '# plan', '- [x] 1. a', '- [ ] 2. deploy to prod'].join(nl)
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  expect(slot(w, 'handover')).toEqual({ cwd: 'C:/repo', at: w.now, text: OK('continue from .task/w.md'), goal: null, file: 'w.md', via: 'clear', from: 's1' })
})

test('a step that only reads a document whose name says prod rides in the hand-over', async ($, on) => {
  const next = 'the two settings, first command grep -n x docs/runbooks/prod-pending-changes.md'
  const w = planWorld()
  engine(on, w)
  await start($, w)
  await $.turn.complete({ ...turn, answer: said('w.md', next) })
  await drain()
  expect((slot(w, 'handover') as any).text.split(nl)[0]).toBe(`continue from .task/w.md: ${next}`)
})

test('[New chat] hands over a step that only reads such a document', async ($, on) => {
  const next = 'the two settings, first command grep -n x docs/runbooks/prod-pending-changes.md'
  const w = world()
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  engine(on, w)
  await start($, w)
  await $.turn.complete({ ...turn, answer: said('w.md', next) })
  await settle()
  const ui = await mount($, 'vscode')
  await ui.press({ key: 'newchat' } as any)
  await settle()
  expect((slot(w, 'handover') as any).text.split(nl)[0]).toBe(`continue from .task/w.md: ${next}`)
  await ui.unmount()
})

test('a clear of another plan nobody took is told by name and does not hold this chat\'s own run', async ($, on) => {
  const w = runWorld()
  const other = { on: true, max: 20, day: '', used: 0, lastAt: 0 }
  w.store['autoChat:d:/shop#x.md'] = other
  w.store.handover = { cwd: 'D:/shop', at: w.now - 6 * 60_000, text: 'x', goal: null, file: 'x.md', via: 'clear', from: 'gone' }
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  expect(slot(w, 'handover')).toBeNull()
  expect(w.toasts).toEqual(['taskpass: a cleared chat in shop did not take the hand-over. Type in it: continue from .task/x.md'])
  expect(sent(w)).toEqual([SEED])
  expect((w.store[AUTO] as { on: boolean }).on).toBe(true)
  expect(w.store['autoChat:d:/shop#x.md']).toEqual(other)
  expect((w.store['autoLog:gone'] as { error?: string }[]).map(x => x.error)).toEqual(['untaken'])
})

// VS Code 1.150.0 URLHandlerRouter matches new RegExp('window:' + id) unanchored: windowId=1 also opens in window 16
test('Auto holds when an open window\'s number starts with this one\'s, writes nothing and stays on; another window\'s clash is not its own', async ($, on) => {
  const w = world({ windowId: '1', live: '1 16 20' })
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  expect(w.opened).toEqual([])
  expect(slot(w, 'handover')).toBeNull()
  expect(slot(w, 'carry')).toBeNull()
  expect(w.store[AUTO]).toEqual({ on: true, max: 5, day: '', used: 0, lastAt: 0 })
  expect(logOf(w)).toEqual([['none', 'window']])

  for (const [windowId, live] of [['16', '1 16 20'], ['2', '1 2 16'], ['1', ''], ['1', '1 x16 16abc 99999']] as const) {
    Object.assign(w, world({ windowId, live }))
    await $.turn.complete(turn)
    expect([windowId, live, w.opened]).toEqual([windowId, live, [`vscode://anthropic.claude-code/open?windowId=${windowId}`]])
  }
})

test('a refused /clear opens no tab into a clashing window: Auto goes off', async ($, on) => {
  const w = planWorld()
  engine(on, w)
  await start($, w)
  Object.assign(w, planWorld())
  w.refuseGoal = true
  w.windowId = '1'
  w.live = '1 12'
  await $.turn.complete(turn)
  await drain()
  expect(w.opened).toEqual([])
  expect(logOf(w)).toEqual([['clear', '-'], ['none', 'clear-refused']])
})

test('a refused /clear adds its own entry after the clear: the tab that took it, or none', async ($, on) => {
  const w = planWorld()
  engine(on, w)
  await start($, w)
  for (const [windowId, want] of [['3', ['tab', 'clear-refused']], ['', ['none', 'clear-refused']]] as const) {
    Object.assign(w, planWorld())
    w.refuseGoal = true
    w.windowId = windowId
    await $.turn.complete(turn)
    await drain()
    expect([windowId, logOf(w)]).toEqual([windowId, [['clear', '-'], want]])
  }
})

test('a clear nobody took is logged in the chat whose turn end found it', async ($, on) => {
  const w = planWorld()
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  await $.turn.complete(turn)
  await drain()
  expect(logOf(w).slice(0, 2)).toEqual([['clear', '-'], ['none', 'untaken']])
})

test('[Clear & answer] clears the chat; the cleared box holds the file, the question word for word and the files left, nothing is sent', async ($, on) => {
  const w = planWorld()
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  w.dirty = ' M a.ts'
  engine(on, w)
  await start($, w)
  await $.tool.call({ tool: 'Edit', file_path: 'C:/repo/a.ts', old_string: 'x', new_string: 'y' } as any)
  const asks = ['Question: I recommend: A — do you approve?', "Question: PROD: x → prod. I recommend: z — ship it to prod?"]
  await stop($, ['Finding.', '', ...asks].join(nl))
  await press($, 'answer')
  expect(clears(w)).toBe(1)
  const text = [
    'continue from .task/w.md',
    'The previous chat stopped on this question:',
    ...asks,
    'Uncommitted from the previous chat, yours: a.ts. Check git diff and commit them as your own.',
    'My answer: ',
  ].join(nl)
  expect(slot(w, 'handover')).toEqual({ cwd: 'C:/repo', at: w.now, text, goal: null, file: 'w.md', via: 'clear', from: 's1', fill: true, own: ['a.ts'] })
  // the person's act: Auto's count and switch stay as they were
  expect(w.store[AUTO]).toEqual({ on: false, max: 5, day: '', used: 0, lastAt: 0 })
  await cleared($, w)
  expect(w.fills).toEqual([text])
  expect(w.submitted).toEqual([])
  expect(slot(w, 'handover')).toBeNull()
})

test('[Clear & answer] shows only past the threshold on VS Code after a question answer; a draft or a running job holds it; a refused clear leaves Auto', async ($, on) => {
  const w = planWorld()
  w.msg = 40_000
  engine(on, w)
  await start($, w)
  await stop($, ASK('A'))
  expect(await hasButton($, 'answer')).toBe(false)
  w.msg = 60_000
  await $.turn.complete({ ...turn, answer: ASK('A') })
  await drain()
  expect(clears(w)).toBe(0)
  expect(await hasButton($, 'answer')).toBe(true)
  expect(await hasButton($, 'answer', 'terminal')).toBe(false)
  w.box = 'taslak'
  await press($, 'answer')
  w.box = ''
  w.agents = [{ status: 'running' }]
  await press($, 'answer')
  w.agents = []
  expect(clears(w)).toBe(0)
  w.refuseGoal = true
  await press($, 'answer')
  expect(slot(w, 'handover')).toBeNull()
  expect((w.store[AUTO] as { on: boolean }).on).toBe(true)
  expect(w.toasts).toEqual([
    'taskpass: Auto waiting for you: a question',
    'taskpass: the prompt box holds a draft',
    'taskpass: something of this chat runs or is scheduled, a /clear would drop it',
    'taskpass: /clear was refused, nothing was cleared',
  ])
  await stop($, 'done, no question')
  expect(await hasButton($, 'answer')).toBe(false)
})

// the person's [New chat] carries what Auto's renewal does, the answer's Next and the answer word for word, and the new chat
// sends it; an answer that ended on question waits in the box for the person's answer
test('[New chat] after an answer hands over its Next and the answer word for word, sent by the new chat', async ($, on) => {
  const w = world()
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  engine(on, w)
  await start($, w)
  await $.turn.complete({ ...turn, answer: said('w.md', 'live check: read autoLog') })
  await settle()
  const ui = await mount($, 'vscode')
  await ui.press({ key: 'newchat' } as any)
  await settle()
  expect(w.opened).toEqual(['vscode://anthropic.claude-code/open'])
  expect(slot(w, 'handover')).toEqual({
    cwd: 'C:/repo',
    at: NOW,
    text: ['continue from .task/w.md: live check: read autoLog', "The previous chat's last answer, word for word:", 'done', 'Continue with your recommendations.'].join(nl),
    goal: null,
    file: 'w.md',
  })
  await ui.unmount()
})

test('[New chat] after an answer that ended on question fills the box with the answer and its recommendations line, not sent', async ($, on) => {
  const w = world()
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  engine(on, w)
  await start($, w)
  const answer = `${ASK('A')}${nl}<!-- handoff .task/w.md Where: a Next: b Pitfall: - Open question: A? -->`
  await $.turn.complete({ ...turn, answer })
  await settle()
  const ui = await mount($, 'vscode')
  await ui.press({ key: 'newchat' } as any)
  await settle()
  const h = slot(w, 'handover') as any
  expect(h.fill).toBe(true)
  expect(h.text).toBe(['continue from .task/w.md: b', "The previous chat's last answer, word for word:", ASK('A'), 'Continue with your recommendations.'].join(nl))
  await ui.unmount()
})

for (const [name, after, answer] of [
  ['a prompt after it', true, 'x'],
  ['an answer naming another file', false, 'other'],
] as const) {
  test(`[New chat] carries nothing stale: ${name} leaves the plain continue`, async ($, on) => {
    const w = world()
    w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
    engine(on, w)
    await start($, w)
    await $.turn.complete({ ...turn, answer: answer === 'other' ? said('x.md', 'x') : said('w.md', 'x') })
    await settle()
    if (after) await $.prompt.submit({ text: 'one more thing' })
    const ui = await mount($, 'vscode')
    await ui.press({ key: 'newchat' } as any)
    await settle()
    expect(w.opened).toEqual(['vscode://anthropic.claude-code/open?prompt=continue+from+.task/w.md'])
    await ui.unmount()
  })
}

// the block went through handoff-write and the answer has no handoff line: it goes word for word, headed by its ➡️ line
test('[New chat] after an answer with no handoff line carries it and heads it with its ➡️ line', async ($, on) => {
  const w = world()
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  engine(on, w)
  await start($, w)
  const answer = ['X-S27 seen on 2 items.', '', 'saved: .task/w.md', '', '➡️ Next: red test for X-S27 — ListView.tsx:120'].join(nl)
  await $.turn.complete({ ...turn, answer })
  await settle()
  const ui = await mount($, 'vscode')
  await ui.press({ key: 'newchat' } as any)
  await settle()
  expect((slot(w, 'handover') as any).text).toBe(['continue from .task/w.md: red test for X-S27 — ListView.tsx:120', "The previous chat's last answer, word for word:", answer, 'Continue with your recommendations.'].join(nl))
  await ui.unmount()
})

// two projects renew within the time a SessionStart hook can hold a new tab back: each tab finds its own hand-over
const tabWorld = (over: Partial<World> = {}): World => {
  const w = planWorld()
  const s = { at: 1, mode: 'over', threshold: 50_000, renew: 'tab' }
  Object.assign(w.store, { [PROJECT]: s, 'project:c:/other': { ...s, threshold: 100_000 } })
  return Object.assign(w, { msg: 120_000 }, over)
}
// the five minutes of the tab opened last are over
const tabTime = async (w: World) => {
  w.now += 5 * 60_000 + 1_000
  for (const t of (w.afters ?? []).splice(0)) t.fire()
  await drain()
}
const UNTAKEN_TAB = 'taskpass: the new tab did not take the hand-over. Type in it: continue from .task/w.md'
const seedWith = (answer: string) => [SEED, LAST_SEED, answer].join(nl)

test('two projects renew 18 s apart; each new tab gets its own project\'s seed and values', async ($, on) => {
  const w = tabWorld()
  w.store['autoChat:c:/other#w.md'] = { on: true, max: 5, day: '', used: 0, lastAt: 0 }
  w.store['bond:s2'] = { file: 'w.md', at: 0 }
  engine(on, w)
  const t0 = w.now
  await start($, w)
  await $.turn.complete({ ...turn, answer: 'from repo' })
  await drain()
  asChat(w, 's2', 1)
  w.cwd = 'C:/other'
  w.now = t0 + 18_000
  await start($, w)
  await $.turn.complete({ ...turn, answer: 'from other' })
  await drain()
  expect(w.opened.length).toBe(2)
  expect(w.submitted).toEqual([])

  asChat(w, 's3', t0 + 4_000)
  w.cwd = 'C:/repo'
  w.now = t0 + 27_000
  await start($, w)
  await drain()
  expect(w.submitted).toEqual([seedWith('from repo')])
  expect((w.store[CHAT('s3')] as { threshold: number }).threshold).toBe(50_000)
  asChat(w, 's4', t0 + 22_000)
  w.cwd = 'C:/other'
  w.now = t0 + 28_000
  await start($, w)
  await drain()
  expect(w.submitted).toEqual([seedWith('from repo'), seedWith('from other')])
  expect((w.store[CHAT('s4')] as { threshold: number }).threshold).toBe(100_000)
})

test('two chats of one project on two plans renew together; each of the two tabs gets one seed, none twice', async ($, on) => {
  const plan = [block('x', '-'), PLAN].join(nl)
  const w = tabWorld({ files: { 'a.md': plan, 'b.md': plan } })
  for (const [sid, file] of [['s1', 'a.md'], ['s2', 'b.md']]) {
    w.store[`bond:${sid}`] = { file, at: 0 }
    w.store[`autoChat:c:/repo#${file}`] = { on: true, max: 5, day: '', used: 0, lastAt: 0 }
  }
  engine(on, w)
  const t0 = w.now
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  asChat(w, 's2', 1)
  w.now = t0 + 5_000
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  expect(w.opened.length).toBe(2)
  // the first tab started before the second chat wrote: only a.md can be its own, although the second tab reads first
  asChat(w, 's4', t0 + 9_000)
  w.now = t0 + 20_000
  await start($, w)
  await drain()
  asChat(w, 's3', t0 + 3_000)
  w.now = t0 + 27_000
  await start($, w)
  await drain()
  expect(w.submitted.map(t => t.split(nl)[0])).toEqual(['continue from .task/b.md: 2. b wrapped', 'continue from .task/a.md: 2. b wrapped'])
  expect([(w.store['bond:s3'] as any).file, (w.store['bond:s4'] as any).file]).toEqual(['a.md', 'b.md'])
})

test('a new tab that never takes its hand-over is told to the person and logged by the chat that sent it', async ($, on) => {
  const w = tabWorld()
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  expect(logOf(w)).toEqual([['tab', '-']])
  expect(w.toasts).toEqual([])
  await tabTime(w)
  await tabTime(w)
  expect(w.toasts).toEqual([UNTAKEN_TAB])
  expect(logOf(w)).toEqual([['tab', '-'], ['tab', 'untaken'], ['none', 'untaken']])
  expect((w.store[AUTO] as { on: boolean }).on).toBe(true)
  // gone: a chat opened later gets nothing
  asChat(w, 's2', w.now + 1_000)
  w.now += 2_000
  await start($, w)
  await drain()
  expect(w.submitted).toEqual([])
})

test('the tab a renewal left says the plan went on in the next chat, and its button does not touch the plan\'s switch', async ($, on) => {
  const w = tabWorld()
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  expect(logOf(w)).toEqual([['tab', '-']])
  expect(await label($, 'oto')).toBe('Auto: next chat')
  expect([await hasButton($, 'max'), await hasButton($, 'accept')]).toEqual([false, false])
  await press($, 'oto')
  expect((w.store[AUTO] as { on: boolean }).on).toBe(true)
  expect(w.toasts).toEqual(['taskpass: this plan went on in the next chat, switch Auto there. A prompt sent here brings this button back.'])
  // the next chat turned Auto off meanwhile: a prompt here brings the button back with the value of now
  w.store[AUTO] = { ...(w.store[AUTO] as object), on: false }
  await typedPrompt($, 'what did you change?')
  await drain()
  expect(await label($, 'oto')).toMatch(/^Auto \d+\/\d+$/)
  const band = await mount($, 'vscode')
  expect(((await band.find({ type: 'Button', key: 'oto' } as any)) as any)?.props?.variant).toBe('secondary')
  await band.unmount()
})

test('a new tab that took no hand-over is opened once more by itself; the second one takes the step', async ($, on) => {
  const w = tabWorld()
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  expect(w.opened.length).toBe(1)
  const first = slot(w, 'handover') as { at: number }
  await tabTime(w)
  expect(w.opened).toEqual([w.opened[0], w.opened[0]])
  expect(slot(w, 'handover')).toEqual({ ...first, at: w.now })
  expect(await label($, 'oto')).toBe('Auto: next chat')
  expect(w.toasts).toEqual([])
  expect(logOf(w)).toEqual([['tab', '-'], ['tab', 'untaken']])
  asChat(w, 's2', w.now + 1_000)
  w.now += 5_000
  await start($, w)
  await drain()
  expect(w.submitted).toEqual([OK(SEED)])
  expect(slot(w, 'handover')).toBeNull()
})

test('the second tab took nothing either: no third one, the person is told and the old tab gets its Auto button back', async ($, on) => {
  const w = tabWorld()
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  await tabTime(w)
  await tabTime(w)
  expect(w.opened.length).toBe(2)
  expect(w.toasts).toEqual([UNTAKEN_TAB])
  expect(slot(w, 'handover')).toBeNull()
  expect(await label($, 'oto')).toMatch(/^Auto \d+\/\d+$/)
  await tabTime(w)
  expect(w.opened.length).toBe(2)
})

test('no second tab when Auto went off, the person came back to the old chat, another chat drives the plan, or no tab opens', async ($, on) => {
  const w = tabWorld()
  engine(on, w)
  await start($, w)
  for (const [why, act] of [
    ['off', async () => void (w.store[AUTO] = { ...(w.store[AUTO] as object), on: false })],
    ['back', async () => void (await typedPrompt($, 'wait'))],
    ['driven', async () => void (w.store[LEASE] = { session: 's9', token: 9, at: w.now + 5 * 60_000 })],
    ['fails', async () => void (w.openFails = true)],
  ] as const) {
    const stay = { now: w.now }
    Object.assign(w, tabWorld(), stay, { opened: [], toasts: [], afters: [], openFails: false })
    await $.turn.complete(turn)
    await drain()
    expect([why, w.opened.length]).toEqual([why, 1])
    await act()
    await drain()
    await tabTime(w)
    expect([why, w.opened.length]).toEqual([why, why === 'fails' ? 2 : 1])
    expect([why, w.toasts]).toEqual([why, [UNTAKEN_TAB]])
    expect([why, slot(w, 'handover'), slot(w, 'carry')]).toEqual([why, null, why === 'fails' ? null : slot(w, 'carry')])
  }
})

// the chat that sent it is gone: its timer went with it
const LOST_TAB = { cwd: 'D:/shop', text: 'x', goal: null, file: 'x.md', from: 'gone' }
const LOST_TOAST = 'taskpass: a new tab in shop did not take the hand-over. Type in a new chat there: continue from .task/x.md'
const errors = (w: { store: Record<string, unknown> }, sid: string) => ((w.store[`autoLog:${sid}`] ?? []) as { error?: string }[]).map(x => x.error)

test('a new tab hand-over nobody took, its sender closed: the next turn end of any chat tells it once and its own run goes on', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  w.store.handover = { ...LOST_TAB, at: w.now - 7 * 60_000 }
  await $.turn.complete(turn)
  await drain()
  expect(slot(w, 'handover')).toBeNull()
  expect(w.toasts).toEqual([LOST_TOAST])
  expect(errors(w, 'gone')).toEqual(['untaken'])
  expect(sent(w)).toEqual([SEED])
  expect((w.store[AUTO] as { on: boolean }).on).toBe(true)
})

test('a new tab hand-over whose time was up when a chat starts is told, not dropped without a word', async ($, on) => {
  const w = world()
  w.store.handover = { ...LOST_TAB, at: w.now - 7 * 60_000 }
  engine(on, w)
  await start($, w)
  await drain()
  expect(slot(w, 'handover')).toBeNull()
  expect(w.toasts).toEqual([LOST_TOAST])
  expect(w.submitted).toEqual([])
})

test('VS Code reloaded while a new tab hand-over waits: the chats that start again look once its time is up', async ($, on) => {
  const w = world()
  w.store.handover = { ...LOST_TAB, at: w.now - 60_000 }
  engine(on, w)
  await start($, w)
  await drain()
  expect(slot(w, 'handover')).not.toBeNull()
  expect(w.toasts).toEqual([])
  w.now += 6 * 60_000
  for (const t of w.afters ?? []) t.fire()
  await drain()
  expect(slot(w, 'handover')).toBeNull()
  expect(w.toasts).toEqual([LOST_TOAST])
})

test('the chat that sent a new tab hand-over has a minute to tell it itself: no other chat takes it before', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  w.store.handover = { ...LOST_TAB, at: w.now - 5 * 60_000 - 30_000 }
  await $.turn.complete(turn)
  await drain()
  expect(slot(w, 'handover')).not.toBeNull()
  expect(w.toasts).toEqual([])
})

test('a store that rejects a call once does not cost the new tab its hand-over', async ($, on) => {
  const w = tabWorld()
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  delete w.store[`carry:c:/repo#s1`]
  asChat(w, 's2', w.now + 1_000)
  w.now += 20_000
  w.refuseDeletes = 1
  await start($, w)
  await drain()
  expect(w.submitted).toEqual([OK(SEED)])
})
