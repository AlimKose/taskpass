// The row and the panes: what shows when, and what a press does.
import { expect, test } from 'claude-code/testing'
import { ASK, AUTO, block, DAY, engine, mount, newer, nl, notify, NOW, older, PROJECT, settle, start, stop, turn, world } from './world.ts'

test('taskpass is minimal: c, m, h, no Limit word, no Handoff word, the mode and the threshold each on their own button', async ($, on) => {
  const w = world()
  w.msg = 40_000
  engine(on, w)
  await start($, w)
  const band = await mount($, 'vscode')
  expect((await band.find({ type: 'Button', key: 'ctx' } as any))?.text).toContain('c 90k')
  expect(await band.find({ type: 'Text', text: /m 40k/ })).toBeDefined()
  expect(await band.find({ type: 'Button', key: 'handoff' } as any)).toBeUndefined()
  expect(await band.find({ type: 'Button', text: /Limit|Handoff/ } as any)).toBeUndefined()
  expect((await band.find({ type: 'Button', key: 'mode' } as any))?.text).toBe('On')
  expect((await band.find({ type: 'Button', key: 'step' } as any))?.text).toBe('150k')
  expect(await band.find({ type: 'Button', text: '↻' } as any)).toBeUndefined()
  expect(await band.find({ type: 'Text', text: /Now On\./ })).toBeDefined()
  await band.unmount()
})

test('the box flips oto and the ceiling steps through its bounds', async ($, on) => {
  const w = world({ msg: 40_000 })
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  engine(on, w)
  await start($, w)
  const ui = await mount($, 'vscode')
  await ui.press({ key: 'oto' } as any)
  expect((w.store[AUTO] as { on: boolean }).on).toBe(true)
  await ui.press({ key: 'max' } as any)
  expect((w.store[AUTO] as { max: number }).max).toBe(10)
  for (const m of [25, 50, 100, 5, 10]) {
    await ui.press({ key: 'max' } as any)
    expect((w.store[AUTO] as { max: number }).max).toBe(m)
  }
  await ui.unmount()
})

test('the Tasks pane lists the checkboxes of the newest handoff file, in English on every line of taskpass', async ($, on) => {
  const w = world({ file: ['# w', '- [x] closed one', '- [ ] open one', '', block('x', '-')].join(nl) })
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  engine(on, w)
  await start($, w)
  const band = await mount($, 'vscode')
  expect(await band.find({ type: 'Button', key: 'tasks' } as any)).toBeDefined()
  await band.unmount()
  const pane = await $.ui.mount({ plugin: 'taskpass', surface: 'vscode', component: 'Pane', requestId: 'tasks', props: { title: 'Tasks', isFocused: false, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} } } as any)
  await pane.press({ key: 'fold-done' } as any)
  // both marks are filled, the colour tells them apart; the open step comes first
  const marks = (await pane.findAll({ type: 'Text', text: /^● $/ })).map(x => JSON.stringify(x))
  expect(marks).toHaveLength(2)
  expect(marks[0]).toContain('"error"')
  expect(marks[1]).toContain('"success"')
  expect(await pane.find({ type: 'Text', text: /○/ })).toBeUndefined()
  // the mark sits on the line of the text: both inside one element, not two rows of a Box
  expect(await pane.find({ type: 'Text', text: /^● closed one$/ })).toBeDefined()
  expect(await pane.find({ type: 'Button', key: 'task-0' } as any)).toBeDefined()
  expect(await pane.find({ type: 'Button', key: 'task-1' } as any)).toBeUndefined()
  // the plan's heading is the title, the file sits under it
  expect(JSON.stringify(await pane.find({ type: 'Text', text: /^w$/ }))).toContain('"bold":true')
  expect(await pane.find({ type: 'Text', text: /^\.task\/w\.md$/ })).toBeDefined()
  // the text keeps the default colour; a finished line is faded, never struck through, and an open one is not faded
  const openText = JSON.stringify(await pane.find({ type: 'Text', text: /^open one$/ }))
  const doneText = JSON.stringify(await pane.find({ type: 'Text', text: /^closed one$/ }))
  expect(openText).not.toContain('"error"')
  expect(doneText).not.toContain('"success"')
  expect(doneText).toContain('"dimColor":true')
  expect(doneText).not.toContain('strikethrough')
  expect(openText).not.toContain('"dimColor":true')
  expect(JSON.stringify(await pane.find({ type: 'Button', key: 'task-0' } as any))).not.toContain('"dimColor":true')
  await pane.unmount()
})

test('[Goal] and an open task fill the box with /goal, keep a draft and name the goal on top of the pane', async ($, on) => {
  const w = world({ file: ['# w', '- [ ] 7. open one', '', block('x', '-')].join(nl) })
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  engine(on, w)
  await start($, w)
  const band = await mount($, 'vscode')
  await band.press({ key: 'goal' } as any)
  expect(w.fills).toEqual(['/goal  (or stop after 20 turns)'])
  const paneAt = { plugin: 'taskpass', surface: 'vscode', component: 'Pane', requestId: 'tasks', props: { title: 'Tasks', isFocused: false, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} } } as any
  const pane = await $.ui.mount(paneAt)
  expect(await pane.find({ type: 'Text', text: 'No goal set' })).toBeDefined()
  await pane.press({ key: 'task-0' } as any)
  expect(w.fills[1]).toBe('/goal open one (or stop after 20 turns)')
  w.box = 'half a thought'
  await band.press({ key: 'goal' } as any)
  expect(w.fills).toHaveLength(2)
  expect(w.toasts.at(-1)).toContain('draft')
  await $.command.run({ command: 'goal', args: 'tests pass' })
  const live = JSON.stringify(await pane.find({ type: 'Text', text: 'Goal: tests pass' }))
  expect(live).toContain('#3794FF')
  expect(live).toContain('"bold":true')
  expect(JSON.stringify(await band.find({ type: 'Button', key: 'goal' } as any))).toContain('primary')
  await $.turn.complete(turn)
  expect(JSON.stringify(await pane.find({ type: 'Text', text: 'Last goal: tests pass' }))).not.toContain('#3794FF')
  await $.command.run({ command: 'goal', args: 'CLEAR' })
  expect(await pane.find({ type: 'Text', text: 'No goal set' })).toBeDefined()
  w.box = ''
  await $.command.run({ command: 'goal', args: 'second' })
  const filled = w.fills.length
  await band.press({ key: 'goal' } as any)
  await new Promise(r => setTimeout(r, 0))
  expect(w.goals.at(-1)).toBe('goal: clear')
  expect(w.fills).toHaveLength(filled)
  expect(await pane.find({ type: 'Text', text: 'No goal set' })).toBeDefined()
  expect(JSON.stringify(await band.find({ type: 'Button', key: 'goal' } as any))).not.toContain('primary')
  await pane.unmount()
  await band.unmount()
})

const paneAt = { plugin: 'taskpass', surface: 'vscode', component: 'Pane', requestId: 'tasks', props: { title: 'Tasks', isFocused: false, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} } } as any

test('every box done and a live Next in the newest block: the pane shows the Next as an open row and the badge counts it', async ($, on) => {
  const w = world({ file: ['# w', '- [x] closed one', '', block('ship ITEM-631 only when the owner approves prod', '-')].join(nl) })
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  engine(on, w)
  await start($, w)
  const band = await mount($, 'vscode')
  expect(JSON.stringify(await band.find({ type: 'Button', key: 'tasks' } as any))).toContain('Tasks 1/2')
  const pane = await $.ui.mount(paneAt)
  const row = await pane.find({ type: 'Button', key: 'task-next' } as any)
  expect(JSON.stringify(row)).toContain('Next (handoff): ship ITEM-631 only when the owner approves prod')
  expect(JSON.stringify(row)).toContain('"error"')
  await pane.press({ key: 'task-next' } as any)
  expect(w.fills).toEqual(['/goal ship ITEM-631 only when the owner approves prod (or stop after 20 turns)'])
  await pane.unmount()
  await band.unmount()
})

test('every box done and Next "-": no handoff row and the badge counts the boxes only', async ($, on) => {
  const w = world({ file: ['# w', '- [x] closed one', '', block('-', '-')].join(nl) })
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  engine(on, w)
  await start($, w)
  const band = await mount($, 'vscode')
  expect(JSON.stringify(await band.find({ type: 'Button', key: 'tasks' } as any))).toContain('Tasks 1/1')
  const pane = await $.ui.mount(paneAt)
  expect(await pane.find({ type: 'Button', key: 'task-next' } as any)).toBeUndefined()
  expect(await pane.find({ type: 'Text', text: /Next \(handoff\)/ })).toBeUndefined()
  await pane.unmount()
  await band.unmount()
})

test('every box done and a Next that only says nothing is left: a finished plan reads as finished; one that names more work does not', async ($, on) => {
  const at = (next: string) => ['# w', '- [x] closed one', '', block(next, '-')].join(nl)
  const w = world({ file: at('nothing left, the goal is met') })
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  engine(on, w)
  await start($, w)
  const band = await mount($, 'vscode')
  const badge = async (next: string) => {
    w.file = at(next)
    await $.turn.complete(turn)
    return [next, (await band.find({ type: 'Button', key: 'tasks' } as any))?.text]
  }
  // the first two as real runs of the example wrote them
  for (const next of ['nothing left, the goal is met', 'nothing runnable; the plan is complete.', 'none', 'Nothing left in the plan.', 'no open step or finding'])
    expect(await badge(next)).toEqual([next, 'Tasks 1/1'])
  for (const next of ['nothing left here; the release goes out on a yes', 'nothing before the release', 'none; push on a yes', 'no work left in api.ts, then web.ts'])
    expect(await badge(next)).toEqual([next, 'Tasks 1/2'])
  await band.unmount()
})

test('the last box is ticked and the handoff on disk still names that step: it is not counted again; work a newer handoff leaves under it is', async ($, on) => {
  const at = (done: boolean, next: string, time = '10:00') => ['# w', '- [x] 1. a', `- [${done ? 'x' : ' '}] 2. b`, '', block(next, '-').replace('T10:00Z', `T${time}Z`)].join(nl)
  const w = world({ file: at(false, 'step 2, write b') })
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  engine(on, w)
  await start($, w)
  const band = await mount($, 'vscode')
  const badge = async (file: string) => {
    w.file = file
    await $.turn.complete(turn)
    return (await band.find({ type: 'Button', key: 'tasks' } as any))?.text
  }
  expect(await badge(at(false, 'step 2, write b'))).toBe('Tasks 1/2')
  // twice: the second reading finds no open box before it
  expect(await badge(at(true, 'step 2, write b'))).toBe('Tasks 2/2')
  expect(await badge(at(true, 'step 2, write b'))).toBe('Tasks 2/2')
  expect(await badge(at(true, 'step 2 goes out on a yes', '10:05'))).toBe('Tasks 2/3')
  // a Next that names other work was never about the box
  expect(await badge(at(false, 'the release, on a yes', '10:06'))).toBe('Tasks 1/2')
  expect(await badge(at(true, 'the release, on a yes', '10:06'))).toBe('Tasks 2/3')
  await band.unmount()
})

test('a chat that starts on a finished plan counts the work its handoff leaves under a closed step', async ($, on) => {
  const w = world({ file: ['# w', '- [x] 1. a', '- [x] 2. b', '', block('step 2 goes out on a yes', '-')].join(nl) })
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  engine(on, w)
  await start($, w)
  const band = await mount($, 'vscode')
  expect((await band.find({ type: 'Button', key: 'tasks' } as any))?.text).toBe('Tasks 2/3')
  await band.unmount()
})

test('an open box and a live Next: only the open box shows, no handoff row', async ($, on) => {
  const w = world({ file: ['# w', '- [x] closed one', '- [ ] open one', '', block('ship it', '-')].join(nl) })
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  engine(on, w)
  await start($, w)
  const band = await mount($, 'vscode')
  expect(JSON.stringify(await band.find({ type: 'Button', key: 'tasks' } as any))).toContain('Tasks 1/2')
  const pane = await $.ui.mount(paneAt)
  expect(await pane.find({ type: 'Button', key: 'task-0' } as any)).toBeDefined()
  expect(await pane.find({ type: 'Button', key: 'task-next' } as any)).toBeUndefined()
  await pane.unmount()
  await band.unmount()
})

test('an open box past the 40 the pane lists still counts: no handoff row while it is open', async ($, on) => {
  const boxes = Array.from({ length: 41 }, (_, i) => (i < 40 ? '- [x] done ' : '- [ ] open ') + i)
  const w = world({ file: ['# w', ...boxes, '', block('ship it', '-')].join(nl) })
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  engine(on, w)
  await start($, w)
  const band = await mount($, 'vscode')
  expect((await band.find({ type: 'Button', key: 'tasks' } as any))?.text).toBe('Tasks 40/41')
  const pane = await $.ui.mount(paneAt)
  expect(await pane.find({ type: 'Button', key: 'task-next' } as any)).toBeUndefined()
  await pane.unmount()
  await band.unmount()
})

test('the badge counts every box of a 76-box plan, closings past the 40th move it, and the pane keeps the open ones with "+N more"', async ($, on) => {
  // a large plan: 76 boxes, 44 closed, the open ones sit past the 40th
  const boxes = Array.from({ length: 76 }, (_, i) => (i < 44 ? '- [x] done ' : '- [ ] open ') + i)
  const w = world({ file: ['# w', ...boxes, '', block('ship it', '-')].join(nl) })
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  engine(on, w)
  await start($, w)
  const band = await mount($, 'vscode')
  expect((await band.find({ type: 'Button', key: 'tasks' } as any))?.text).toBe('Tasks 44/76')
  const pane = await $.ui.mount(paneAt)
  // 40 rows at most: all 32 open boxes, the 8 newest closed ones, and a line for the 36 left out
  await pane.press({ key: 'fold-done' } as any)
  expect(await pane.findAll({ type: 'Button', text: /^(?:● | {2})open \d+$/ } as any)).toHaveLength(32)
  expect(await pane.findAll({ type: 'Text', text: /^● done \d+$/ })).toHaveLength(8)
  expect(await pane.find({ type: 'Text', text: /^open 44$/ })).toBeDefined()
  expect(await pane.find({ type: 'Text', text: /^open 75$/ })).toBeDefined()
  expect(await pane.find({ type: 'Text', text: /^done 43$/ })).toBeDefined()
  expect(await pane.find({ type: 'Text', text: /^done 35$/ })).toBeUndefined()
  expect(await pane.find({ type: 'Text', text: '+36 more' })).toBeDefined()
  await pane.unmount()
  // a box closed past the 40th moves the badge
  w.file = ['# w', ...boxes.map((b, i) => (i === 60 ? b.replace('- [ ]', '- [x]') : b)), '', block('ship it', '-')].join(nl)
  await $.turn.complete(turn)
  expect((await band.find({ type: 'Button', key: 'tasks' } as any))?.text).toBe('Tasks 45/76')
  await band.unmount()
})

test('the handoff Next on the pane has its control characters replaced and is capped at 120 characters', async ($, on) => {
  const long = `ship${String.fromCharCode(9)}it ${'x'.repeat(200)}`
  const w = world({ file: ['# w', '- [x] closed one', '', block(long, '-')].join(nl) })
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  engine(on, w)
  await start($, w)
  const pane = await $.ui.mount(paneAt)
  const row = JSON.stringify(await pane.find({ type: 'Button', key: 'task-next' } as any))
  const want = `ship it ${'x'.repeat(200)}`.slice(0, 119) + '…'
  expect(row).toContain(`Next (handoff): ${want}`)
  expect(row).not.toContain('\\t')
  await pane.unmount()
})

test('every item of taskpass has a hover hint and [?] opens the same text in a pane', async ($, on) => {
  const w = world()
  const opened: string[] = []
  engine(on, w)
  on('ui.open', (_: unknown, e: { id: string }) => {
    opened.push(e.id)
    return { value: { isPlaced: true } }
  })
  await start($, w)
  const band = await mount($, 'vscode')
  for (const id of ['ctx', 'msg', 'age', 'mode', 'step', 'renew', 'handoff', 'oto', 'max', 'tasks', 'newchat', 'help']) {
    expect(await band.find({ type: 'Box', key: `hint-${id}` } as any)).toBeDefined()
  }
  await band.press({ key: 'help' } as any)
  expect(opened).toEqual(['help'])
  await band.unmount()
  const pane = await $.ui.mount({ plugin: 'taskpass', surface: 'vscode', component: 'Pane', requestId: 'help', props: { title: 'taskpass help', isFocused: false, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} } } as any)
  expect((await pane.find({ type: 'Text', text: /Opens an empty tab/ }))?.text).toContain('No answer, goal or settings are sent')
  // a quarter cell between the items, was half
  expect(((await pane.find({ type: 'Box', key: 'help-ctx' } as any)) as any)?.props.marginBottom).toBe(0.25)
  await pane.unmount()
})

test('one icon cycles the mode and agents stays hidden while none runs', async ($, on) => {
  const w = world()
  engine(on, w)
  await start($, w)
  const ui = await mount($, 'vscode')
  await ui.press({ key: 'mode' } as any)
  expect((w.store['chatSettings:s1'] as { mode: string }).mode).toBe('off')
  expect((w.store[PROJECT] as { mode: string }).mode).toBe('off')
  expect(await ui.find({ type: 'Button', key: 'busy' } as any)).toBeUndefined()
  await ui.unmount()
})

test('a fresh chat shows only its own: Tasks with no count, a grey Auto with no count, no Limit, no New chat, and opens nothing', async ($, on) => {
  const w = world({ files: { 'a.md': older, 'b.md': newer } })
  const folder = 'autoChat:c:/repo'
  const fileAuto = 'autoChat:c:/repo#a.md'
  w.store[folder] = { on: true, max: 10, day: DAY, used: 7, lastAt: 0 }
  w.store[fileAuto] = { on: true, max: 5, day: DAY, used: 2, lastAt: 0 }
  w.session = 'fresh'
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  let band = await mount($, 'vscode')
  for (const key of ['max', 'newchat']) expect(await band.find({ type: 'Button', key } as any)).toBeUndefined()
  expect((await band.find({ type: 'Button', key: 'tasks' } as any))?.text).toBe('Tasks -')
  expect(await band.find({ type: 'Button', key: 'goal' } as any)).toBeDefined()
  expect((await band.find({ type: 'Button', key: 'handoff' } as any))?.text).toBe('Save handoff')
  // the grey Auto stays on the row and a press only says what it needs: no folder's or file's Auto moves
  expect((await band.find({ type: 'Button', key: 'oto' } as any))?.text).toBe('Auto')
  await band.press({ key: 'oto' } as any)
  expect(w.toasts.at(-1)).toContain('Auto did not start')
  await band.unmount()
  expect(w.opened.length).toBe(0)
  expect(w.store[folder]).toEqual({ on: true, max: 10, day: DAY, used: 7, lastAt: 0 })
  expect(w.store[fileAuto]).toEqual({ on: true, max: 5, day: DAY, used: 2, lastAt: 0 })
  // the chat names its file: that file's own Auto and Tasks, and only those
  await $.prompt.submit({ text: 'continue from .task/a.md' })
  await settle()
  band = await mount($, 'vscode')
  expect((await band.find({ type: 'Button', key: 'oto' } as any))?.text).toBe('Auto 2/5')
  expect((await band.find({ type: 'Button', key: 'tasks' } as any))?.text).toBe('Tasks 0/1')
  await band.unmount()
  // /clear in the same process: the file's Auto does not stay on taskpass
  w.session = 'fresh2'
  await $.turn.complete(turn)
  band = await mount($, 'vscode')
  expect((await band.find({ type: 'Button', key: 'oto' } as any))?.text).toBe('Auto')
  await band.unmount()
})

test('another chat of the same file moves Auto on this row at the next reading', async ($, on) => {
  const w = world({ files: { 'a.md': older } })
  const fileAuto = 'autoChat:c:/repo#a.md'
  w.store['bond:s1'] = { file: 'a.md', at: NOW }
  w.store[fileAuto] = { on: false, max: 5, day: DAY, used: 1, lastAt: 0 }
  engine(on, w)
  await start($, w)
  w.store[fileAuto] = { on: false, max: 5, day: DAY, used: 3, lastAt: 0 }
  await $.turn.complete(turn)
  const band = await mount($, 'vscode')
  expect((await band.find({ type: 'Button', key: 'oto' } as any))?.text).toBe('Auto 3/5')
  await band.unmount()
})
const tasksPane = ($: any) => $.ui.mount({ plugin: 'taskpass', surface: 'vscode', component: 'Pane', requestId: 'tasks', props: { title: 'Tasks', isFocused: false, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 20, contentRows: 20 } } } as any)

// a held dispatch holds $.ui.mount too, so the rows are read from the writes
const rowWrites = (on: any) => {
  const writes: { label: string; background: boolean }[][] = []
  on('state.set', ($: unknown, e: { key: string; value: never }, next: (x: unknown) => unknown) => {
    if (e.key === 'running') writes.push(e.value)
    return next(e)
  })
  return writes
}

test('a foreground call is a row while it runs, with its description, and leaves when it ends', async ($, on) => {
  const w = world()
  engine(on, w)
  const writes = rowWrites(on)
  await start($, w)
  await $.tool.call({ tool: 'Bash', command: 'pnpm test', description: 'Run the tests' } as any)
  await settle()
  expect(writes.map(rows => rows.map(x => [x.label, x.background]))).toEqual([[['Run the tests', false]], []])
})

test('a background call stays after it returns and its notification ends it', async ($, on) => {
  const w = world()
  engine(on, w)
  w.tool = () => ({ result: { backgroundTaskId: 'b1' } })
  await start($, w)
  await $.tool.call({ tool: 'Bash', command: 'long', run_in_background: true } as any)
  await settle()
  const pane = await tasksPane($)
  expect(await pane.find({ type: 'Text', text: /background/ })).toBeDefined()
  await pane.unmount()
  await notify($, 'b1')
  await settle()
  const band = await mount($, 'vscode')
  expect(await band.find({ type: 'Button', key: 'busy' } as any)).toBeUndefined()
  await band.unmount()
})

test('a red dotted count draws top to bottom in two seconds and holds for one, sits last on the row, and its hover row names the work', async ($, on) => {
  const w = world()
  engine(on, w)
  w.tool = () => ({ result: { backgroundTaskId: 'b1' } })
  await start($, w)
  await $.tool.call({ tool: 'Bash', command: 'long', run_in_background: true } as any)
  await settle()
  const band = await mount($, 'vscode')
  const buttons = await band.findAll({ type: 'Button' } as any)
  expect(buttons.at(-1)!.text).toBe('?')
  const badge = JSON.stringify((await band.findAll({ type: 'Svg' } as any)).at(-1))
  expect(badge).toContain('running 1')
  expect(badge).toContain('#E5484D')
  expect(badge).toContain('<circle')
  expect(badge).toContain('0.666667')
  expect(badge).toContain('dur=\\"3s\\"')
  expect(badge).not.toContain('<animateTransform')
  expect(badge.length).toBeLessThan(131072)
  const hint = JSON.stringify(await band.find({ type: 'Box', key: 'hint-busy' } as any))
  expect(hint).toContain('1. long')
  expect(hint).toMatch(/\d+s/)
  // the word stays off the row: only the hover row says it
  const row = (await band.findAll({ type: 'Text' } as any)).filter((t: { text: string }) => !t.text.startsWith('Running:'))
  expect(JSON.stringify(row)).not.toContain('Running')
  await band.unmount()
})

test('the count includes a shell beside a subagent without counting that agent twice', async ($, on) => {
  const w = world()
  engine(on, w)
  await start($, w)
  w.agents = [{ id: 'a', status: 'running' }]
  await $.turn.complete(turn)
  for (const rows of [[{ id: 'b', type: 'shell' }], [{ id: 'b', type: 'shell' }, { id: 'a', type: 'agent' }]]) {
    await stop($, 'done', rows.map(x => ({ ...x, status: 'running' })))
    const band = await mount($, 'vscode')
    expect(JSON.stringify((await band.findAll({ type: 'Svg' } as any)).at(-1))).toContain('running 2')
    await band.unmount()
  }
})

test('the pane titles the running list in green and numbers its rows, only the numbers green', async ($, on) => {
  const w = world()
  engine(on, w)
  let n = 0
  w.tool = () => ({ result: { backgroundTaskId: `b${++n}` } })
  await start($, w)
  await $.tool.call({ tool: 'Bash', command: 'first', run_in_background: true } as any)
  await $.tool.call({ tool: 'Bash', command: 'second', run_in_background: true } as any)
  await settle()
  const pane = await tasksPane($)
  expect(JSON.stringify(await pane.find({ type: 'Text', text: 'Running now' }))).toContain('"success"')
  const numbers = await pane.findAll({ type: 'Text', text: /^\d+\. $/ })
  expect(numbers.map(x => x.text)).toEqual(['1. ', '2. '])
  for (const x of numbers) expect(JSON.stringify(x)).toContain('"success"')
  expect(JSON.stringify(await pane.find({ type: 'Text', text: /^first$/ }))).not.toContain('"success"')
  await pane.unmount()
})

test('the logo opens the row on VS Code with its hint, the terminal has no Svg and draws none', async ($, on) => {
  const w = world()
  engine(on, w)
  await start($, w)
  const band = await mount($, 'vscode')
  const logo = await band.find({ type: 'Svg' } as any)
  expect(JSON.stringify(logo)).toContain('taskpass')
  expect(await band.find({ type: 'Box', key: 'hint-logo' } as any)).toBeDefined()
  await band.unmount()
  const terminal = await mount($, 'terminal')
  expect(await terminal.find({ type: 'Svg' } as any)).toBeUndefined()
  await terminal.unmount()
})

test('tools that run short are not listed', async ($, on) => {
  const w = world()
  engine(on, w)
  const writes = rowWrites(on)
  await start($, w)
  await $.tool.call({ tool: 'Read', file_path: 'x' } as any)
  await settle()
  expect(writes).toEqual([])
})

test('a turn end takes the engine list as the truth, a row left over included', async ($, on) => {
  const w = world()
  engine(on, w)
  w.tool = () => ({ result: { backgroundTaskId: 'gone' } })
  await start($, w)
  await $.tool.call({ tool: 'Bash', command: 'old' } as any)
  await settle()
  await stop($, 'done', [{ id: 'wf1', type: 'workflow', status: 'running', description: 'Review the diff' }])
  await settle()
  const pane = await tasksPane($)
  expect(await pane.find({ type: 'Text', text: /old/ })).toBeUndefined()
  expect(await pane.find({ type: 'Text', text: /Review the diff/ })).toBeDefined()
  await pane.unmount()
  await stop($, 'done', [])
  await settle()
  const band = await mount($, 'vscode')
  expect(await band.find({ type: 'Button', key: 'busy' } as any)).toBeUndefined()
  await band.unmount()
})

test('a label is one bounded line and the list stops at its ceiling', async ($, on) => {
  const w = world()
  engine(on, w)
  w.tool = (e: { command: string }) => ({ result: { backgroundTaskId: e.command.slice(0, 6) } })
  await start($, w)
  for (let i = 0; i < 25; i++) await $.tool.call({ tool: 'Bash', command: `job${String(i).padStart(3, '0')}${nl}${'x'.repeat(300)}` } as any)
  await settle()
  const pane = await tasksPane($)
  expect(await pane.find({ type: 'Text', text: /job004/ })).toBeUndefined()
  const last = await pane.find({ type: 'Text', text: /job024/ })
  expect(last).toBeDefined()
  expect(last?.text).not.toContain(nl)
  expect(last?.text).not.toContain('x'.repeat(100))
  await pane.unmount()
})

test('[✓] shows on a question answer, sends the approval once and goes', async ($, on) => {
  const w = world()
  engine(on, w)
  await start($, w)
  await stop($, ASK('pick the small one'))
  const band = await mount($, 'vscode')
  await band.press({ key: 'ok' } as any)
  await settle()
  expect(w.submitted).toEqual(['Approved, go with your recommendation.'])
  await band.unmount()
  const after = await mount($, 'vscode')
  expect(await after.find({ type: 'Button', key: 'ok' } as any)).toBeUndefined()
  await after.unmount()
})

test('[✓] never carries prod: a prod question shows no button, alone or beside another', async ($, on) => {
  const w = world()
  engine(on, w)
  await start($, w)
  for (const q of ['ship it to prod', 'make it production', 'deploy it']) {
    await stop($, ASK(q))
    const band = await mount($, 'vscode')
    expect(await band.find({ type: 'Button', key: 'ok' } as any)).toBeUndefined()
    await band.unmount()
  }
  await stop($, ['Question: I recommend: A — do you approve?', "Question: PROD: x → y. I recommend: z — ship it to prod?"].join(nl))
  const two = await mount($, 'vscode')
  expect(await two.find({ type: 'Button', key: 'ok' } as any)).toBeUndefined()
  await two.unmount()
})

test('[✓] stays hidden with no question at the end, while the turn runs and once the person typed', async ($, on) => {
  const w = world()
  engine(on, w)
  await start($, w)
  await stop($, ['Done.', '', '```', 'Question: a quoted one', '```', '', 'Then one more paragraph.'].join(nl))
  const none = await mount($, 'vscode')
  expect(await none.find({ type: 'Button', key: 'ok' } as any)).toBeUndefined()
  await none.unmount()
  // text under a question does not hide it
  await stop($, ['Question: one', '', 'Then one more paragraph.'].join(nl))
  const under = await mount($, 'vscode')
  expect(await under.find({ type: 'Button', key: 'ok' } as any)).toBeDefined()
  await under.unmount()
  await stop($, ASK('a'))
  const working = await $.ui.mount({ plugin: 'taskpass', surface: 'vscode', component: 'AbovePrompt', props: { hasSurvey: false, isWorking: true, maxRows: 10 } } as any)
  expect(await working.find({ type: 'Button', key: 'ok' } as any)).toBeUndefined()
  await working.unmount()
  await $.prompt.submit({ text: 'no, the other one' })
  await settle()
  const typed = await mount($, 'vscode')
  expect(await typed.find({ type: 'Button', key: 'ok' } as any)).toBeUndefined()
  await typed.unmount()
})

test('a task notification keeps the button: nobody answered the question', async ($, on) => {
  const w = world()
  engine(on, w)
  await start($, w)
  await stop($, ASK('a'))
  await notify($, 'x')
  await settle()
  const band = await mount($, 'vscode')
  expect(await band.find({ type: 'Button', key: 'ok' } as any)).toBeDefined()
  await band.unmount()
})

test('two dot digits keep their size, past 99 the count has a plus', async ($, on) => {
  const w = world()
  engine(on, w)
  await start($, w)
  const badgeOf = async (n: number) => {
    w.agents = Array.from({ length: n }, (_, i) => ({ id: `a${i}`, status: 'running' }))
    await $.turn.complete(turn)
    const band = await mount($, 'vscode')
    const svg = (await band.findAll({ type: 'Svg' } as any)).at(-1) as any
    await band.unmount()
    return { text: JSON.stringify(svg), width: svg.props.width }
  }
  const twelve = await badgeOf(12)
  expect(twelve.text).toContain('running 12')
  expect(twelve.width).toBe(30)
  const many = await badgeOf(100)
  expect(many.text).toContain('running 100')
  expect(many.width).toBe(45)
  expect(many.text).toContain('<circle')
})

// the badge counts the plan steps as readSteps does and the open findings apart
test('a 76-box plan with a Findings section reads "Tasks 20/32 · ⚠17": outermost steps only, findings apart', async ($, on) => {
  // a large plan: 32 steps (9 sub-boxes under one of them), 35 findings of which 17 are open
  const steps = Array.from({ length: 32 }, (_, i) => (i < 20 ? '- [x] done ' : '- [ ] open ') + i)
  const subs = Array.from({ length: 9 }, (_, i) => `  - [${i < 4 ? 'x' : ' '}] P2.1${'abcdefghi'[i]}`)
  const findings = Array.from({ length: 35 }, (_, i) => `- [${i < 18 ? 'x' : ' '}] B-S${i + 1}`)
  const w = world({ file: ['# w', '## Steps', ...steps.slice(0, 21), ...subs, ...steps.slice(21), '## Findings', ...findings, '', block('ship it', '-')].join(nl) })
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  engine(on, w)
  await start($, w)
  const band = await mount($, 'vscode')
  expect((await band.find({ type: 'Button', key: 'tasks' } as any))?.text).toBe('Tasks 20/32 · ⚠17')
  expect(JSON.stringify(await band.find({ type: 'Box', key: 'hint-tasks' } as any))).toContain('open findings')
  // every finding closed: the warning part goes, the step count stays
  w.file = w.file.replace(/- \[ \] B-S/g, '- [x] B-S')
  await $.turn.complete(turn)
  expect((await band.find({ type: 'Button', key: 'tasks' } as any))?.text).toBe('Tasks 20/32')
  await band.unmount()
})

test('a plan with no findings and sub-boxes counts only its outermost steps on the badge', async ($, on) => {
  const w = world({ file: ['# w', '- [x] 1. a', '  - [x] a1', '  - [ ] a2', '- [ ] 2. b', '', block('ship it', '-')].join(nl) })
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  engine(on, w)
  await start($, w)
  const band = await mount($, 'vscode')
  expect((await band.find({ type: 'Button', key: 'tasks' } as any))?.text).toBe('Tasks 1/2')
  await band.unmount()
})

// open steps on top in full, held faded with ⏸, Done one line each, Findings apart
test('the pane: count, the current step in full with its open sub-box, held with ⏸, then Done, then Findings', async ($, on) => {
  const long = 'the open step text that runs well past one line of the pane and keeps going on the second line'
  const w = world({
    file: [
      '# w',
      '## Steps',
      '- [x] 1. done with `code` and **bold** in a line far longer than the forty columns of this pane',
      `- [ ] 2. ${long}`,
      '  - [x] 2a',
      '  - [ ] 2b sub-box',
      '- [ ] 3. waits (on hold: the owner starts it)',
      '- [x] 4. done too',
      '## Findings',
      '- [x] X-S1 fixed',
      '- [ ] X-S2 open `x` finding',
      '',
      block('ship it', '-'),
    ].join(nl),
  })
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  engine(on, w)
  await start($, w)
  const band = await mount($, 'vscode')
  expect((await band.find({ type: 'Button', key: 'tasks' } as any))?.text).toBe('Tasks 2/4 · ⚠1')
  await band.unmount()
  const pane = await $.ui.mount(paneAt)
  await pane.press({ key: 'fold-done' } as any)
  await pane.press({ key: 'fold-findings' } as any)
  const texts = (await pane.findAll({ type: 'Text' } as any)).map((x: any) => x.text as string)
  const at = (re: RegExp) => texts.findIndex(t => re.test(t))
  expect(at(/^2\/4  ██░░$/)).toBeGreaterThan(-1)
  expect(at(/^2\/4  ██░░$/)).toBeLessThan(at(/^\.task\/w\.md$/))
  // open step in full, its open sub-box under it, the held step after, then Done, then Findings with the open one first
  expect(at(new RegExp(`^2\\. ${long}$`))).toBeGreaterThan(-1)
  expect(at(/^2b sub-box$/)).toBeGreaterThan(at(new RegExp(`^2\\. ${long}$`)))
  expect(at(/^2a$/)).toBe(-1)
  expect(at(/^3\. waits$/)).toBeGreaterThan(at(/^2b sub-box$/))
  expect(at(/^ · on hold: the owner starts it$/)).toBeGreaterThan(-1)
  expect(await pane.find({ type: 'Text', text: '⏸ ' })).toBeDefined()
  expect(at(/^Done$/)).toBeGreaterThan(at(/^3\. waits$/))
  // a done row is one line: markdown out, cut on a word under the 40 columns, …
  const done1 = texts.find(t => t.startsWith('1. done with code and bold'))
  expect(done1?.endsWith('…')).toBe(true)
  expect((done1?.length ?? 99) <= 38).toBe(true)
  expect(done1?.slice(0, -1).endsWith(' ')).toBe(false)
  expect(at(/^4\. done too$/)).toBeGreaterThan(at(/^Done$/))
  expect(at(/^Findings$/)).toBeGreaterThan(at(/^4\. done too$/))
  expect(at(/^X-S2 open x finding$/)).toBeLessThan(at(/^X-S1 fixed$/))
  expect(at(/^X-S2 open x finding$/)).toBeGreaterThan(at(/^Findings$/))
  // keys: open step rows press to fill the goal; the open finding too
  await pane.press({ key: 'finding-0' } as any)
  expect(w.fills.at(-1)).toBe('/goal X-S2 open x finding (or stop after 20 turns)')
  expect(await pane.find({ type: 'Button', key: 'task-0' } as any)).toBeDefined()
  expect(await pane.find({ type: 'Button', key: 'task-1' } as any)).toBeDefined()
  expect(await pane.find({ type: 'Button', key: 'task-2' } as any)).toBeUndefined()
  await pane.unmount()
})

test('40 rows over steps and findings: open steps, then open findings, then the newest done steps; each part says +N more', async ($, on) => {
  const steps = Array.from({ length: 30 }, (_, i) => (i < 5 ? '- [ ] open ' : '- [x] done ') + i)
  const findings = Array.from({ length: 30 }, (_, i) => `- [${i < 20 ? ' ' : 'x'}] F${i}`)
  const w = world({ file: ['# w', ...steps, '## Findings', ...findings, '', block('ship it', '-')].join(nl) })
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  engine(on, w)
  await start($, w)
  const pane = await $.ui.mount(paneAt)
  await pane.press({ key: 'fold-done' } as any)
  await pane.press({ key: 'fold-findings' } as any)
  // 5 open steps + 20 open findings + the 15 newest done steps = 40; 10 done steps and 10 done findings left out
  expect(await pane.find({ type: 'Text', text: /^done 15$/ })).toBeDefined()
  expect(await pane.find({ type: 'Text', text: /^done 14$/ })).toBeUndefined()
  expect(await pane.find({ type: 'Text', text: /^F19$/ })).toBeDefined()
  expect(await pane.find({ type: 'Text', text: /^F20$/ })).toBeUndefined()
  expect(await pane.findAll({ type: 'Text', text: '+10 more' })).toHaveLength(2)
  await pane.unmount()
})

test('a plan whose boxes are all findings still shows the badge and the pane', async ($, on) => {
  const w = world({ file: ['# w', '## Findings', '- [ ] F1', '', block('ship it', '-')].join(nl) })
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  engine(on, w)
  await start($, w)
  const band = await mount($, 'vscode')
  expect((await band.find({ type: 'Button', key: 'tasks' } as any))?.text).toBe('Tasks 0/0 · ⚠1')
  await band.unmount()
  const pane = await $.ui.mount(paneAt)
  expect(await pane.find({ type: 'Button', key: 'now-finding' } as any)).toBeDefined()
  await pane.press({ key: 'fold-findings' } as any)
  expect(await pane.find({ type: 'Button', key: 'finding-0' } as any)).toBeDefined()
  await pane.unmount()
})

test('the Auto button of VS Code shows one number against the limit, as the terminal row does; a limit of an older version stands until a click', async ($, on) => {
  const w = world({ msg: 40_000 })
  w.store[AUTO] = { on: true, max: 20, day: DAY, used: 2, lastAt: 0, acts: [[Math.floor(w.now / 3_600_000), 6]] }
  engine(on, w)
  await start($, w)
  const band = await mount($, 'vscode')
  expect((await band.find({ type: 'Button', key: 'oto' } as any))?.text).toBe('Auto 2/20')
  await band.press({ key: 'max' } as any)
  expect((w.store[AUTO] as { max: number }).max).toBe(25)
})
