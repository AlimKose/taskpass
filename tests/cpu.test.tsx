// The CPU of each chat on its row: switched by the person's word, one look at the processes for all chats of the machine.
import { expect, test } from 'claude-code/testing'
import { cleared, drain, engine, mount, runWorld, settle, start, turn } from './world.ts'
import type { World } from './world.ts'

const run = (on: any, w: World) => engine(on, w)
const type = async ($: any, args: string, kind = 'composer') => {
  await $.command.run({ command: 'taskpass', args, origin: { kind } } as any)
  await settle()
  await drain()
}
const last = (w: World) => w.toasts[w.toasts.length - 1] ?? ''
// each chat has a timer, one of them runs the script
const T0 = 1_790_000_000_000
const OLD = T0 - 3_600_000
// two chats of two projects on 10 cores: s1 is process 100 with 101 below it, s2 is 200. 101 has the parent it was started by, 300 none
const machine = (one: number, below: number, two: number) => ({
  cores: 10,
  procs: [[8, 1, OLD - 9_000, 999_999, 50], [100, 8, OLD, one, 2_048], [101, 100, OLD + 5, below, 1_024], [200, 8, OLD, two, 4_096], [300, 100, OLD - 5, 777_777, 9]],
  chats: [[100, OLD, 's1'], [200, OLD, 's2']] as [number, number, string][],
})
const cpuWorld = (over: Partial<World> = {}) => runWorld({ now: T0, cpu: machine(1_000, 0, 1_000), ...over })
const later = async (w: World, ms: number) => {
  w.now += ms
  const due = w.everys ?? []
  w.everys = []
  for (const t of due) t.fire()
  await drain()
}
const cpuOf = async ($: any): Promise<string | null> => {
  const row = await mount($, 'vscode')
  const tip = await row.find({ type: 'Box', key: 'tip-cpu' } as any)
  await row.unmount()
  return tip === undefined ? null : String(tip.text)
}
const endTurn = async ($: any) => {
  await $.turn.complete({ ...turn, answer: 'Done.' })
  await drain()
}

test('cpu: off by default, and then no timer runs and no process starts', async ($, on) => {
  const w = cpuWorld()
  run(on, w)
  await start($, w)
  await endTurn($)
  expect([await cpuOf($), w.looked ?? 0, (w.everys ?? []).length, w.store.cpu]).toEqual([null, 0, 0, undefined])
})

test('cpu on: no figure at the first look, then the share of the whole machine of the chat and all it started', async ($, on) => {
  const w = cpuWorld()
  run(on, w)
  await start($, w)
  await type($, 'cpu on')
  expect(last(w)).toBe('taskpass: cpu is on for every open chat, the first figure comes in 30 seconds')
  expect([await cpuOf($), w.looked]).toEqual(['cpu -', 1])
  // 6 s + 3 s of CPU in 30 s on 10 cores
  w.cpu = machine(7_000, 3_000, 1_000)
  await later(w, 30_000)
  expect([await cpuOf($), w.looked]).toEqual(['cpu 3.0%', 2])
  // twice the same word keeps the look
  await type($, 'cpu on')
  expect([await cpuOf($), w.looked]).toEqual(['cpu 3.0%', 2])
})

test('cpu: one look serves two chats of two projects, the second one reads its own figure and starts nothing', async ($, on) => {
  const w = cpuWorld()
  run(on, w)
  await start($, w)
  await type($, 'cpu on')
  w.cpu = machine(7_000, 3_000, 61_000)
  await later(w, 30_000)
  expect(w.looked).toBe(2)
  w.session = 's2'
  w.cwd = 'C:/other'
  await later(w, 5_000)
  expect([await cpuOf($), w.looked]).toEqual(['cpu 20%', 2])
})

test('cpu: a chat that loses the claim to another one starts no process', async ($, on) => {
  const w = cpuWorld()
  run(on, w)
  await start($, w)
  await type($, 'cpu on')
  let go = () => {}
  w.storeGate = { op: 'set', key: 'cpu', until: new Promise<void>(r => (go = r)) }
  await later(w, 30_000)
  w.store.cpu = { ...(w.store.cpu as object), at: w.now }
  go()
  await drain()
  expect(w.looked).toBe(1)
})

test('cpu: a look that fails or cannot be read is a dash, never 0, and the other chats do not try again at once', async ($, on) => {
  const w = cpuWorld()
  run(on, w)
  await start($, w)
  await type($, 'cpu on')
  w.cpu = machine(7_000, 3_000, 1_000)
  await later(w, 30_000)
  const good = `cpu ${w.now} 10`
  let n = 2
  for (const bad of [undefined, '', 'looked', `${good}\nlooked`, `${good}\np 100 8 x 1 1\nlooked`, `${good}\np 100 8 ${OLD} 1 1\nc 100 ${OLD} s1`, `cpu ${w.now} 0\np 100 8 ${OLD} 1 1\nc 100 ${OLD} s1\nlooked`]) {
    w.cpu = bad
    await later(w, 30_000)
    expect([bad, await cpuOf($), w.looked]).toEqual([bad, 'cpu -', ++n])
    await later(w, 5_000)
    expect([bad, await cpuOf($), w.looked]).toEqual([bad, 'cpu -', n])
  }
})

test('cpu: a chat that is idle reads <0.1%, and one with no session file, an old one or a gap of 90 s has a dash', async ($, on) => {
  const w = cpuWorld()
  run(on, w)
  await start($, w)
  await type($, 'cpu on')
  await later(w, 30_000)
  expect(await cpuOf($)).toBe('cpu <0.1%')
  w.cpu = { ...machine(1_000, 0, 1_000), chats: [[200, OLD, 's2']] }
  await later(w, 30_000)
  expect(await cpuOf($)).toBe('cpu -')
  // back again: what it took meanwhile is not known
  w.cpu = machine(9_000, 0, 1_000)
  await later(w, 30_000)
  expect(await cpuOf($)).toBe('cpu -')
  await later(w, 30_000)
  expect(await cpuOf($)).toBe('cpu <0.1%')
  // the file of a chat that is gone, its number taken by another process
  w.cpu = { ...machine(1_000, 0, 1_000), chats: [[100, OLD - 60_000, 's1']] }
  await later(w, 30_000)
  expect(await cpuOf($)).toBe('cpu -')
  w.cpu = machine(1_000, 0, 1_000)
  await later(w, 30_000)
  await later(w, 91_000)
  expect(await cpuOf($)).toBe('cpu -')
})

test('cpu: a process that started since the look before counts whole, a pid that was given again is a new one', async ($, on) => {
  const w = cpuWorld()
  run(on, w)
  await start($, w)
  await type($, 'cpu on')
  const m = machine(1_000, 0, 1_000)
  w.cpu = { ...m, procs: [...m.procs.filter(p => p[0] !== 101), [101, 100, T0 + 1_000, 6_000, 1], [102, 101, T0 + 2_000, 3_000, 1]] }
  await later(w, 30_000)
  expect(await cpuOf($)).toBe('cpu 3.0%')
})

test('cpu: the colour warns at 25 % in three looks in a row, and is red at 50 %', async ($, on) => {
  const w = cpuWorld()
  run(on, w)
  await start($, w)
  await type($, 'cpu on')
  const color = async () => {
    const row = await mount($, 'vscode')
    const all = (await row.findAll({ type: 'Text' } as any)) as any[]
    await row.unmount()
    return all.find(t => /^cpu /.test(String(t.text)))?.props.color
  }
  let ms = 1_000
  const look = async (pct: number) => {
    ms += pct * 3_000
    w.cpu = machine(ms, 0, 1_000)
    await later(w, 30_000)
    return color()
  }
  const seen = []
  for (const pct of [30, 30, 30, 60, 60, 60, 10]) seen.push(await look(pct))
  expect(seen).toEqual([undefined, undefined, 'warning', 'warning', 'warning', 'error', undefined])
})

test('cpu off: the figure goes, a look in flight brings nothing back, and the timers end, in the other chats too', async ($, on) => {
  const w = cpuWorld()
  run(on, w)
  await start($, w)
  await type($, 'cpu on')
  await type($, 'cpu off')
  expect([last(w), await cpuOf($), w.store.cpu]).toEqual(['taskpass: cpu is off', null, { on: false }])
  await later(w, 30_000)
  await later(w, 30_000)
  expect([w.looked, w.everys]).toEqual([1, []])
  // switched on in another chat: read at the end of a turn
  w.store.cpu = { on: true, at: 0, look: null }
  await endTurn($)
  expect([await cpuOf($), w.looked]).toEqual(['cpu -', 2])
  // and off there: this chat's timer sees it and ends
  w.store.cpu = { on: false }
  await later(w, 30_000)
  expect([await cpuOf($), w.looked, w.everys]).toEqual([null, 2, []])
})

test('cpu: a stored record out of its bounds is off or no look, never a figure', async ($, on) => {
  const w = cpuWorld()
  run(on, w)
  await start($, w)
  for (const bad of [null, 1, 'on', [], {}, { on: 'yes' }]) {
    w.store.cpu = bad
    await endTurn($)
    expect([JSON.stringify(bad), await cpuOf($), w.looked ?? 0]).toEqual([JSON.stringify(bad), null, 0])
  }
  w.store.cpu = { on: true, at: T0, look: { at: T0, procs: [], chats: { s1: { pct: 400, mb: 1, n: 1, warm: 0, hot: 0 } } } }
  await endTurn($)
  expect([await cpuOf($), w.looked ?? 0]).toEqual(['cpu -', 0])
})

test('cpu on a system that is not Windows says so and stores nothing; from a plugin it does nothing', async ($, on) => {
  const w = cpuWorld({ platform: 'macos' })
  run(on, w)
  await start($, w)
  await type($, 'cpu on', 'plugin')
  expect(w.toasts).toEqual([])
  await type($, 'cpu on')
  expect([last(w), w.store.cpu, w.looked ?? 0]).toEqual(['taskpass: the CPU figure works on Windows only, and this is macOS', undefined, 0])
})

test('cpu in the line of a terminal: right after the context figure, before what runs, and the first to go when there is no room', async ($, on) => {
  const w = cpuWorld()
  run(on, w)
  await start($, w)
  await type($, 'cpu on')
  w.cpu = machine(7_000, 3_000, 1_000)
  await later(w, 30_000)
  const at = async (floatColumns: number) => {
    const ui = await $.ui.mount({ plugin: 'taskpass', surface: 'terminal', component: 'BesidePrompt', viewport: { columns: floatColumns, rows: 30, isFullscreen: true }, props: { maxColumns: 0, floatRows: 10, floatColumns, isWorking: false } } as any)
    const line = ((await ui.find({ type: 'Client' } as any))?.props as any)?.props?.line ?? []
    await ui.unmount()
    return line.map((s: { t: string }) => s.t).join('')
  }
  expect(await at(80)).toMatch(/ 40k\/150k cpu 3\.0%$/)
  w.agents = [{ id: 'a0', status: 'running' }, { id: 'a1', status: 'running' }]
  await endTurn($)
  const wide = await at(80)
  expect(wide).toMatch(/ 40k\/150k cpu 3\.0% 2█$/)
  // three cells of the window stay free
  expect(await at(wide.length + 3)).toBe(wide)
  expect(await at(wide.length + 2)).toMatch(/ 40k\/150k 2█$/)
})

test('cpu in the row of VS Code: right after the conversation figure, before the age of the handoff', async ($, on) => {
  const w = cpuWorld()
  run(on, w)
  await start($, w)
  await type($, 'cpu on')
  const row = await mount($, 'vscode')
  const text = String((await row.find({ type: 'Box', key: 'row-now' } as any))?.text).replace(/\s+/g, ' ')
  await row.unmount()
  expect(text).toMatch(/c 90k · m 40k · cpu - · h /)
})

test('cpu: after a /clear the figure goes on under the new session id, with one timer', async ($, on) => {
  const w = cpuWorld()
  on('session.end', () => ({ sessionId: 's1' }))
  run(on, w)
  await start($, w)
  await type($, 'cpu on')
  await $.session.end({ reason: 'clear' } as any)
  await later(w, 0)
  expect(w.everys).toEqual([])
  await cleared($, w)
  expect([await cpuOf($), w.everys?.length]).toEqual(['cpu -', 1])
  w.cpu = { ...machine(7_000, 3_000, 1_000), chats: [[100, OLD, 's2']] }
  await later(w, 30_000)
  expect([await cpuOf($), w.looked, w.everys?.length]).toEqual(['cpu 3.0%', 2, 1])
})

// a look took 5.5 to 9.7 s with the machine at 100 % (2026-12-29): the figure is wanted most right then
test('cpu: a look on a loaded machine has 20 s, less than the time to the next one', async ($, on) => {
  const w = cpuWorld()
  run(on, w)
  await start($, w)
  await type($, 'cpu on')
  expect(w.lookMs).toBe(20_000)
})
