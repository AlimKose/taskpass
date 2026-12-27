// A plan's own note, written by the person with no turn of the model: the line they type (the Open plans window fills it in)
// is taken at their Enter, written into the plan file and never reaches Claude.
import { expect, test } from 'claude-code/testing'
import { engine, nl, plan, prompt, start, typedPrompt, world } from './world.ts'
import type { World } from './world.ts'

const SIDE = ['# side', '', '## Steps', '- [ ] 1. a', ''].join(nl)
const files = (over: Record<string, string> = {}): World => world({ files: { 'w.md': plan('x'), 'side.md': SIDE, ...over } } as any)
const go = async ($: any, on: any, w: World) => {
  engine(on, w)
  await start($, w)
  w.writes.length = 0
}

test('the person\'s note line is written under the plan\'s heading and blocked: Claude gets no prompt', async ($, on) => {
  const w = files()
  await go($, on, w)
  const r = await typedPrompt($, 'note .task/side.md: 2026-12-27 · wait for the supplier')
  expect(r.block).toBe('taskpass: note saved in .task/side.md: 2026-12-27 · wait for the supplier')
  expect(w.files!['side.md']).toBe(['# side', '', 'Note: 2026-12-27 · wait for the supplier', '', '## Steps', '- [ ] 1. a', ''].join(nl))
  expect(w.writes).toEqual(['side.md'])
  expect(w.files!['w.md']).toBe(plan('x'))
})

test('a second note takes the place of the first, a day alone or a text alone is a note, and an empty one takes the line out', async ($, on) => {
  const w = files()
  await go($, on, w)
  await typedPrompt($, 'note .task/side.md: 2026-12-27 · wait for the supplier')
  expect((await typedPrompt($, 'note .task/side.md: after the `audit`')).block).toBe('taskpass: note saved in .task/side.md: after the audit')
  expect(w.files!['side.md']).toBe(['# side', '', 'Note: after the audit', '', '## Steps', '- [ ] 1. a', ''].join(nl))
  expect((await typedPrompt($, 'note  .task/side.md :  2026-12-29')).block).toBe('taskpass: note saved in .task/side.md: 2026-12-29')
  expect(w.files!['side.md']).toBe(['# side', '', 'Note: 2026-12-29', '', '## Steps', '- [ ] 1. a', ''].join(nl))
  expect((await typedPrompt($, 'note .task/side.md:')).block).toBe('taskpass: note taken out of .task/side.md')
  expect(w.files!['side.md']).toBe(SIDE)
  expect((await typedPrompt($, 'note .task/side.md: ')).block).toBe('taskpass: .task/side.md has no note')
  expect(w.writes).toEqual(['side.md', 'side.md', 'side.md', 'side.md'])
})

test('a note keeps what else stands in the head, and a Note line under a heading is not the plan\'s', async ($, on) => {
  const low = ['# side', '', 'Code: p7', '', 'Goal: g', '', '## Steps', '- [ ] 1. a', '', '## Notes', 'Note: under a heading', ''].join(nl)
  const w = files({ 'side.md': low, 'crlf.md': SIDE.split(nl).join('\r\n'), 'bare.md': '- [ ] 1. a' })
  await go($, on, w)
  await typedPrompt($, 'note .task/side.md: later')
  expect(w.files!['side.md']).toBe(['# side', '', 'Note: later', '', 'Code: p7', '', 'Goal: g', '', '## Steps', '- [ ] 1. a', '', '## Notes', 'Note: under a heading', ''].join(nl))
  await typedPrompt($, 'note .task/side.md:')
  expect(w.files!['side.md']).toBe(low)
  await typedPrompt($, 'note .task/crlf.md: later')
  expect(w.files!['crlf.md']).toBe(['# side', '', 'Note: later', '', '## Steps', '- [ ] 1. a', ''].join('\r\n'))
  await typedPrompt($, 'note .task/bare.md: later')
  expect(w.files!['bare.md']).toBe(['Note: later', '', '- [ ] 1. a'].join(nl))
})

test('only the person\'s own single line is taken: a prompt of Auto or a plugin, and a longer prompt that starts alike, go to Claude', async ($, on) => {
  const w = files()
  await go($, on, w)
  for (const r of [
    await prompt($, 'note .task/side.md: by nobody'),
    await typedPrompt($, 'note .task/side.md: by a plugin', 'plugin'),
    await typedPrompt($, `note .task/side.md: first line${nl}and a second`),
    await typedPrompt($, 'note ../side.md: out of the folder'),
    await typedPrompt($, 'note .task/../side.md: out of the folder'),
    await typedPrompt($, 'note C:/repo/.task/side.md: a full path'),
    await typedPrompt($, 'a note .task/side.md: in a sentence'),
  ])
    expect(r.block).toBeUndefined()
  expect(w.writes).toEqual([])
  expect(w.files!['side.md']).toBe(SIDE)
})

test('what cannot be written is said and nothing is written: no such plan, a link, an archive, a file too large, a note too long', async ($, on) => {
  const w = files({ 'handoff-archive.md': SIDE })
  await go($, on, w)
  expect((await typedPrompt($, 'note .task/none.md: a')).block).toBe('taskpass: note not saved, .task/none.md is no plan file of this project')
  expect((await typedPrompt($, 'note .task/handoff-archive.md: a')).block).toBe('taskpass: note not saved, .task/handoff-archive.md is no plan file of this project')
  expect((await typedPrompt($, `note .task/side.md: ${'x'.repeat(121)}`)).block).toBe('taskpass: note not saved, its text is 121 characters and 120 is the most')
  expect((await typedPrompt($, `note .task/side.md: 2026-12-27 · ${'x'.repeat(120)}`)).block).toMatch(/^taskpass: note saved in \.task\/side\.md: 2026-12-27 · x{120}$/)
  w.files!['side.md'] = SIDE
  w.writes.length = 0
  w.links = /side\.md$/
  expect((await typedPrompt($, 'note .task/side.md: a')).block).toBe('taskpass: note not saved, .task/side.md is no plan file of this project')
  w.links = undefined
  w.size = 2_000_000
  expect((await typedPrompt($, 'note .task/side.md: a')).block).toBe('taskpass: note not saved, .task/side.md is no plan file of this project')
  expect(w.writes).toEqual([])
  expect(w.files!['side.md']).toBe(SIDE)
})

test('a file that changed between the read and the write is left as it is, and the person is told to send the line again', async ($, on) => {
  const w = files()
  let reads = 0
  engine((event: string, hook: any) => {
    if (event !== 'fs.read') return on(event, hook)
    return on(event, (h: unknown, e: { path: string }) => {
      const out = hook(h, e)
      // another chat writes the plan right after taskpass read it
      if (/side\.md$/.test(e.path) && reads++ === 0) w.files!['side.md'] = `${SIDE}- [ ] 2. b${nl}`
      return out
    })
  }, w)
  await start($, w)
  w.writes.length = 0
  expect((await typedPrompt($, 'note .task/side.md: a')).block).toBe('taskpass: note not saved, .task/side.md changed meanwhile: send the line again')
  expect(w.writes).toEqual([])
  expect(w.files!['side.md']).toBe(`${SIDE}- [ ] 2. b${nl}`)
})

test('a plan with a middle dot in its name takes the note line too', async ($, on) => {
  const w = files({ 's36·local.md': SIDE })
  await go($, on, w)
  expect((await typedPrompt($, 'note .task/s36·local.md: later')).block).toBe('taskpass: note saved in .task/s36·local.md: later')
  expect(w.files!['s36·local.md']).toBe(['# side', '', 'Note: later', '', '## Steps', '- [ ] 1. a', ''].join(nl))
})
