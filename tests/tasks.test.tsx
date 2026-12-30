// The Tasks pane: the plan's heading and bar, the one bright current step, then Then and Waiting, with Done and Findings closed.
import { expect, test } from 'claude-code/testing'
import { paneList } from '../src/plan.ts'
import { AUTO, block, engine, nl, start, turn, type World, world } from './world.ts'

const tasksPane = ($: any, bodyColumns = 60) =>
  $.ui.mount({ plugin: 'taskpass', surface: 'vscode', component: 'Pane', requestId: 'tasks', props: { title: 'Tasks', isFocused: false, bodyColumns, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} } } as any)
const textsOf = async (pane: any): Promise<string[]> => (await pane.findAll({ type: 'Text' } as any)).map((x: any) => x.text as string)
const find = (pane: any, type: string, key: string) => pane.find({ type, key } as any)
const open = async ($: any, on: any, lines: string[], bodyColumns?: number, over: Partial<World> = {}) => {
  const w = world({ file: lines.join(nl), ...over })
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  engine(on, w)
  await start($, w)
  return { w, pane: await tasksPane($, bodyColumns) }
}
const box = (n: number, text: string, done = false) => `- [${done ? 'x' : ' '}] ${n}. ${text}`
const LOGIN = [
  '# Login page',
  '',
  ...['Set up', 'Draw it', 'Build the form', 'Check the input'].map((t, i) => box(i + 1, t, true)),
  box(5, 'Connect the form to the API'),
  box(6, 'Write the tests'),
  box(7, 'Add the error page'),
  box(8, 'Turn it on for users (on hold: after the review)'),
  box(9, 'Tell the team (on hold: after step 8)'),
  '',
  '## Findings',
  '- [ ] F1 slow on a phone',
  '- [ ] F2 no focus ring',
  '- [x] F3 wrong colour',
  '',
]

test('the pane reads heading, count and bar, path, Now, Then, Waiting, then Done and Findings closed', async ($, on) => {
  const { pane } = await open($, on, LOGIN)
  const texts = await textsOf(pane)
  const at = (re: RegExp) => texts.findIndex(t => re.test(t))
  const order = [/^Login page$/, /^4\/9 {2}████░░░░░$/, /^\.task\/w\.md$/, /^Now$/, /^5\. Connect the form to the API$/, /^Then$/, /^6\. Write the tests$/, /^7\. Add the error page$/, /^Waiting$/, /^8\. Turn it on for users$/, /^ · on hold: after the review$/, /^9\. Tell the team$/].map(at)
  expect(order).not.toContain(-1)
  expect(order).toEqual([...order].sort((a, b) => a - b))
  expect(JSON.stringify(await pane.find({ type: 'Text', text: /^Login page$/ }))).toContain('"bold":true')
  expect(JSON.stringify(await pane.find({ type: 'Text', text: /^\.task\/w\.md$/ }))).toContain('"dimColor":true')
  // each step in its own section
  expect(JSON.stringify(await find(pane, 'Box', 'tasks-now'))).toContain('Connect the form')
  expect(JSON.stringify(await find(pane, 'Box', 'tasks-then'))).toContain('Write the tests')
  expect(JSON.stringify(await find(pane, 'Box', 'tasks-waiting'))).toContain('after the review')
  // the closed parts are one button each, their rows not drawn
  expect((await find(pane, 'Button', 'fold-done'))?.text).toBe('▸ Done 4')
  expect((await find(pane, 'Button', 'fold-findings'))?.text).toBe('▸ Findings ⚠2')
  expect(at(/^1\. Set up$/)).toBe(-1)
  expect(at(/^F1 slow/)).toBe(-1)
  await pane.unmount()
})

test('the current step is the one bright line: the only mark, bold, and every other step is dim', async ($, on) => {
  const { pane } = await open($, on, LOGIN)
  expect(await pane.findAll({ type: 'Text', text: /^● $/ })).toHaveLength(1)
  const now = JSON.stringify(await find(pane, 'Box', 'tasks-now'))
  expect(now).toContain('● ')
  const step = JSON.stringify(await pane.find({ type: 'Text', text: /^5\. Connect/ }))
  expect(step).toContain('"bold":true')
  expect(step).not.toContain('"dimColor":true')
  for (const re of [/^6\. Write/, /^7\. Add/, /^8\. Turn/, /^9\. Tell/]) {
    const row = JSON.stringify(await pane.find({ type: 'Text', text: re }))
    expect(row).toContain('"dimColor":true')
    expect(row).not.toContain('"bold":true')
  }
  await pane.unmount()
})

test('a press opens Done or Findings and the next one closes it; another plan starts closed', async ($, on) => {
  const { w, pane } = await open($, on, LOGIN)
  await pane.press({ key: 'fold-done' } as any)
  expect((await find(pane, 'Button', 'fold-done'))?.text).toBe('▾ Done 4')
  expect((await find(pane, 'Button', 'fold-findings'))?.text).toBe('▸ Findings ⚠2')
  expect(await pane.find({ type: 'Text', text: /^● 1\. Set up$/ })).toBeDefined()
  await pane.press({ key: 'fold-findings' } as any)
  const texts = await textsOf(pane)
  const at = (re: RegExp) => texts.findIndex(t => re.test(t))
  expect(at(/^F1 slow on a phone$/)).toBeGreaterThan(at(/^4\. Check the input$/))
  expect(at(/^F3 wrong colour$/)).toBeGreaterThan(at(/^F2 no focus ring$/))
  // it stays open over a turn
  await $.turn.complete(turn)
  expect((await find(pane, 'Button', 'fold-done'))?.text).toBe('▾ Done 4')
  await pane.press({ key: 'fold-done' } as any)
  expect(await pane.find({ type: 'Text', text: /^● 1\. Set up$/ })).toBeUndefined()
  expect((await find(pane, 'Button', 'fold-findings'))?.text).toBe('▾ Findings ⚠2')
  // a press here fills and sends nothing
  expect([w.fills, w.submitted]).toEqual([[], []])
  w.fileName = 'other.md'
  w.store['bond:s1'] = { file: 'other.md', at: 0 }
  await $.turn.complete(turn)
  expect(await pane.find({ type: 'Text', text: '.task/other.md' })).toBeDefined()
  expect((await find(pane, 'Button', 'fold-findings'))?.text).toBe('▸ Findings ⚠2')
  await pane.unmount()
})

test('an open step after the current one is cut to one line, its press still fills the whole text', async ($, on) => {
  const long = 'Write the tests for each field of the form and for the way back from the error page'
  const { w, pane } = await open($, on, ['# w', box(1, long), box(2, long)], 40)
  expect(await pane.find({ type: 'Text', text: `1. ${long}` })).toBeDefined()
  expect(await pane.find({ type: 'Text', text: `2. ${long}` })).toBeUndefined()
  const row = (await textsOf(pane)).find(t => t.startsWith('2. Write'))
  expect(row?.endsWith('…')).toBe(true)
  expect((row?.length ?? 99) <= 29).toBe(true)
  await pane.press({ key: 'task-1' } as any)
  expect(w.fills).toEqual([`/goal ${long} (or stop after 20 turns)`])
  await pane.unmount()
})

test('a narrow pane puts each label over its rows and cuts the heading to one line; a wide one puts it beside them', async ($, on) => {
  const { pane } = await open($, on, ['# A login page that works on every phone there is', ...LOGIN.slice(1)], 24)
  const texts = await textsOf(pane)
  const head = texts[0] as string
  expect(head.startsWith('A login page')).toBe(true)
  expect(head.endsWith('…')).toBe(true)
  expect(head.length <= 24).toBe(true)
  const row = texts.find(t => t.startsWith('6. Write'))
  expect((row?.length ?? 99) <= 22).toBe(true)
  for (const key of ['tasks-now', 'tasks-then', 'tasks-waiting']) expect([key, (await find(pane, 'Box', key))?.props.flexDirection]).toEqual([key, 'column'])
  await pane.unmount()
  const wide = await tasksPane($, 60)
  expect((await find(wide, 'Box', 'tasks-now'))?.props.flexDirection).toBe('row')
  await wide.unmount()
  // a width the host does not give, or a wrong one, still draws
  for (const bad of [undefined, Number.NaN, -5, 1e9]) {
    const p = await tasksPane($, bad as any)
    expect(await p.find({ type: 'Text', text: /^5\. Connect/ })).toBeDefined()
    await p.unmount()
  }
})

test('a plan with no step yet: its heading and path, what to add, no bar, no section, no fold', async ($, on) => {
  const { pane } = await open($, on, ['# Login page', '', 'Goal: a page people can log in on', ''])
  const texts = await textsOf(pane)
  expect(texts[0]).toBe('Login page')
  expect(texts).toContain('.task/w.md')
  expect(texts.some(t => t.startsWith('No task list.'))).toBe(true)
  expect(texts.some(t => /[█░]|^(?:Now|Then|Waiting)$/.test(t))).toBe(false)
  for (const key of ['fold-done', 'fold-findings']) expect(await find(pane, 'Button', key)).toBeUndefined()
  await pane.unmount()
})

test('a plan with no heading takes its file name; a section heading, one in a code block or a bare # is none', async ($, on) => {
  const { w, pane } = await open($, on, ['## Steps', box(1, 'a')])
  expect((await textsOf(pane)).slice(0, 1)).toEqual(['w'])
  for (const head of [['```', '# in a fence', '```'], ['# '], ['# ** **'], ['# Findings', '- [ ] F1'], ['####### seven'], ['#tag']]) {
    w.file = [...head, '', '## Steps', box(1, 'a')].join(nl)
    await $.turn.complete(turn)
    expect([head[0], (await textsOf(pane))[0]]).toEqual([head[0], 'w'])
  }
  await pane.unmount()
})

test('the heading is text from a file: marks, control and direction characters go, and it is bounded', () => {
  const c = (...n: number[]) => String.fromCharCode(...n)
  const title = (head: string) => paneList([head, box(1, 'a')].join(nl)).title
  expect(title('# **Login** `page` ##')).toBe('Login page')
  expect(title('#\tLogin page')).toBe('Login page')
  expect(title(`# Log${c(0x1b)}[31min${c(0x9b)} pa${c(0x202e)}ge${c(0x2066, 0x200b, 0xfeff)}`)).toBe('Log [31min page')
  expect(title('# <b>x</b> [a](javascript:b)')).toBe('<b>x</b> [a](javascript:b)')
  expect(title('# HANDOFF')).toBe('HANDOFF')
  const long = title(`# ${'word '.repeat(100_000)}`)
  expect((long?.length ?? 999) <= 120).toBe(true)
  expect(long?.endsWith('…')).toBe(true)
  const t0 = Date.now()
  title(`# ${' '.repeat(500_000)}#`)
  title(`# a${' #'.repeat(250_000)} b`)
  expect(Date.now() - t0 < 1_000).toBe(true)
})

test('every step on hold: Now says so, all of them wait with their reason, no Then', async ($, on) => {
  const { pane } = await open($, on, ['# w', box(1, 'a', true), box(2, 'b (on hold: the owner)'), box(3, 'c (on hold: the review)')])
  const texts = await textsOf(pane)
  expect(texts).toContain('Nothing: every open step is on hold')
  expect(texts).not.toContain('Then')
  expect(await pane.findAll({ type: 'Text', text: /^● $/ })).toHaveLength(0)
  const wait = JSON.stringify(await find(pane, 'Box', 'tasks-waiting'))
  for (const s of ['2. b', 'the owner', '3. c', 'the review']) expect(wait).toContain(s)
  await pane.unmount()
})

test('a plan that waits for another plan has no current step: every open one waits and says for which, until that one is closed', async ($, on) => {
  const plan = ['# w', '', 'Blocked-by: s4', '', '## Steps', box(1, 'a', true), box(2, 'b'), '  - [ ] 2a. sub', box(3, 'c (on hold: the owner)'), '', '## Findings', '- [ ] F1 a crack', '- [x] F2 old'].join(nl)
  const other = (done: boolean) => ['# s4', box(1, 'x', done)].join(nl)
  const { w, pane } = await open($, on, [], 60, { files: { 'w.md': plan, 's4·first.md': other(false) } })
  const texts = await textsOf(pane)
  expect(texts).toContain('Nothing: every open step is on hold')
  expect(texts).not.toContain('Then')
  expect(await pane.findAll({ type: 'Text', text: /^● $/ })).toHaveLength(0)
  expect(texts.filter(t => t.startsWith(' · on hold: '))).toEqual([' · on hold: Blocked-by s4', ' · on hold: the owner'])
  await pane.press({ key: 'fold-findings' } as any)
  expect(JSON.stringify(await find(pane, 'Box', 'tasks-findings'))).toContain('Blocked-by s4')
  w.files = { 'w.md': plan, 's4·first.md': other(true) }
  await $.turn.complete(turn)
  expect(JSON.stringify(await find(pane, 'Box', 'tasks-now'))).toContain('2a. sub')
  expect(await textsOf(pane)).not.toContain(' · on hold: Blocked-by s4')
  await pane.unmount()
})

test('every step done: a full bar, Now says so, no Then and no Waiting, Done closed', async ($, on) => {
  const { w, pane } = await open($, on, ['# w', ...Array.from({ length: 23 }, (_, i) => box(i + 1, 'x', true))])
  const texts = await textsOf(pane)
  expect(texts).toContain(`23/23  ${'█'.repeat(10)}`)
  expect(texts).toContain('Nothing: every step is done')
  for (const t of ['Then', 'Waiting']) expect(texts).not.toContain(t)
  expect((await find(pane, 'Button', 'fold-done'))?.text).toBe('▸ Done 23')
  expect(await find(pane, 'Button', 'fold-findings')).toBeUndefined()
  // over 10 steps the bar has 10 cells: one step done shows, one left is seen
  for (const [done, bar] of [[0, '░'.repeat(10)], [1, `█${'░'.repeat(9)}`], [22, `${'█'.repeat(9)}░`]] as const) {
    w.file = ['# w', ...Array.from({ length: 23 }, (_, i) => box(i + 1, 'x', i < done))].join(nl)
    await $.turn.complete(turn)
    expect(await textsOf(pane)).toContain(`${done}/23  ${bar}`)
  }
  await pane.unmount()
})

test('the steps done and a finding left: the finding is the current work; held findings alone say so', async ($, on) => {
  const { w, pane } = await open($, on, ['# w', box(1, 'a', true), '## Findings', '- [ ] F1 later (on hold: the review)', '- [ ] F2 fix me', '- [x] F3 old'])
  const now = JSON.stringify(await find(pane, 'Box', 'tasks-now'))
  expect(now).toContain('F2 fix me')
  expect(now).not.toContain('F1')
  expect((await find(pane, 'Button', 'fold-findings'))?.text).toBe('▸ Findings ⚠2')
  await pane.press({ key: 'now-finding' } as any)
  expect(w.fills).toEqual(['/goal F2 fix me (or stop after 20 turns)'])
  w.file = w.file.replace('- [ ] F2', '- [x] F2')
  await $.turn.complete(turn)
  expect(await textsOf(pane)).toContain('Nothing: every open finding is on hold')
  w.file = w.file.replace('- [ ] F1', '- [x] F1')
  await $.turn.complete(turn)
  expect((await find(pane, 'Button', 'fold-findings'))?.text).toBe('▸ Findings 3')
  await pane.unmount()
})

test('a sub-box is the current work: its step stands dim over it, the next sub-boxes go under Then', async ($, on) => {
  const { pane } = await open($, on, ['# w', box(1, 'Build the form'), '  - [x] 1a', '  - [ ] 1b', '  - [ ] 1c', box(2, 'Next one')])
  const now = JSON.stringify(await find(pane, 'Box', 'tasks-now'))
  expect(now.indexOf('1b')).toBeGreaterThan(now.indexOf('Build the form'))
  expect(now).not.toContain('1c')
  expect(JSON.stringify(await pane.find({ type: 'Text', text: /^1b$/ }))).toContain('"bold":true')
  expect(JSON.stringify(await pane.find({ type: 'Text', text: /^1\. Build/ }))).toContain('"dimColor":true')
  const then = JSON.stringify(await find(pane, 'Box', 'tasks-then'))
  expect(then.indexOf('1c')).toBeGreaterThan(-1)
  expect(then.indexOf('Next one')).toBeGreaterThan(then.indexOf('1c'))
  await pane.unmount()
})

test('a step whose open sub-boxes all wait is waiting too, and the open sub-box of a held step is not next', async ($, on) => {
  const { pane } = await open($, on, ['# w', box(1, 'Ship it'), '  - [ ] 1a (on hold: the key)', box(2, 'Announce (on hold: the date)'), '  - [ ] 2a text', box(3, 'Clean up')])
  expect(JSON.stringify(await find(pane, 'Box', 'tasks-now'))).toContain('Clean up')
  expect(await find(pane, 'Box', 'tasks-then')).toBeUndefined()
  const wait = JSON.stringify(await find(pane, 'Box', 'tasks-waiting'))
  for (const s of ['1. Ship it', '1a', 'the key', '2. Announce', 'the date', '2a text']) expect(wait).toContain(s)
  await pane.unmount()
})

test('40 rows at most: the current work always has one, and each part names what it leaves out', async ($, on) => {
  const held = (n: number) => Array.from({ length: n }, (_, i) => box(i + 1, `h${i + 1} (on hold: x)`))
  const rows = (text: string[]) => paneList(text.join(nl))
  // the current step sits past 45 held ones
  const late = rows(['# w', ...held(45), box(46, 'go')])
  expect(late.steps).toHaveLength(40)
  expect(late.steps.filter(t => t.now).map(t => t.text)).toEqual(['46. go'])
  expect(late.hidden).toBe(6)
  // no step to send, 45 held: the finding that is next keeps its row
  const f = rows(['# w', ...held(45), '## Findings', '- [ ] F1'])
  expect([f.steps.length, f.findings.map(t => [t.text, t.now])]).toEqual([39, [['F1', true]]])

  const { pane } = await open($, on, ['# w', ...Array.from({ length: 90 }, (_, i) => box(i + 1, `s${i + 1}`, i < 45)), '## Findings', '- [ ] F1'])
  // the 40 first open steps, 5 left out; no room for Done and Findings rows, so each says how many it holds
  expect(await pane.findAll({ type: 'Button', text: /^(?:● | {2})\d+\. s\d+$/ } as any)).toHaveLength(40)
  expect(JSON.stringify(await find(pane, 'Box', 'tasks-then'))).toContain('+5 more')
  await pane.press({ key: 'fold-done' } as any)
  await pane.press({ key: 'fold-findings' } as any)
  expect(JSON.stringify(await find(pane, 'Box', 'tasks-done'))).toContain('+45 more')
  expect(JSON.stringify(await find(pane, 'Box', 'tasks-findings'))).toContain('+1 more')
  await pane.unmount()
})

test('a live Next with every box checked is the current work', async ($, on) => {
  const { pane } = await open($, on, ['# w', box(1, 'a', true), '', block('ship it', '-')])
  expect(JSON.stringify(await find(pane, 'Box', 'tasks-now'))).toContain('Next (handoff): ship it')
  expect(await textsOf(pane)).not.toContain('Nothing: every step is done')
  await pane.unmount()
})
