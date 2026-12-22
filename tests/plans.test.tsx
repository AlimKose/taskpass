// The Open plans window: what it draws from the reader's answer, and that a press fills the prompt box and sends nothing.
import { expect, test } from 'claude-code/testing'
import { engine, NOW, nl, settle, start, world } from './world.ts'
import type { World } from './world.ts'

const HOUR = 3_600_000
const at = (cols = 80) =>
  ({ plugin: 'taskpass', surface: 'vscode', component: 'Pane', requestId: 'plans', props: { title: 'Open plans', isFocused: false, bodyColumns: cols, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} } }) as any
const ROWS = [
  { file: 'checkout-fix.md', done: 7, total: 9, at: NOW - 5 * HOUR, ask: 'which provider?', next: '8. x' },
  { file: 'w.md', done: 4, total: 9, at: NOW - HOUR, next: '5. Connect the form to the API' },
  { file: 'search-index.md', done: 1, total: 6, at: NOW - 2 * HOUR, next: '2. Build the index' },
  { file: 'parked.md', done: 0, total: 1, at: NOW - 72 * HOUR, hold: 'a key' },
]
const answer = (over: object = {}) => ({ at: NOW, rows: ROWS, open: 4, waiting: 1, plans: 18, files: 30, read: 30, bad: 0, cut: false, ...over })
type Out = { exitCode?: number; stdout?: string }
// the reader is a program of its own (tests/plans.node.mjs): here its answer is given, over the world's own process.run
const reader = (on: any, w: World, out: Out, ran: string[][] = []) =>
  engine((event: string, hook: any) => {
    if (event !== 'process.run') return on(event, hook)
    return on(event, (h: unknown, e: { argv: readonly string[] }) => {
      if (!/open-plans\.mjs$/.test(e.argv[1] ?? '')) return hook(h, e)
      ran.push([...e.argv])
      return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false, ...out } }
    })
  }, w)
async function windowOf($: any, w: World, cols?: number) {
  await start($, w)
  const pane = await $.ui.mount(at(cols))
  await pane.press({ key: 'plans-refresh' } as any)
  await settle()
  return pane
}
const has = async (pane: any, text: RegExp | string) => (await pane.find({ type: 'Text', text })) !== undefined
const json = (v: object) => ({ stdout: `${JSON.stringify(v)}${nl}` })

test('the window lists the plans in the reader\'s order, with what each one waits for or does next', async ($, on) => {
  const w = world()
  const ran: string[][] = []
  reader(on, w, json(answer()), ran)
  const pane = await windowOf($, w)
  expect(ran).toHaveLength(1)
  expect(ran[0]!.slice(2)).toEqual(['--dir', 'C:/repo/.task', '--mine', 'w.md'])
  expect(await has(pane, 'Open plans · this project')).toBe(true)
  expect(await has(pane, '4 of 18')).toBe(true)
  const rows = (await pane.findAll({ type: 'Button' })).map((x: any) => x.text).filter((t: string) => t !== 'Refresh')
  expect(rows).toEqual(['checkout-fix', 'w', 'search-index', 'parked'])
  expect(await has(pane, 'waits for you: which provider?')).toBe(true)
  expect(await has(pane, '7/9')).toBe(true)
  expect(await has(pane, '5. Connect the form to the API')).toBe(true)
  expect(await has(pane, 'this chat')).toBe(true)
  expect(await has(pane, '2 h ago')).toBe(true)
  expect(await has(pane, '3 d ago')).toBe(true)
  expect(await has(pane, 'on hold: a key')).toBe(true)
  expect(await has(pane, /Cut:|could not be read|more open/)).toBe(false)
  await pane.unmount()
})

test('a press puts continue from the plan in the prompt box and sends nothing', async ($, on) => {
  const w = world()
  reader(on, w, json(answer()))
  const pane = await windowOf($, w)
  await pane.press({ key: 'plan-search-index.md' } as any)
  await settle()
  expect(w.fills).toEqual(['continue from .task/search-index.md'])
  expect(w.submitted).toEqual([])
  expect(w.goals).toEqual([])
  expect(w.opened).toEqual([])
  await pane.unmount()
})

test('a draft in the prompt box stays, and a toast says so', async ($, on) => {
  const w = world({ box: 'half a thought' })
  reader(on, w, json(answer()))
  const pane = await windowOf($, w)
  await pane.press({ key: 'plan-search-index.md' } as any)
  await settle()
  expect(w.fills).toEqual([])
  expect(w.submitted).toEqual([])
  expect(w.toasts.at(-1)).toContain('draft')
  await pane.unmount()
})

test('what was cut, not read or left out is said', async ($, on) => {
  const w = world()
  reader(on, w, json(answer({ open: 60, waiting: 31, plans: 90, files: 2_500, read: 2_000, bad: 1, cut: true })))
  const pane = await windowOf($, w)
  expect(await has(pane, '+56 more open plans, 30 of them wait for you')).toBe(true)
  expect(await has(pane, 'Cut: 2000 of 2500 files were read, the newest first.')).toBe(true)
  expect(await has(pane, '1 file could not be read')).toBe(true)
  await pane.unmount()
})

test('no open plan is said in one line', async ($, on) => {
  const w = world()
  reader(on, w, json(answer({ rows: [], open: 0, waiting: 0 })))
  const pane = await windowOf($, w)
  expect(await has(pane, 'No open plan in this project.')).toBe(true)
  expect(await has(pane, '0 of 18')).toBe(true)
  await pane.unmount()
})

test('a project with no .task folder starts no reader', async ($, on) => {
  const w = world({ taskDirs: [] })
  const ran: string[][] = []
  reader(on, w, json(answer()), ran)
  const pane = await windowOf($, w)
  expect(ran).toEqual([])
  expect(await has(pane, 'No open plan in this project.')).toBe(true)
  await pane.unmount()
})

for (const [name, out] of [
  ['fails', { exitCode: 1, ...json(answer()) }],
  ['prints something else', { stdout: 'not json' }],
  ['names a file out of the safe alphabet', json(answer({ rows: [{ ...ROWS[1], file: '../w.md' }] }))],
  ['prints too much', { stdout: `${JSON.stringify(answer())}${' '.repeat(100_000)}` }],
] as [string, Out][])
  test(`a reader that ${name} shows no plan and says what it needs`, async ($, on) => {
    const w = world()
    reader(on, w, out)
    const pane = await windowOf($, w)
    expect(await has(pane, /Could not read the plans\. It needs Node\.js 22\.18/)).toBe(true)
    expect(await pane.find({ type: 'Button', key: 'plan-w.md' } as any)).toBeUndefined()
    await pane.unmount()
  })

test('a narrow window cuts the text to its width and keeps the name a button', async ($, on) => {
  const w = world()
  reader(on, w, json(answer({ rows: [{ ...ROWS[2], file: `${'long-name-'.repeat(6)}.md`, next: 'word '.repeat(23).trim() }], open: 1, waiting: 0 })))
  const pane = await windowOf($, w, 30)
  const name = (await pane.findAll({ type: 'Button' })).map((x: any) => x.text).find((t: string) => t !== 'Refresh')!
  expect(name.length).toBeLessThanOrEqual(30)
  const next = (await pane.find({ type: 'Text', text: /^word / }))?.text ?? ''
  expect(next.length > 0 && next.length <= 30).toBe(true)
  await pane.unmount()
})

test('the last item of the Tasks pane opens the window with one read, shows the count after it and sends nothing; it is there with no plan too', async ($, on) => {
  const w = world()
  const ran: string[][] = []
  const windows: string[] = []
  on('ui.open', (_: unknown, e: { id: string }) => {
    windows.push(e.id)
    return { value: undefined }
  })
  reader(on, w, json(answer()), ran)
  await start($, w)
  const pane = await $.ui.mount({ ...at(60), requestId: 'tasks', props: { ...at(60).props, title: 'Tasks' } })
  const label = async () => (await pane.find({ type: 'Button', key: 'open-plans' } as any))?.text
  expect(await label()).toBe('Open plans')
  expect(ran).toEqual([])
  await pane.press({ key: 'open-plans' } as any)
  await settle()
  expect(windows).toEqual(['plans'])
  expect(ran).toHaveLength(1)
  expect(await label()).toBe('Open plans 4')
  expect([...w.submitted, ...w.fills, ...w.goals]).toEqual([])
  await pane.unmount()
  delete w.store['bond:s1']
  const bare = await $.ui.mount({ ...at(60), requestId: 'tasks', props: { ...at(60).props, title: 'Tasks' } })
  expect(await bare.find({ type: 'Button', key: 'open-plans' } as any)).toBeDefined()
  await bare.unmount()
})
