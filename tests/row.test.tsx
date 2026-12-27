// The row in two boxes: what stands where, when the boxes are lit, and what never leaves its box on a narrow row.
import { expect, test } from 'claude-code/testing'
import { AUTO, bash, block, CHAT, engine, hasButton, label, mount, nl, NOW, PLAN, press, PROJECT, runWorld, start, turn, unbound, world } from './world.ts'

const BLUE = '#3794FF'
type El = { type: string; key?: string; props: Record<string, any>; children: unknown[]; text: string }
const isEl = (x: unknown): x is El => x !== null && typeof x === 'object' && 'type' in x
const elements = (x: { children?: unknown }): El[] => (Array.isArray(x.children) ? x.children.flat(9) : [x.children]).filter(isEl)
const box = async (band: any, key: string): Promise<El | undefined> => band.find({ type: 'Box', key })
// the ids of the items in a Box, in the order they are drawn
const items = async (band: any, key = 'row'): Promise<string[]> => {
  const json = JSON.stringify((await box(band, key)) ?? null)
  return [...json.matchAll(/"key":"tip-([a-z]+)"/g)].map(m => m[1]!).filter((id, i, all) => all.indexOf(id) === i)
}
const HOUR = 3_600_000
// a block older than the last commit
const oldBlock = (over = {}) => world({ headAt: NOW + HOUR, now: NOW + 2 * HOUR, ...over })

test('the order: the numbers, the mode box, the Auto box, what the person does by hand, the tools', async ($, on) => {
  const w = runWorld({ file: [block('x', '-'), PLAN].join(nl) })
  engine(on, w)
  await start($, w)
  const band = await mount($, 'vscode')
  expect(await items(band)).toEqual(['logo', 'ctx', 'msg', 'age', 'mode', 'step', 'oto', 'max', 'renew', 'accept', 'goal', 'tasks', 'newchat', 'sound', 'help'])
  expect(await items(band, 'row-now')).toEqual(['logo', 'ctx', 'msg', 'age'])
  expect(await items(band, 'row-mode')).toEqual(['mode', 'step'])
  expect(await items(band, 'row-auto')).toEqual(['oto', 'max', 'renew', 'accept'])
  expect(await items(band, 'row-tools')).toEqual(['sound', 'help'])
  expect((await box(band, 'row-mode'))?.text.replace(/\s+/g, ' ')).toBe('On · 150k')
  expect((await box(band, 'row-auto'))?.text.replace(/\s+/g, '')).toBe('Auto0/5+│Clear│☐Accept')
  await band.unmount()
})

test('a narrow row breaks between the boxes: the row wraps, a box does not and does not shrink', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  await bash($, 'ls')
  const band = await mount($, 'vscode')
  expect((await box(band, 'row'))?.props.flexWrap).toBe('wrap')
  for (const key of ['row-now', 'row-mode', 'row-auto', 'row-tools']) {
    const g = await box(band, key)
    expect([key, g?.props.flexWrap, g?.props.flexShrink]).toEqual([key, 'nowrap', 0])
  }
  // a child of the row is a group or one item on its own, so a break falls between two of them only
  for (const el of elements((await box(band, 'row'))!)) expect(String(el.key ?? el.props.key)).toMatch(/^(row|tip)-/)
  await band.unmount()
})

test('both boxes have a frame in VS Code; the desktop row has none', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  const band = await mount($, 'vscode')
  for (const key of ['row-mode', 'row-auto']) expect([key, (await box(band, key))?.props.borderStyle]).toEqual([key, 'round'])
  for (const key of ['row-now', 'row-tools']) expect([key, (await box(band, key))?.props.borderStyle]).toEqual([key, undefined])
  await band.unmount()
  const term = await mount($, 'desktop')
  expect((await box(term, 'row-mode'))?.text.replace(/\s+/g, ' ')).toBe('on · 150k')
  expect((await box(term, 'row-mode'))?.props.borderStyle).toBeUndefined()
  expect((await box(term, 'row-auto'))?.props.borderStyle).toBeUndefined()
  // a terminal has no tab to open, so there is no New tab / Clear to pick
  expect(await items(term, 'row-auto')).toEqual(['oto', 'max', 'accept'])
  await term.unmount()
})

const autoOff = (over = {}) => ({ on: false, max: 5, day: '', used: 0, lastAt: 0, ...over })
const button = async (band: any, key: string): Promise<El | undefined> => band.find({ type: 'Button', key })

// one button in both states, as Auto is: ticked it is lit, and the font patch makes its text green by its key
test('Accept is one button: lit while ticked, Auto on or off; with no tick a quiet one', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  const look = async (band: any) => {
    const b = await button(band, 'accept')
    return [b?.text, b?.props.variant, b?.props.dimColor]
  }
  for (const [accept, isOn] of [[true, true], [true, false], [false, true], [false, false]] as const) {
    w.store[AUTO] = { ...autoOff(accept ? { accept: true } : {}), on: isOn }
    await start($, w)
    const band = await mount($, 'vscode')
    expect([accept, isOn, ...(await look(band))]).toEqual([accept, isOn, ...(accept ? ['☑ Accept', 'primary', false] : ['☐ Accept', 'secondary', true])])
    expect(((await band.findAll({ type: 'Svg' })) as any[]).some(x => x.props.alt === 'Accept')).toBe(false)
    await band.unmount()
  }
})

// VS Code's new look gives a framed box 4 px above and below by itself and a button 2: a value of our own takes the place of the 4
test('a frame stands 3 px off what it holds: 1 px of its own above and below, 3 at the sides', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  const band = await mount($, 'vscode')
  for (const key of ['row-mode', 'row-auto']) {
    const p = (await box(band, key))?.props
    expect([key, p?.paddingY, p?.paddingX]).toEqual([key, 0.06, 0.43])
  }
  await band.unmount()
})

test('Auto off: the box is whole and dim, but for a ticked Accept', async ($, on) => {
  const w = runWorld()
  w.store[AUTO] = autoOff({ accept: true })
  engine(on, w)
  await start($, w)
  const band = await mount($, 'vscode')
  expect(await items(band, 'row-auto')).toEqual(['oto', 'max', 'renew', 'accept'])
  expect((await box(band, 'row-auto'))?.props.borderColor).toBe('promptBorder')
  for (const [key, dim] of [['oto', true], ['max', true], ['renew', true], ['accept', false]] as const) expect([key, (await button(band, key))?.props.dimColor]).toEqual([key, dim])
  await band.unmount()
})

test('Auto off: its settings take a press before it is on, and none of them sends', async ($, on) => {
  const w = runWorld()
  w.store[AUTO] = autoOff()
  engine(on, w)
  await start($, w)
  await press($, 'max')
  await press($, 'renew')
  await press($, 'accept')
  expect(w.store[AUTO]).toEqual(autoOff({ max: 10, accept: true }))
  expect((w.store[CHAT('s1')] as { renew: string }).renew).toBe('tab')
  expect(w.submitted).toEqual([])
})

test('Auto on: the Auto button and a ticked Accept are lit; the frame is the one of the box beside it', async ($, on) => {
  const w = runWorld()
  w.store[AUTO] = { ...autoOff({ accept: true }), on: true }
  engine(on, w)
  await start($, w)
  const band = await mount($, 'vscode')
  for (const key of ['row-mode', 'row-auto']) expect([key, (await box(band, key))?.props.borderColor]).toEqual([key, 'promptBorder'])
  expect((await button(band, 'oto'))?.props.variant).toBe('primary')
  for (const [key, dim] of [['oto', false], ['accept', false], ['max', true], ['renew', true]] as const) expect([key, (await button(band, key))?.props.dimColor]).toEqual([key, dim])
  await band.unmount()
})

test('an unbound chat: a dim box with Auto and the renew choice; the daily limit and Accept wait for a plan file', async ($, on) => {
  const w = unbound({ msg: 40_000 })
  engine(on, w)
  await start($, w)
  const band = await mount($, 'vscode')
  expect(await items(band)).toEqual(['logo', 'ctx', 'msg', 'age', 'mode', 'step', 'oto', 'renew', 'goal', 'tasks', 'sound', 'help'])
  expect((await box(band, 'row-auto'))?.text.replace(/\s+/g, '')).toBe('Auto│Clear')
  expect((await box(band, 'row-auto'))?.props.borderColor).not.toBe(BLUE)
  expect(((await band.find({ type: 'Button', key: 'oto' } as any)) as any)?.props.dimColor).toBe(true)
  expect(await band.find({ type: 'Text', text: /^h -$/ })).toBeDefined()
  await band.unmount()
})

test('mode Off: c and m, the mode alone in its box, no Auto box, and the sound', async ($, on) => {
  const w = runWorld()
  w.store[CHAT('s1')] = { mode: 'off', threshold: 50_000, renew: 'clear', at: 1 }
  engine(on, w)
  await start($, w)
  const band = await mount($, 'vscode')
  expect(await items(band)).toEqual(['logo', 'ctx', 'msg', 'mode', 'sound'])
  expect((await box(band, 'row-mode'))?.text.trim()).toBe('Off')
  expect(await box(band, 'row-auto')).toBeUndefined()
  await band.unmount()
})

for (const mode of ['all', 'over']) {
  test(`stored as ${mode}: h is a number under the threshold, Save handoff in its place past it with an old block`, async ($, on) => {
    const w = oldBlock({ msg: 40_000 })
    w.store[CHAT('s1')] = { mode, threshold: 150_000, renew: 'tab', at: 1 }
    engine(on, w)
    await start($, w)
    let band = await mount($, 'vscode')
    expect(await items(band, 'row-now')).toEqual(['logo', 'ctx', 'msg', 'age'])
    expect(await band.find({ type: 'Text', text: /^h 2h/ })).toBeDefined()
    expect(await button(band, 'handoff')).toBeUndefined()
    await band.unmount()
    w.msg = 160_000
    await $.turn.complete(turn)
    band = await mount($, 'vscode')
    expect(await items(band, 'row-now')).toEqual(['logo', 'ctx', 'msg', 'handoff'])
    expect((await button(band, 'handoff'))?.text).toBe('Save handoff')
    // the label has no room for the age, its hint has
    expect((await box(band, 'hint-handoff'))?.text).toContain('h 2h')
    await band.press({ key: 'handoff' } as any)
    expect(w.submitted).toEqual(['HANDOFF'])
    await band.unmount()
  })

  test(`stored as ${mode}: reads as On with its own threshold and renew, and a click on another item leaves the word`, async ($, on) => {
    const w = world({ msg: 40_000 })
    w.store[PROJECT] = { mode: 'off', threshold: 250_000, renew: 'tab', at: 1 }
    w.store[CHAT('s1')] = { mode, threshold: 300_000, renew: 'clear', at: 1 }
    engine(on, w)
    await start($, w)
    expect([await label($, 'mode'), await label($, 'step'), await label($, 'renew')]).toEqual(['On', '300k', 'Clear'])
    await press($, 'step')
    expect(w.store[CHAT('s1')]).toEqual({ mode, threshold: 400_000, renew: 'clear', at: NOW })
  })

  test(`stored as ${mode}: a press goes to Off and back to On in a word an older version reads, never "on"`, async ($, on) => {
    const w = world({ msg: 40_000 })
    w.store[CHAT('s1')] = { mode, threshold: 300_000, renew: 'clear', at: 1 }
    engine(on, w)
    await start($, w)
    await press($, 'mode')
    expect(await label($, 'mode')).toBe('Off')
    for (const key of [CHAT('s1'), PROJECT]) expect(w.store[key]).toEqual({ mode: 'off', threshold: 300_000, renew: 'clear', at: NOW })
    await press($, 'mode')
    expect(await label($, 'mode')).toBe('On')
    for (const key of [CHAT('s1'), PROJECT]) expect(w.store[key]).toEqual({ mode: 'over', threshold: 300_000, renew: 'clear', at: NOW })
  })
}

test('no Save handoff with a fresh block, with a subagent at work, or in mode Off', async ($, on) => {
  const w = oldBlock({ headAt: NOW - HOUR })
  engine(on, w)
  await start($, w)
  expect([await hasButton($, 'handoff'), await hasButton($, 'newchat')]).toEqual([false, true])
  w.headAt = NOW + HOUR
  w.agents = [{ id: 'a', status: 'running' }]
  await $.turn.complete(turn)
  expect(await hasButton($, 'handoff')).toBe(false)
  w.agents = []
  await $.turn.complete(turn)
  expect(await hasButton($, 'handoff')).toBe(true)
  w.store[CHAT('s1')] = { mode: 'off', threshold: 150_000, renew: 'tab', at: 1 }
  await start($, w)
  expect(await hasButton($, 'handoff')).toBe(false)
})

test('the help names the mode On / Off and no word of the three old modes', async ($, on) => {
  const w = world()
  engine(on, w)
  await start($, w)
  const pane = await $.ui.mount({ plugin: 'taskpass', surface: 'vscode', component: 'Pane', requestId: 'help', props: { title: 'taskpass help', isFocused: false, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} } } as any)
  expect((await pane.find({ type: 'Box', key: 'help-mode' } as any))?.text).toContain('On / Off')
  expect((await pane.find({ type: 'Box', key: 'help-handoff' } as any))?.text).toContain('Save handoff')
  expect(await pane.find({ type: 'Text', text: /Always keeps|Over turns|Always \/ Over/ })).toBeUndefined()
  await pane.unmount()
  // the hover line of the mode says what is on now
  const band = await mount($, 'vscode')
  expect((await box(band, 'hint-mode'))?.text).toContain('Now On.')
  await band.unmount()
})

test('the desktop row, which draws no Tasks, has a Plans button before the sound; VS Code keeps the open plans in Tasks', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  const term = await mount($, 'desktop')
  expect(await items(term, 'row-tools')).toEqual(['plans', 'sound', 'help'])
  // the plan's step count names it, as Tasks does in VS Code
  expect((await term.find({ type: 'Button', key: 'plans' } as any))?.text).toBe('1/3')
  await term.unmount()
  const band = await mount($, 'vscode')
  expect(await items(band, 'row-tools')).toEqual(['sound', 'help'])
  expect(await band.find({ type: 'Button', key: 'plans' } as any)).toBeUndefined()
  await band.unmount()
})

// a terminal Button is drawn as [ label ]: with 9 of them the row is mostly brackets and breaks into two lines (Ali 2026-12-23,
// his picture). Plain there: the label alone, the focus still inverts it. VS Code draws its own buttons and stays as it is
test('the desktop row draws its buttons with no brackets; VS Code keeps its own', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  const term = await mount($, 'desktop')
  const plain = ((await term.findAll({ type: 'Button' } as any)) as any[]).map(b => [String(b.key ?? b.props.key), b.props.plain])
  expect(plain.length).toBeGreaterThan(3)
  expect(plain.filter(([, v]) => v !== true)).toEqual([])
  await term.unmount()
  const band = await mount($, 'vscode')
  expect(((await band.findAll({ type: 'Button' } as any)) as any[]).filter(b => b.props.plain !== undefined)).toEqual([])
  await band.unmount()
})

// a terminal has one text size, so the row cannot be drawn smaller there (Ali 2026-12-23 asked for small characters): its labels
// are lower case and the calm message count is dim; a count past the threshold keeps its colour. VS Code stays as it is
test('the desktop row is lower case and its calm count is dim; VS Code keeps its labels', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  const term = await mount($, 'desktop')
  const labels = ((await term.findAll({ type: 'Button' } as any)) as any[]).map(b => String(b.text))
  expect(labels).toContain('on')
  expect(labels).toContain('1/3')
  expect(labels.filter(x => x !== x.toLowerCase())).toEqual([])
  expect((await term.find({ type: 'Text', text: /^m / } as any))?.props.dimColor).toBe(true)
  await term.unmount()
  const band = await mount($, 'vscode')
  expect((await band.find({ type: 'Button', key: 'mode' } as any))?.text).toBe('On')
  expect((await band.find({ type: 'Text', text: /^m / } as any))?.props.dimColor).not.toBe(true)
  await band.unmount()
})

test('Off draws no Plans button on the desktop row', async ($, on) => {
  const w = runWorld()
  w.store[CHAT('s1')] = { mode: 'off', threshold: 150_000, renew: 'tab', at: 1 }
  engine(on, w)
  await start($, w)
  expect(await hasButton($, 'plans', 'desktop')).toBe(false)
})
