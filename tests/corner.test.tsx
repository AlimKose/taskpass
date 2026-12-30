// The right corner of the status row under the prompt of a terminal: what it says, what a click in it does, and where it is drawn.
import { expect, test } from 'claude-code/testing'
import { AUTO, DAY, drain, engine, label, mount, nl, notify, planWorld, runWorld, settle, start, turn, unbound, world, goOn } from './world.ts'

const corner = ($: any, floatColumns = 80, surface = 'terminal', isWorking = false) =>
  $.ui.mount({ plugin: 'taskpass', surface, component: 'BesidePrompt', viewport: { columns: floatColumns, rows: 30, isFullscreen: true }, props: { maxColumns: 0, floatRows: 10, floatColumns, isWorking } } as any)
type Line = { t: string; id?: string; color?: string; bold?: true }[]
const line = async (ui: any): Promise<Line> => ((await ui.find({ type: 'Client' } as any))?.props.props?.line ?? []) as Line
const text = async (ui: any) => (await line(ui)).map(s => s.t).join('')
const part = async (ui: any, id: string) => (await line(ui)).find(s => s.id === id)
// presses the part of that id where it stands
const click = async (ui: any, id: string) => {
  const all = await line(ui)
  const at = all.findIndex(s => s.id === id)
  expect([id, at >= 0]).toEqual([id, true])
  await ui.pointer({ type: 'down', x: all.slice(0, at).reduce((n, s) => n + s.t.length, 0), y: 0, button: 'left' })
  await settle()
}
const opened = (on: any) => {
  const ids: string[] = []
  on('ui.open', (_: unknown, e: { id: string }) => {
    ids.push(e.id)
    return { value: undefined }
  })
  return ids
}
// n subagents at work, as the engine lists them; taskpass reads the list at a turn end
const work = async ($: any, w: any, n: number) => {
  w.agents = Array.from({ length: n }, (_, i) => ({ id: `a${i}`, status: 'running' }))
  await $.turn.complete({ ...turn, answer: goOn('done') })
  await settle()
}
const ASKS = '❓ [person] Which one? Suggestion: a, because b.'
// a plan as long as a real sweep: 106 of its 125 steps are done
const sweep = ['# w', '', ...Array.from({ length: 125 }, (_, i) => `- [${i < 106 ? 'x' : ' '}] ${i + 1}. a`), ''].join('\n')

test('one line: the steps, Auto with its limit, the conversation against the threshold and what runs', async ($, on) => {
  const w = runWorld({ file: sweep })
  engine(on, w)
  await start($, w)
  const ui = await corner($)
  expect(await text(ui)).toBe('106/125 AUTO 0/5 40k/150k')
  await work($, w, 3)
  expect(await text(ui)).toMatch(/^106\/125 AUTO \d\/5 40k\/150k 3█$/)
  await work($, w, 120)
  expect(await text(ui)).toMatch(/ 99\+█$/)
  await work($, w, 0)
  expect(await text(ui)).toMatch(/ 40k\/150k$/)
  await ui.unmount()
})

test('the line floats over the status row: one row high, its end one cell from the edge, and no width taken from the prompt', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  const ui = await corner($)
  const width = (await text(ui)).length
  const at = ((await ui.findAll({ type: 'Box' } as any)) as any[]).find(b => b.props.position === 'absolute')
  expect([at?.props.left, at?.props.bottom, at?.props.width]).toEqual([-width - 1, 1, width])
  const view = await ui.find({ type: 'Client' } as any)
  // without a height of its own no click reaches it (measured on 2.1.357)
  expect([view?.props.width, view?.props.height]).toEqual([width, 1])
  await ui.unmount()
})

// Ali 2026-12-30: one number before the limit, all Auto did for the plan in the last 24 hours
test('beside AUTO: one number against the limit, what Auto did in the last 24 hours; steps sent in a row are no count of their own', async ($, on) => {
  const w = runWorld({ file: sweep })
  w.store[AUTO] = { on: true, max: 50, day: DAY, used: 2, lastAt: 0, acts: [[Math.floor(w.now / 3_600_000), 23]] }
  engine(on, w)
  await start($, w)
  const ui = await corner($)
  expect(await text(ui)).toBe('106/125 AUTO 23/50 40k/150k')
  const run = Object.keys(w.store).find(k => k.startsWith('run:')) ?? 'run:c:/repo/.task#w.md'
  w.store[run] = { sent: 7, same: 0, open: 19, why: null }
  await $.turn.complete({ ...turn, answer: goOn(ASKS) })
  await settle()
  expect((await part(ui, 'max'))?.t).toBe(' 23/50')
  // the answer frees the run: the step it sends counts at once
  await $.turn.complete({ ...turn, answer: goOn('done') })
  await settle()
  expect(w.submitted.length).toBe(1)
  expect((await part(ui, 'max'))?.t).toBe(' 24/50')
  await ui.unmount()
})

// Ali 2026-12-24: a bare number at the end of the row did not say that the chat works and that he has to wait
test('while work runs the row ends in a red count with a block cursor; both go with the work', async ($, on) => {
  const w = runWorld({ file: sweep })
  engine(on, w)
  let n = 0
  w.tool = () => ({ result: { backgroundTaskId: `b${++n}` } })
  await start($, w)
  const ui = await corner($)
  await $.tool.call({ tool: 'Bash', command: 'node sweep.mjs', run_in_background: true } as any)
  await settle()
  expect((await line(ui)).at(-1)).toEqual({ t: '1█', id: 'busy', color: 'error', bold: true })
  await $.tool.call({ tool: 'Bash', command: 'node other.mjs', run_in_background: true } as any)
  await settle()
  expect((await line(ui)).at(-1)).toEqual({ t: '2█', id: 'busy', color: 'error', bold: true })
  for (const id of ['b1', 'b2']) await notify($, id)
  await settle()
  expect((await line(ui)).at(-1)?.id).toBe('step')
})

// the notifications below have the form of 2.1.358, measured 2026-12-27: the count fell to 0 at each of them until the turn's end
const counted = async (ui: any) => (await part(ui, 'busy'))?.t ?? null
const note = async ($: any, id: string, rest: string) => {
  await $.prompt.submit({ text: `<task-notification>${nl}<task-id>${id}</task-id>${nl}${rest}${nl}</task-notification>`, origin: { kind: 'task-notification' } } as any)
  await settle()
}
test('an event of a monitor leaves it in the count, also one that talks of a status; its end takes it out', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  w.tool = () => ({ result: { taskId: 'm1', timeoutMs: 60_000, persistent: false } })
  await start($, w)
  const ui = await corner($)
  await $.tool.call({ tool: 'Monitor', command: 'tail -f log', description: 'Log' } as any)
  await note($, 'm1', '<summary>Monitor event: "Log"</summary><event>tick 1</event>')
  expect(await counted(ui)).toBe('1█')
  await note($, 'm1', '<summary>Monitor event: "Log"</summary><event><status>completed</status></event>')
  expect(await counted(ui)).toBe('1█')
  await note($, 'm1', '<status>completed</status><summary>Monitor "Log" stream ended</summary>')
  expect(await counted(ui)).toBeNull()
})

test('an agent that waits for a command of its own stays in the count, though its notification says completed', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  w.tool = () => ({ result: { status: 'async_launched', agentId: 'a1' } })
  await start($, w)
  const ui = await corner($)
  await $.tool.call({ tool: 'Agent', description: 'Look', prompt: 'x', run_in_background: true } as any)
  w.agents = [{ id: 'a1', status: 'waiting', description: 'Look' }]
  await note($, 'a1', '<status>completed</status><summary>Agent "Look" is waiting on its own background work</summary>')
  expect(await counted(ui)).toBe('1█')
  w.agents = [{ id: 'a1', status: 'completed', description: 'Look' }]
  await note($, 'a1', '<status>completed</status><summary>Agent "Look" finished</summary>')
  expect(await counted(ui)).toBeNull()
})

test('an agent woken by a message is in the count at once, one time; a message to another chat adds nothing', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  const ui = await corner($)
  w.agents = [{ id: 'a1', status: 'running', description: 'Look' }]
  w.tool = () => ({ result: { success: true, message: 'Resuming agent look', resumedAgentId: 'a1', pin: { id: 'a1', name: 'look' } } })
  await $.tool.call({ tool: 'SendMessage', to: 'look', message: 'again' } as any)
  await settle()
  expect(await counted(ui)).toBe('1█')
  w.tool = () => ({ result: { success: true, message: 'Message queued', pin: { id: 'a1', name: 'look' } } })
  await $.tool.call({ tool: 'SendMessage', to: 'look', message: 'more' } as any)
  w.tool = () => ({ result: { success: true, message: 'sent', msg_id: 'x' } })
  await $.tool.call({ tool: 'SendMessage', to: 'other-chat', message: 'hello' } as any)
  await settle()
  expect(await counted(ui)).toBe('1█')
})

test('an agent that ended leaves the count while the next turn still runs', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  const ui = await corner($)
  await work($, w, 2)
  expect(await counted(ui)).toBe('2█')
  w.agents = [{ id: 'a0', status: 'completed' }, { id: 'a1', status: 'running' }]
  await notify($, 'a0')
  await settle()
  expect(await counted(ui)).toBe('1█')
  // a list that cannot be read says nothing about the others
  w.agents = null as unknown as unknown[]
  await notify($, 'zz')
  await settle()
  expect(await counted(ui)).toBe('1█')
})

test('AUTO is green while on, a click turns it off and it says a red auto off, a click turns it on; also while a turn runs', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  for (const isWorking of [false, true]) {
    const ui = await corner($, 80, 'terminal', isWorking)
    expect(await part(ui, 'auto')).toEqual({ t: 'AUTO', id: 'auto', color: 'success', bold: true })
    expect((await part(ui, 'max'))?.color).toBe('success')
    await click(ui, 'auto')
    expect((w.store[AUTO] as { on: boolean }).on).toBe(false)
    expect(await part(ui, 'auto')).toEqual({ t: 'auto off', id: 'auto', color: 'error' })
    expect(await part(ui, 'max')).toBeUndefined()
    await click(ui, 'auto')
    expect((w.store[AUTO] as { on: boolean }).on).toBe(true)
    // while a turn runs the plan check a press starts comes first
    expect([(await part(ui, 'auto'))?.t, (await part(ui, 'auto'))?.color]).toEqual([isWorking ? 'check after turn' : 'AUTO', 'success'])
    await ui.unmount()
  }
})

test('the number beside AUTO is the limit: 10 at first, a click takes 25, 50, 100, then 5 and 10 again, and Auto stays on', async ($, on) => {
  const w = runWorld()
  delete w.store[AUTO]
  engine(on, w)
  await start($, w)
  const ui = await corner($, 80, 'terminal', true)
  await click(ui, 'auto')
  await $.turn.complete({ ...turn, answer: goOn(ASKS) })
  await settle()
  const seen: (string | undefined)[] = []
  for (let i = 0; i < 6; i++) {
    seen.push((await part(ui, 'max'))?.t)
    await click(ui, 'max')
  }
  expect(seen).toEqual([10, 25, 50, 100, 5, 10].map(n => ` 0/${n}`))
  expect(w.store[AUTO]).toMatchObject({ on: true, max: 25 })
  await ui.unmount()
})

test('the count opens the plans, the numbers step the threshold and warn past it', async ($, on) => {
  const w = runWorld()
  const ids = opened(on)
  engine(on, w)
  await start($, w)
  const ui = await corner($)
  await click(ui, 'plans')
  expect(ids).toEqual(['plans'])
  expect((await part(ui, 'step'))?.color).toBeUndefined()
  await click(ui, 'step')
  expect((await part(ui, 'step'))?.t).toBe('40k/200k')
  await ui.unmount()
})

test('while the run waits for the person the word is a yellow HOLD with its reason, and a green AUTO again after the answer', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  const ui = await corner($)
  await $.turn.complete({ ...turn, answer: goOn(ASKS) })
  await settle()
  expect(await text(ui)).toMatch(/ HOLD: question \d\/5 /)
  expect([(await part(ui, 'auto'))?.color, (await part(ui, 'max'))?.color]).toEqual(['warning', 'warning'])
  await $.turn.complete({ ...turn, answer: goOn('Good.') })
  await settle()
  expect([(await part(ui, 'auto'))?.t, (await part(ui, 'auto'))?.color]).toEqual(['AUTO', 'success'])
  await ui.unmount()
})

test('a chat that cannot clear itself over a draft says so beside the prompt, in a terminal and in VS Code', async ($, on) => {
  const w = planWorld({ surfaces: ['terminal'], box: 'my draft' })
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  const ui = await corner($)
  expect(await text(ui)).toMatch(/ HOLD: draft \d\/5 /)
  await ui.unmount()
  expect(await label($, 'oto')).toMatch(/^Hold: draft \d\/5$/)
})

// a plan whose every step waited for 4 January said "HOLD: plan" and looked stuck
test('every step on hold: the row says until when the first one waits, that its day has come, or plan when it names no day', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  const said: [string, string][] = [
    ['until 2026-11-04, 7 daily reports', 'until 4 Nov'],
    ['after 4 Nov', 'until 4 Nov'],
    ['until 2027-11-04', 'until 4 Nov 2027'],
    // the day is today, or past: the hold does not lift by itself
    ['until 2026-10-30', 'due 30 Oct'],
    ['until 2026-10-04', 'due 4 Oct'],
    ['put off on 2026-11-04', 'plan'],
    ['until a third event', 'plan'],
  ]
  for (const [reason, word] of said) {
    w.file = [`- [ ] 1. a (on hold: ${reason})`, '- [ ] 2. b (on hold: until 2026-12-24)'].join(nl)
    await $.turn.complete({ ...turn, answer: goOn('done') })
    await settle()
    const ui = await corner($)
    expect([reason, (await part(ui, 'auto'))?.t, /HOLD: (.+) \d+\/5 /.exec(await text(ui))?.[1]]).toEqual([reason, 'HOLD', word])
    await ui.unmount()
    expect([reason, /^Hold: (.+) \d+\/5$/.exec(await label($, 'oto'))?.[1]]).toEqual([reason, word])
  }
})

test('too narrow: what runs goes first, then the numbers, then the limit, then the count; the word is last', async ($, on) => {
  const w = runWorld({ file: sweep })
  engine(on, w)
  await start($, w)
  await $.turn.complete({ ...turn, answer: goOn(ASKS) })
  await settle()
  w.agents = [{ id: 'a', status: 'running' }]
  await $.turn.complete({ ...turn, answer: goOn(ASKS) })
  await settle()
  const seen: Record<number, string> = {}
  for (const columns of [100, 41, 40, 34, 18, 12, 6]) {
    const ui = await corner($, columns)
    seen[columns] = await text(ui)
    expect(seen[columns]!.length <= columns - 3).toBe(true)
    await ui.unmount()
  }
  const full = seen[100]!
  expect(full).toMatch(/^106\/125 HOLD: question \d\/5 40k\/150k 1█$/)
  expect(seen).toEqual({ 100: full, 41: full, 40: full.slice(0, -3), 34: '106/125 HOLD: question 0/5', 18: '106/125 HOLD', 12: 'HOLD', 6: '' })
})

test('a chat with no plan says so, and in Off mode the line is one word whose click turns taskpass on', async ($, on) => {
  const w = unbound({ msg: 40_000 })
  w.store['project:c:/repo'] = { mode: 'off', threshold: 150_000, renew: 'clear', at: 1 }
  engine(on, w)
  await start($, w)
  const ui = await corner($)
  expect(await text(ui)).toBe('taskpass off')
  await click(ui, 'mode')
  expect(await text(ui)).toBe('no plan auto off 40k/150k')
  await ui.unmount()
})

test('the block cursor blinks twice in two seconds, the count stands still; no blink with reduced motion or the window out of focus', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  const ui = await corner($)
  await work($, w, 2)
  const frame = async () => ((await ui.findAll({ type: 'Text', in: 'status-cursor' } as any)) as any[]).map(x => String(x.text)).find(t => /^2[█\u00a0]$/.test(t))
  const seen: (string | undefined)[] = [await frame()]
  for (let i = 0; i < 4; i++) {
    await ui.advance(500)
    seen.push(await frame())
  }
  const [lit, dark] = ['2█', '2\u00a0']
  expect(seen).toEqual([lit, dark, lit, dark, lit])
  await ui.advance(500)
  await ui.setMotionReduced(true)
  expect(await frame()).toBe(lit)
  await ui.setMotionReduced(false)
  await ui.setWindowFocused(false)
  expect(await frame()).toBe(lit)
  await work($, w, 0)
  expect(await frame()).toBeUndefined()
  await ui.unmount()
})

// a blank cell of a float lets the click fall through to what is under it: seen in a terminal, a click between auto and off did nothing
test('a space inside a part that takes clicks is drawn as a no-break space', async ($, on) => {
  const w = unbound({ msg: 40_000 })
  engine(on, w)
  await start($, w)
  const ui = await corner($)
  const drawn = ((await ui.findAll({ type: 'Text', in: 'status-cursor' } as any)) as any[]).map(x => String(x.text))
  expect(drawn).toContain('no\u00a0plan')
  expect(drawn).toContain('auto\u00a0off')
  await ui.unmount()
})

test('a message of any other shape or word does nothing', async ($, on) => {
  const w = runWorld()
  const ids = opened(on)
  engine(on, w)
  await start($, w)
  const ui = await corner($)
  const before = JSON.stringify(w.store)
  for (const data of ['auto', null, 7, { press: 'approve' }, { press: 'busy' }, { press: ['auto'] }, { press: 'constructor' }, {}]) await ui.post(data)
  await settle()
  expect([JSON.stringify(w.store), ids, w.submitted]).toEqual([before, [], []])
  await ui.unmount()
})

test('the desktop app draws no corner', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  const ui = await corner($, 80, 'desktop')
  expect(await ui.find({ type: 'Client' } as any)).toBeUndefined()
  await ui.unmount()
})

// the status row as Claude Code gets it back
const status = (on: any) => {
  const seen: (string | null)[] = []
  on('ui.render', { component: 'StatusLine' }, (_: unknown, e: any, next: any) => {
    seen.push(e.props.text)
    return next(e)
  })
  return async ($: any, own: string | null, columns = 76, isFullscreen = true): Promise<string> => {
    const row = await $.ui.mount({ plugin: 'taskpass', surface: 'terminal', component: 'StatusLine', viewport: { columns: columns + 4, rows: 30, isFullscreen }, props: { text: own, isManaged: false, isWorking: false, maxRows: 5, columns } } as any)
    await row.unmount()
    return String(seen.at(-1))
  }
}
const ESC = String.fromCharCode(27)
const bare = (t: string) => t.replace(new RegExp(`${ESC}\\[[0-9;]*m`, 'g'), '')

test('in fullscreen the status line of the person ends before the corner starts, and an empty one keeps its row', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  const row = status(on)
  await start($, w)
  const ui = await corner($)
  const width = (await text(ui)).length
  expect(await row($, 'ctx 9%')).toBe('ctx 9%')
  const cut = await row($, 'x'.repeat(90))
  expect(cut).toBe(`${'x'.repeat(76 - width - 2)}…`)
  // only the last row has the corner on it; colours stay whole and end at the cut, a wide sign counts two
  const [first, last] = (await row($, `${'y'.repeat(70)}${nl}${ESC}[31m${'好'.repeat(60)}${ESC}[0m`)).split(nl)
  expect(first).toBe('y'.repeat(70))
  expect(last!.startsWith(`${ESC}[31m好`)).toBe(true)
  expect(last!.endsWith(`…${ESC}[0m`)).toBe(true)
  expect([...bare(last!)].reduce((n, c) => n + (c === '好' ? 2 : 1), 0) <= 76 - width - 1).toBe(true)
  for (const none of [null, '']) expect(await row($, none)).toBe(' ')
  await ui.unmount()
})

test('not in fullscreen the line stands in the status row itself, in its colours, at the right', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  const row = status(on)
  await start($, w)
  await work($, w, 2)
  const got = await row($, 'ctx 9%', 76, false)
  expect(bare(got)).toMatch(/^ctx 9% +1\/3 AUTO \d\/5 40k\/150k 2█$/)
  expect(bare(got).length <= 76).toBe(true)
  expect(got).toContain(ESC + '[1;31m')
  w.now += 500
  expect(bare(await row($, null, 76, false))).toMatch(/ 2 $/)
  w.now += 500
  expect(bare(await row($, null, 76, false))).toMatch(/ 2█$/)
  expect(got).toContain(`${ESC}[1;32mAUTO${ESC}[0m`)
  expect(bare(await row($, null, 23, false)).trim()).toMatch(/^1\/3 AUTO \d\/5 40k\/150k$/)
})

test('above the prompt a terminal has nothing, in fullscreen or not, but for a handoff to save', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  const bandAt = (isFullscreen: boolean) => $.ui.mount({ plugin: 'taskpass', surface: 'terminal', component: 'AbovePrompt', viewport: { columns: 80, rows: 30, isFullscreen }, props: { hasSurvey: false, isWorking: false, maxRows: 10 } } as any)
  for (const full of [true, false]) {
    const row = await bandAt(full)
    expect(await row.find({ type: 'Button' } as any)).toBeUndefined()
    await row.unmount()
  }
})

test('past the threshold with an old block the row above has Save handoff alone', async ($, on) => {
  const w = world({ headAt: 1e15, now: 1e15 + 1 })
  engine(on, w)
  await start($, w)
  const ui = await corner($)
  const row = await mount($, 'terminal')
  expect(((await row.findAll({ type: 'Button' } as any)) as any[]).map(b => String(b.key ?? b.props.key))).toEqual(['handoff'])
  expect((await part(ui, 'step'))?.color).toBe('warning')
  await row.unmount()
  await ui.unmount()
})

test('the help pane of a terminal has the limit and Accept of the plan on top; VS Code has them on the row', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  const help = (surface: string) => $.ui.mount({ plugin: 'taskpass', surface, component: 'Pane', requestId: 'help', props: { id: 'help', title: 'taskpass help', placement: 'inline', bodyColumns: 80 } } as any)
  const term = await help('terminal')
  await term.press({ key: 'accept' } as any)
  expect((w.store[AUTO] as { accept?: boolean }).accept).toBe(true)
  const max = (w.store[AUTO] as { max: number }).max
  await term.press({ key: 'max' } as any)
  expect((w.store[AUTO] as { max: number }).max).not.toBe(max)
  await term.unmount()
  const vs = await help('vscode')
  expect(await vs.find({ type: 'Button', key: 'accept' } as any)).toBeUndefined()
  await vs.unmount()
})

// Claude Code places a window a click in the corner asks for only from 144 columns
const unplaced = (on: any) => {
  const closed: string[] = []
  on('ui.open', () => ({ value: { isPlaced: false, reason: 'needs 144 columns' } }))
  on('ui.close', (_: unknown, e: { id: string }) => {
    closed.push(e.id)
    return { value: undefined }
  })
  return closed
}

test('a window Claude Code does not place opens above the prompt, with its buttons; × or a second click closes it', async ($, on) => {
  const w = runWorld()
  const closed = unplaced(on)
  engine(on, w)
  await start($, w)
  const ui = await corner($)
  const has = async (key: string) => {
    const row = await mount($, 'terminal')
    const is = (await row.find({ type: 'Button', key } as any)) !== undefined
    await row.unmount()
    return is
  }
  expect(await has('plans-refresh')).toBe(false)
  await click(ui, 'plans')
  expect([await has('plans-refresh'), await has('band-close')]).toEqual([true, true])
  // no window is left waiting for a wider terminal
  expect(closed).toEqual(['plans'])
  await click(ui, 'plans')
  expect([await has('plans-refresh'), await has('band-close')]).toEqual([false, false])
  await click(ui, 'plans')
  const row = await mount($, 'terminal')
  await row.press({ key: 'band-close' } as any)
  await settle()
  await row.unmount()
  expect(await has('plans-refresh')).toBe(false)
  await ui.unmount()
})

test('a window that is placed has nothing above the prompt', async ($, on) => {
  const w = runWorld()
  on('ui.open', () => ({ value: { isPlaced: true } }))
  engine(on, w)
  await start($, w)
  const ui = await corner($)
  await click(ui, 'plans')
  const row = await mount($, 'terminal')
  expect(await row.find({ type: 'Button' } as any)).toBeUndefined()
  await row.unmount()
  await ui.unmount()
})

test('a handoff to save stays above the prompt beside an open window', async ($, on) => {
  const w = world({ headAt: 1e15, now: 1e15 + 1 })
  unplaced(on)
  engine(on, w)
  await start($, w)
  const ui = await corner($)
  await click(ui, 'plans')
  const row = await mount($, 'terminal')
  for (const key of ['handoff', 'plans-refresh']) expect(await row.find({ type: 'Button', key } as any)).toBeDefined()
  await row.unmount()
  await ui.unmount()
})
