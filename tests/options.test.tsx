// The plugin's own options (userConfig) and what turns off without Windows or VS Code.
import { expect, test } from 'claude-code/testing'
import { askLines, askMark, saneMark as saneAskMark } from '../src/block.ts'
import { ASK, AUTO, clears, drain, engine, nl, planWorld, press, PROJECT, runWorld, sent, settle, slot, start, turn, world } from './world.ts'

const section = async ($: any): Promise<string> => {
  const r: any = await $.prompt.compose({ model: 'm', promptModel: 'm', surfaces: [], tools: [], outputStyle: null, traits: [] })
  return r.sections.find((x: { id: string }) => x.id === 'taskpass:turn-block').text
}
const patches = (w: { runs?: string[][] }) => (w.runs ?? []).filter(a => /patch-font\.mjs$/.test(a[1] ?? ''))

test('question_mark: Question: by default, in the system prompt and in what is read as a question', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  expect(await section($)).toContain('`Question: [reversible]`')
  await $.turn.complete({ ...turn, answer: ASK('A') })
  await drain()
  expect(sent(w)).toEqual([])
  expect(w.toasts).toEqual(['taskpass: Auto waiting for you: a question'])
})

test('question_mark: the person\'s own sign takes its place', { options: { question_mark: '❗' } } as any, async ($: any, on: any) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  const text = await section($)
  expect(text).toContain('`❗ [reversible]`')
  expect(text).not.toContain('Question:')
  await $.turn.complete({ ...turn, answer: ['Done.', '', '❗ I recommend: A'].join(nl) })
  await drain()
  expect(sent(w)).toEqual([])
  expect(w.toasts).toEqual(['taskpass: Auto waiting for you: a question'])
})

test('question_mark: 1 to 16 characters on one line, else the default', () => {
  expect(askMark()).toBe('Question:')
  expect(askLines(['a', 'Question: b?'].join(nl))).toEqual(['Question: b?'])
  expect(saneAskMark(' ❗ ')).toBe('❗')
  expect(saneAskMark('x'.repeat(16))).toBe('x'.repeat(16))
  for (const bad of ['', '  ', 'x'.repeat(17), 'a' + nl + 'b', 'a`b', '<!--', 7, null, undefined, {}]) expect(saneAskMark(bad)).toBe('Question:')
})

test('font_patch is off by default: nothing touches the VS Code extension', async ($, on) => {
  const w = world()
  engine(on, w)
  await start($, w)
  await settle()
  expect(patches(w)).toEqual([])
})

test('font_patch on: the script runs once at the start on VS Code; a failure is one toast', { options: { font_patch: true } } as any, async ($: any, on: any) => {
  const w = world({ fails: 'no Claude Code extension found' })
  engine(on, w)
  await start($, w)
  await settle()
  expect(patches(w).length).toBe(1)
  expect(w.toasts).toEqual(['taskpass: the font patch did not run: no Claude Code extension found'])
})

test('font_patch on, no VS Code: nothing runs', { options: { font_patch: true } } as any, async ($: any, on: any) => {
  const w = world({ surfaces: ['terminal'] })
  engine(on, w)
  await start($, w)
  await settle()
  expect(patches(w)).toEqual([])
})

test('no new tab off Windows: the renewal holds with its reason and starts no process; Auto stays on', async ($, on) => {
  const w = planWorld({ platform: 'macos' })
  w.store[PROJECT] = { mode: 'over', threshold: 50_000, renew: 'tab', at: 1 }
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  expect(w.opened).toEqual([])
  expect(slot(w, 'handover')).toBeNull()
  expect((w.store[AUTO] as { on: boolean }).on).toBe(true)
  expect(w.toasts).toEqual(['taskpass: Auto held: a new tab opens by itself on Windows only; pick Clear on the row'])
})

test('off Windows the Clear renewal still runs', async ($, on) => {
  const w = planWorld({ platform: 'linux' })
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  expect(clears(w)).toBe(1)
})

test('off Windows a press of [New chat] says why, and leaves no hand-over behind', async ($, on) => {
  const w = world({ platform: 'macos' })
  engine(on, w)
  await start($, w)
  await press($, 'newchat')
  await settle()
  expect(w.opened).toEqual([])
  expect(slot(w, 'handover')).toBeNull()
  expect(slot(w, 'carry')).toBeNull()
  expect(w.toasts).toEqual(['taskpass: a new chat tab opens by itself on Windows only: open one and type: continue from .task/w.md'])
})
