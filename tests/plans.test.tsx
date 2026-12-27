// The Open plans window: what it draws from the reader's answer, and that a press fills the prompt box and sends nothing.
import { expect, test } from 'claude-code/testing'
import { engine, mount, NOW, nl, settle, start, world } from './world.ts'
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
type Out = { exitCode?: number; stdout?: string; stderr?: string; throws?: true }
// the reader is a program of its own (tests/plans.node.mjs): here its answer is given, over the world's own process.run
const reader = (on: any, w: World, out: Out, ran: string[][] = []) =>
  engine((event: string, hook: any) => {
    if (event !== 'process.run') return on(event, hook)
    return on(event, (h: unknown, e: { argv: readonly string[] }) => {
      if (!/open-plans\.mjs$/.test(e.argv[1] ?? '')) return hook(h, e)
      ran.push([...e.argv])
      if (out.throws === true) throw new Error('spawn node ENOENT')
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
  const rows = (await pane.findAll({ type: 'Button' })).map((x: any) => x.text).filter((t: string) => t !== 'Refresh' && t !== 'note')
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

// what the window says names the cause: Node.js only when the program could not start or the error is an old Node.js's. In
// step 20b it said "It needs Node.js 22.18 or newer" for a module error on Node.js 24, and sent the person the wrong way
const NODE = /It needs Node\.js 22\.18 or newer on your PATH\.$/
for (const [name, out, says, node] of [
  ['ends with exit 1 and no word', { exitCode: 1, ...json(answer()) }, /^Could not read the plans: the reader ended with exit 1\.$/, false],
  ['ends with a module error', { exitCode: 1, stderr: "file:///C:/p/scripts/open-plans.mjs:14\nimport { isPlanFile } from '../src/plans.ts'\n         ^^^^^^^^^^\nSyntaxError: The requested module '../src/plans.ts' does not provide an export named 'isPlanFile'\n    at ModuleJob._instantiate (node:internal/modules/esm/module_job:180:21)\n" }, /^Could not read the plans: SyntaxError: The requested module '\.\.\/src\/plans\.ts' does not provide an export named 'isPlanFile'$/, false],
  ['ends with its own error line', { exitCode: 2, stderr: 'open-plans: --dir needs a value\n' }, /^Could not read the plans: open-plans: --dir needs a value$/, false],
  ['ends with a long error', { exitCode: 1, stderr: `Error: ${'x'.repeat(300)}\n` }, /^Could not read the plans: Error: x{112}…$/, false],
  ['ends with the error of an old Node.js', { exitCode: 1, stderr: 'node:internal/modules/esm/get_format:189\n  throw new ERR_UNKNOWN_FILE_EXTENSION(ext, filepath);\n\nTypeError [ERR_UNKNOWN_FILE_EXTENSION]: Unknown file extension ".ts" for C:\\p\\src\\plans.ts\n' }, /^Could not read the plans\. It needs Node\.js 22\.18/, true],
  ['cannot start', { throws: true }, /^Could not read the plans: Node\.js did not start\. It needs Node\.js 22\.18/, true],
  ['prints something else', { stdout: 'not json' }, /^Could not read the plans: the reader's answer was not in its form\.$/, false],
  ['names a file out of the safe alphabet', json(answer({ rows: [{ ...ROWS[1], file: '../w.md' }] })), /^Could not read the plans: the reader's answer was not in its form\.$/, false],
  ['prints too much', { stdout: `${JSON.stringify(answer())}${' '.repeat(100_000)}` }, /^Could not read the plans: the reader's answer was not in its form\.$/, false],
] as [string, Out, RegExp, boolean][])
  test(`a reader that ${name} shows no plan and says why`, async ($, on) => {
    const w = world()
    reader(on, w, out)
    const pane = await windowOf($, w)
    expect([name, await has(pane, says)]).toEqual([name, true])
    expect([name, await has(pane, NODE)]).toEqual([name, node])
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

test('Tasks on the VS Code row opens Open plans beside it, Tasks in front, with one read; the Tasks pane has no button for it', async ($, on) => {
  const w = world()
  const ran: string[][] = []
  const windows: string[] = []
  on('ui.open', (_: unknown, e: { id: string }) => {
    windows.push(e.id)
    return { value: undefined }
  })
  reader(on, w, json(answer()), ran)
  await start($, w)
  const row = await mount($, 'vscode')
  expect(ran).toEqual([])
  await row.press({ key: 'tasks' } as any)
  await settle()
  // the window opened last is the one in front
  expect(windows).toEqual(['plans', 'tasks'])
  expect(ran).toHaveLength(1)
  expect([...w.submitted, ...w.fills, ...w.goals]).toEqual([])
  await row.unmount()
  const pane = await $.ui.mount({ ...at(60), requestId: 'tasks', props: { ...at(60).props, title: 'Tasks' } })
  expect(await pane.find({ type: 'Button', key: 'open-plans' } as any)).toBeUndefined()
  await pane.unmount()
})

test('each plan names the chat that holds it; a lease renewed in the last 30 minutes is marked live, a freed or an old one is not', async ($, on) => {
  const w = world()
  w.store['lease:c:/repo#checkout-fix.md'] = { session: 's9', token: 3, at: NOW - 5 * 60_000, title: 'k2-checkout-fix-3' }
  w.store['lease:c:/repo#search-index.md'] = { session: 's8', token: 1, at: 0, title: 'k4-search-index-1' }
  w.store['lease:c:/repo#parked.md'] = { session: 'abcdef12-3456', token: 1, at: NOW - 31 * 60_000 }
  reader(on, w, json(answer()))
  const pane = await windowOf($, w, 120)
  expect(await has(pane, /^k2-checkout-fix-3 · live$/)).toBe(true)
  expect(await has(pane, /^k4-search-index-1 · 2 h ago$/)).toBe(true)
  expect(await has(pane, /^chat abcdef12 · 3 d ago$/)).toBe(true)
  expect(await has(pane, 'this chat')).toBe(true)
  expect(await has(pane, /k4-search-index-1 · live|abcdef12 · live/)).toBe(false)
  expect([...w.submitted, ...w.fills, ...w.goals]).toEqual([])
  await pane.unmount()
})

test('a plan no chat holds shows its age alone, and a lease out of its bounds names nobody', async ($, on) => {
  const w = world()
  w.store['lease:c:/repo#search-index.md'] = { session: '', token: 1, at: NOW, title: 'x' }
  reader(on, w, json(answer()))
  const pane = await windowOf($, w, 120)
  expect(await has(pane, '2 h ago')).toBe(true)
  expect(await has(pane, /live/)).toBe(false)
  await pane.unmount()
})

test('with chat names a window too narrow for 20 columns of text puts the text on a line of its own', async ($, on) => {
  const w = world()
  w.store['lease:c:/repo#checkout-fix.md'] = { session: 's9', token: 3, at: NOW - 5 * 60_000, title: 'k2-checkout-fix-3' }
  w.store['lease:c:/repo#search-index.md'] = { session: 's8', token: 1, at: 0, title: 'k4-search-index-1' }
  reader(on, w, json(answer()))
  const pane = await windowOf($, w, 68)
  expect(await has(pane, '5. Connect the form to the API')).toBe(true)
  expect(await has(pane, '2. Build the index')).toBe(true)
  expect(await has(pane, /^k2-checkout-fix-3 · live$/)).toBe(true)
  const rows = (await pane.findAll({ type: 'Button' })).map((x: any) => x.text).filter((t: string) => t !== 'Refresh' && t !== 'note')
  expect(rows).toEqual(['checkout-fix', 'w', 'search-index', 'parked'])
  await pane.unmount()
})

test('the Plans button of the terminal row opens the window with one read and sends nothing', async ($, on) => {
  const w = world()
  const ran: string[][] = []
  const windows: string[] = []
  on('ui.open', (_: unknown, e: { id: string }) => {
    windows.push(e.id)
    return { value: undefined }
  })
  reader(on, w, json(answer()), ran)
  await start($, w)
  const row = await mount($, 'desktop')
  expect(ran).toEqual([])
  await row.press({ key: 'plans' } as any)
  await settle()
  expect(windows).toEqual(['plans'])
  expect(ran).toHaveLength(1)
  expect([...w.submitted, ...w.fills, ...w.goals]).toEqual([])
  await row.unmount()
})

test('a plan\'s note stands under its row with its date; one whose date has come says due, and a plan with none has no such line', async ($, on) => {
  const w = world()
  const rows = [
    { ...ROWS[3], note: 'send the papers', due: '2026-12-20', came: true },
    ROWS[1],
    { ...ROWS[2], note: 'wait for the supplier', due: '2026-12-27' },
    { file: 'bare.md', done: 0, total: 2, at: NOW - 3 * HOUR, next: '1. a', due: '2026-12-29' },
    { file: 'plain.md', done: 0, total: 2, at: NOW - 4 * HOUR, next: '1. b', note: 'after the audit' },
  ]
  reader(on, w, json(answer({ rows, open: 5, waiting: 1 })))
  for (const cols of [120, 48]) {
    const pane = await windowOf($, w, cols)
  // the plans with a note stand under the fold, which stays as it was left
  if (((await pane.find({ type: 'Button', key: 'fold-aside' } as any))?.text ?? '').startsWith('▸')) await pane.press({ key: 'fold-aside' } as any)
  await settle()
    expect([cols, await has(pane, /^due 2026-12-20 · send the papers$/)]).toEqual([cols, true])
    expect([cols, await has(pane, /^note: 2026-12-27 · wait for the supplier$/)]).toEqual([cols, true])
    expect([cols, await has(pane, /^note: 2026-12-29$/)]).toEqual([cols, true])
    expect([cols, await has(pane, /^note: after the audit$/)]).toEqual([cols, true])
    expect([cols, (await pane.findAll({ type: 'Text', text: /^(note:|due )/ } as any)).length]).toEqual([cols, 4])
    await pane.unmount()
  }
})

test('a note out of its bounds in the reader\'s answer shows no plan at all', async ($, on) => {
  const w = world()
  reader(on, w, json(answer({ rows: [{ ...ROWS[1], note: 'x'.repeat(121) }], open: 1, waiting: 0 })))
  const pane = await windowOf($, w)
  expect(await has(pane, /^Could not read the plans/)).toBe(true)
  expect((await pane.findAll({ type: 'Button' })).map((x: any) => x.text)).toEqual(['Refresh'])
  await pane.unmount()
})

test('each plan has a note button: a press puts the note line of that plan in the prompt box, with the note it has, and sends nothing', async ($, on) => {
  const w = world()
  reader(on, w, json(answer({ rows: [ROWS[1], { ...ROWS[2], note: 'wait for the supplier', due: '2026-12-27' }, { ...ROWS[3], due: '2026-12-29' }], open: 3, waiting: 0 })))
  const pane = await windowOf($, w, 120)
  // the plans with a note stand under the fold, which stays as it was left
  if (((await pane.find({ type: 'Button', key: 'fold-aside' } as any))?.text ?? '').startsWith('▸')) await pane.press({ key: 'fold-aside' } as any)
  await settle()
  await pane.press({ key: 'note-search-index.md' } as any)
  await pane.press({ key: 'note-parked.md' } as any)
  await pane.press({ key: 'note-w.md' } as any)
  await settle()
  expect(w.fills).toEqual(['note .task/search-index.md: 2026-12-27 · wait for the supplier', 'note .task/parked.md: 2026-12-29', 'note .task/w.md: '])
  expect([...w.submitted, ...w.goals]).toEqual([])
  w.box = 'a draft'
  await pane.press({ key: 'note-w.md' } as any)
  await settle()
  expect(w.fills).toHaveLength(3)
  expect(w.toasts.some((t: string) => /draft/.test(t))).toBe(true)
  await pane.unmount()
})

test('a plan with a note or with no change for 7 days stands under a closed fold; a press opens it', async ($, on) => {
  const w = world()
  const rows = [
    { file: 'fresh.md', done: 1, total: 3, at: NOW - HOUR, next: '2. Go on' },
    { file: 'came.md', done: 1, total: 3, at: NOW - HOUR, next: '2. Send', note: 'send the papers', due: '2026-12-01', came: true },
    { file: 'noted.md', done: 1, total: 3, at: NOW - HOUR, next: '2. Wait', note: 'wait for the supplier' },
    { file: 'old.md', done: 0, total: 1, at: NOW - 8 * 24 * HOUR, hold: 'a key' },
  ]
  reader(on, w, json(answer({ rows, open: 4, waiting: 1 })))
  const pane = await windowOf($, w)
  const there = async (f: string) => (await pane.find({ type: 'Button', key: `plan-${f}` } as any)) !== undefined
  expect([await there('fresh.md'), await there('came.md'), await there('noted.md'), await there('old.md')]).toEqual([true, true, false, false])
  expect((await pane.find({ type: 'Button', key: 'fold-aside' } as any))?.text).toBe('▸ Put aside 2')
  await pane.press({ key: 'fold-aside' } as any)
  await settle()
  expect([await there('noted.md'), await there('old.md')]).toEqual([true, true])
  expect(await has(pane, 'note: wait for the supplier')).toBe(true)
  await pane.unmount()
})
