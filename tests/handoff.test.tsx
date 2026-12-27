// The turn-end line, the saved block and the notes that ask for it.
import { expect, test } from 'claude-code/testing'
import { arrowNext, lastAnswer, lastTurnAnswer } from '../src/block.ts'
import { OLD_BLOCK, OLD_GOAL, OLD_LINE, OLD_LIVE, OLD_WRITER } from '../src/legacy.mjs'
import { shQuote } from '../src/text.ts'
import { aSaid, AUTO, block, engine, jl, LINE, mount, NAMED, nl, NOW, OK, PROJECT, prompt, runWorld, SAVED, sent, settle, shown, slot, start, stopWith, T42, turn, world, WRITER, goOn } from './world.ts'

test('an answer ending on the block line saves it before the hooks beneath, one field a line, through handoff-write', async ($, on) => {
  const w = world()
  engine(on, w)
  await start($, w)
  await stopWith($, `Done.${nl}${LINE}${nl}`)
  expect(w.argv).toEqual(['node', expect.stringMatching(WRITER), '.task/w.md', '--supersede'])
  expect(w.stdin).toBe(['Where: a b', 'Next: c, first ls', 'Pitfall: -', 'Open question: -'].join(nl))
  expect(w.beneath).toBe(1)
})

test('old format: the turn-end line, the block, the goal line and a step that goes live read as the present ones', async ($, on) => {
  const w = runWorld({ file: ['# w', OLD_GOAL, '- [x] one', '- [ ] two', '', OLD_BLOCK('x')].join(nl) })
  engine(on, w)
  await start($, w)
  await stopWith($, `Done.${nl}${OLD_LINE}${nl}`)
  expect(w.argv).toEqual(['node', expect.stringMatching(WRITER), '.task/w.md', '--supersede'])
  expect(w.stdin.split(nl).length).toBe(4)
  expect(await shown($, OLD_LINE)).not.toEqual({ displayContent: OLD_LINE })
  await $.turn.complete({ ...turn, answer: goOn('done') })
  await settle()
  expect(sent(w)).toEqual(['continue from .task/w.md: two'])
})

test('old format: a step that names the live system in the old words is not sent', async ($, on) => {
  const w = runWorld({ file: ['# w', `- [ ] ${OLD_LIVE[0]} x`, ''].join(nl) })
  engine(on, w)
  await start($, w)
  await $.turn.complete({ ...turn, answer: goOn('done') })
  await settle()
  expect(sent(w)).toEqual([])
})

test("old format: a call of the old writer binds the chat to the file it names", async ($, on) => {
  const w = world({ files: { 'w.md': block('a', '-'), 'b.md': block('b', '-') } })
  engine(on, w)
  await start($, w)
  await $.tool.call({ tool: 'Bash', command: `printf x | node ~/.claude/${OLD_WRITER} .task/b.md` })
  await settle()
  expect((w.store['bond:s1'] as { file: string }).file).toBe('b.md')
})

test('a block of another file than the bound one is archived, not superseded, and the bond stays', async ($, on) => {
  const w = world({ files: { 'w.md': block('a', '-'), 'other.md': block('b', '-') } })
  engine(on, w)
  await start($, w)
  await stopWith($, LINE.replace('w.md', 'other.md'))
  expect(w.argv).toEqual(['node', expect.stringMatching(WRITER), '.task/other.md'])
  expect((w.store['bond:s1'] as { file: string }).file).toBe('w.md')
})

test('only the last line counts: a quoted block, an archive and a path out of .task write nothing', async ($, on) => {
  const w = world()
  engine(on, w)
  await start($, w)
  await stopWith($, `${LINE}${nl}That is the format.`)
  await stopWith($, LINE.replace('w.md', 'handoff-archive.md'))
  await stopWith($, '<!-- handoff ../secret.md Where: a Next: b -->')
  expect(w.opened).toEqual([])
  expect(w.toasts).toEqual([])
})

test('a refused block says so', async ($, on) => {
  const w = world({ fails: 'handoff-write: missing: x.md' })
  engine(on, w)
  await start($, w)
  await stopWith($, LINE)
  expect(w.toasts.length).toBe(1)
  expect(w.toasts[0]).toContain('missing')
})

test('the block is written whatever the transcript path says: the writer is the plugin\'s own', async ($, on) => {
  const w = world()
  engine(on, w)
  await start($, w)
  await stopWith($, LINE, 't')
  expect(w.argv).toEqual(['node', expect.stringMatching(WRITER), '.task/w.md', '--supersede'])
  expect(w.toasts).toEqual([])
})

test('the block line after a question leaves the approve button', async ($, on) => {
  const w = world()
  engine(on, w)
  await start($, w)
  await stopWith($, `Done.${nl}Question: I recommend: X - do you approve?${nl}${LINE}`)
  const band = await mount($, 'vscode')
  expect(await band.find({ type: 'Button', key: 'ok' } as any)).toBeDefined()
  await band.unmount()
})

test('the block line leaves the screen for the file it went to; a delta without it is untouched', async ($, on) => {
  const w = world()
  engine(on, w)
  await start($, w)
  expect(await shown($, `Done.${nl}${LINE}${nl}`)).toEqual({ displayContent: `Done.${nl}${nl}🔴 **saved: .task/w.md**` })
  expect(await shown($, LINE)).toEqual({ displayContent: '🔴 **saved: .task/w.md**' })
  // below the threshold the label stays plain (Off shares isOver with the due line, tested there)
  w.msg = 60_000
  expect(await shown($, LINE)).toEqual({ displayContent: 'saved: .task/w.md' })
  w.msg = 160_000
  expect(await shown($, `Done.${nl}`)).toEqual({})
  // an archive line is not saved, so it is hidden with no label
  expect(await shown($, `Done.${nl}${LINE.replace('w.md', 'handoff-archive.md')}`)).toEqual({ displayContent: `Done.${nl}` })
})

// a MessageDisplay hook that fails makes the engine show the delta as it came, the line with it (2.1.357 logs "MessageDisplay
// hook flush … failed; displaying original delta"), so the hook answers with the line cut whatever fails around it
test('the block line leaves the screen also when the usage reading or the hook beneath fails', async ($, on) => {
  const w = world()
  engine(on, w)
  await start($, w)
  // no usage: the label is the plain one
  w.usageGate = Promise.reject(new Error('no usage'))
  expect(await shown($, LINE)).toEqual({ displayContent: 'saved: .task/w.md' })
  // the hook beneath throws: what it would have added is lost, the line is cut all the same
  w.displayFails = true
  expect(await shown($, `Done.${nl}${LINE}`)).toEqual({ displayContent: `Done.${nl}${nl}🔴 **saved: .task/w.md**` })
  expect(await shown($, `Done.${nl}`)).toEqual({})
})

// MessageDisplay changes the stream only: the stored answer keeps the line, and a chat drawn anew (a window reload, a resume,
// a reopened chat) is drawn from the stored answer. Seen in VS Code 2.1.357: 6 of 6 answers showed the line after a reload
test('an answer drawn anew is drawn without the block line, on every surface', async ($, on) => {
  const w = world()
  engine(on, w)
  const drawn: string[] = []
  on('ui.render', { component: 'AssistantMessage' }, (_: unknown, e: any, next: any) => {
    drawn.push(e.props.text)
    return next(e)
  })
  await start($, w)
  const draw = async (surface: string, text: string, more: object = {}) => {
    const row = await $.ui.mount({ plugin: 'taskpass', surface, component: 'AssistantMessage', props: { text, isFirstOfReply: true, ...more } } as any)
    await row.unmount()
    return drawn.pop()
  }
  for (const surface of ['vscode', 'terminal', 'desktop']) {
    expect(await draw(surface, `Done.${nl}${nl}${LINE}`)).toBe(`Done.${nl}${nl}handoff: .task/w.md`)
    // past the threshold too the label of an old answer is the plain one: no usage is read while drawing
    expect(await draw(surface, LINE)).toBe('handoff: .task/w.md')
    expect(await draw(surface, `Done.${nl}`)).toBe(`Done.${nl}`)
    expect(await draw(surface, `Done.${nl}${LINE.replace('w.md', 'handoff-archive.md')}`)).toBe(`Done.${nl}`)
    // a line that is not the end of the block stays: only the answer's last block carries a handoff line
    expect(await draw(surface, `${LINE}${nl}Done.`)).toBe(`${LINE}${nl}Done.`)
  }
})

// the stored answer does not say if its line was saved, and no store is read while drawing: the label names the file and claims no save
test('an answer drawn anew does not say saved for a line that was not', async ($, on) => {
  const w = world({ files: { 'w.md': block('a', '-') }, msg: 60_000 })
  delete w.store['bond:s1']
  engine(on, w)
  const drawn: string[] = []
  on('ui.render', { component: 'AssistantMessage' }, (_: unknown, e: any, next: any) => {
    drawn.push(e.props.text)
    return next(e)
  })
  await start($, w)
  // no prompt named the file, so this chat is not bound and the stream says "not saved"
  expect(((await shown($, LINE)) as any).displayContent).toContain('not saved')
  const row = await $.ui.mount({ plugin: 'taskpass', surface: 'terminal', component: 'AssistantMessage', props: { text: LINE, isFirstOfReply: true } } as any)
  await row.unmount()
  expect(drawn.pop()).toBe('handoff: .task/w.md')
})

test('a handoff-write call that moves the block says where it went; one that leaves it says nothing', async ($, on) => {
  const w = world({ files: { 'b.md': block('a', '-') } })
  engine(on, w)
  await start($, w)
  const cmd = "printf 'Where: x' | node ~/.claude/handoff-write.mjs .task/b.md --commit 'm' .task/b.md"
  await $.tool.call({ tool: 'Bash', command: cmd })
  expect(w.toasts).toEqual([])
  w.tool = () => {
    w.files!['b.md'] = block('a', '-').replace('2026-10-30T10:00Z', '2026-10-30T11:00Z')
    return { result: {} }
  }
  await $.tool.call({ tool: 'Bash', command: cmd })
  expect(w.toasts).toEqual(['saved: .task/b.md'])
})

test('the instruction goes last in the system prompt, on the session side of the cache boundary', async ($, on) => {
  const w = world()
  engine(on, w)
  await start($, w)
  const r: any = await $.prompt.compose({ model: 'm', promptModel: 'm', surfaces: [], tools: [], outputStyle: null, traits: [] })
  expect(r.sections.map((x: { id: string }) => x.id)).toEqual(['engine', 'taskpass:turn-block'])
  expect(r.sections[1].scope).toBe('session')
  expect(r.sections[1].text).toContain('<!-- handoff .task/')
})
test('past the threshold every prompt carries the handoff-line note with the bound file; below it none', async ($, on) => {
  const w = world({ msg: 40_000 })
  w.store[PROJECT] = { at: 1, mode: 'over', threshold: 50_000 }
  engine(on, w)
  await start($, w)
  const below: any = await prompt($, NAMED)
  expect(below.additionalContext ?? []).toEqual([])
  w.msg = 60_000
  const over: any = await prompt($, 'next')
  expect(over.additionalContext.length).toBe(1)
  expect(over.additionalContext[0]).toContain('even if nothing moved')
  expect(over.additionalContext[0]).toContain('.task/w.md')
  expect(w.submitted).toEqual([])
})

// the English form (## HANDOFF, Where/Next/Pitfall/Open question, Goal) reads the same as the old Turkish one
const english = (next: string, open: string, at = '2026-10-30T10:00Z') =>
  ['## HANDOFF ' + at + ' · x', 'Where: a', `Next: ${next}`, 'Pitfall: -', `Open question: ${open}`, ''].join(nl)

test('an English block and Goal line hand over like the old form: a plan with an open step carries the step, no goal', async ($, on) => {
  const w = world({ file: ['# w', 'Goal: all tests pass', '- [ ] two', '', english('x', '-')].join(nl) })
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  expect(slot(w, 'handover')).toEqual({ cwd: 'C:/repo', at: NOW, text: OK('continue from .task/w.md: two'), goal: null, file: 'w.md', via: 'clear', from: 's1' })
})

test('an English block after an old one in the same file is the newest', async ($, on) => {
  const old = block('x', '-')
  const w = world({ files: { 'b.md': old } })
  engine(on, w)
  await start($, w)
  const cmd = "printf 'Where: x' | node ~/.claude/handoff-write.mjs .task/b.md --commit 'm' .task/b.md"
  w.tool = () => {
    w.files!['b.md'] = `${old}${nl}${english('y', '-', '2026-10-30T11:00Z')}`
    return { result: {} }
  }
  await $.tool.call({ tool: 'Bash', command: cmd })
  expect(w.toasts).toEqual(['saved: .task/b.md'])
})

test('an English turn-end line saves one field a line', async ($, on) => {
  const w = world()
  engine(on, w)
  await start($, w)
  await stopWith($, `Done.${nl}<!-- handoff .task/w.md Where: a Next: c, first ls Pitfall: - Open question: - -->${nl}`)
  expect(w.argv).toEqual(['node', expect.stringMatching(WRITER), '.task/w.md', '--supersede'])
  expect(w.stdin).toBe(['Where: a', 'Next: c, first ls', 'Pitfall: -', 'Open question: -'].join(nl))
})

test('lastTurnAnswer: the text of the last assistant message after the last prompt; a prompt or tool result after it is none', () => {
  expect(lastTurnAnswer(T42)).toBe(SAVED)
  expect(lastTurnAnswer(jl(aSaid('b', { type: 'text', text: 'one' }), aSaid('b', { type: 'text', text: 'two' })))).toBe('one' + nl + nl + 'two')
  expect(lastTurnAnswer(T42 + jl({ type: 'user', message: { content: 'go on' } }))).toBeNull()
  expect(lastTurnAnswer(T42 + jl({ type: 'user', isMeta: true, message: { content: 'meta' } }))).toBe(SAVED)
  expect(lastTurnAnswer(jl(aSaid('a', { type: 'tool_use', id: 't', name: 'Bash', input: {} }), { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't', content: 'ok' }] } }))).toBeNull()
  expect(lastTurnAnswer(T42 + jl({ ...aSaid('z', { type: 'text', text: 'side' }), isSidechain: true }))).toBe(SAVED)
  expect(lastTurnAnswer(T42 + jl({ type: 'assistant', message: { id: 'y', model: '<synthetic>', content: [{ type: 'text', text: 'No response requested.' }] } }))).toBe(SAVED)
  expect(lastTurnAnswer('not json' + nl + '{')).toBeNull()
  expect(lastTurnAnswer(12)).toBeNull()
})

test("the turn end keeps the answer under seen:<session>; a prompt deletes it", async ($, on) => {
  const w = runWorld()
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  engine(on, w)
  await start($, w)
  await $.turn.complete({ ...turn, answer: goOn(SAVED) })
  await settle()
  expect(w.store['seen:s1']).toEqual({ last: SAVED, next: 'X-S41 red test — grep -n "queryStore"', asks: [], at: w.now })
  await $.prompt.submit({ text: 'go on' })
  await settle()
  expect(w.store['seen:s1']).toBeUndefined()
})

const readCall = ($: any, more: object = {}) => $.tool.call({ tool: 'Read', file_path: 'x', ...more } as any)

test('a turn that passes the threshold is told once on a tool result to save its block now', async ($, on) => {
  const w = world({ msg: 60_000 })
  engine(on, w)
  await start($, w)
  expect(((await readCall($)) as any).context).toBe(undefined)
  w.msg = 160_000
  const told: any = await readCall($)
  expect(told.context.length).toBe(1)
  expect(told.context[0]).toMatch(/\| node '[^'~]+\/scripts\/handoff-write\.mjs' \.task\/w\.md --supersede/)
  expect(told.context[0]).toContain('saved: .task/')
  expect(((await readCall($)) as any).context).toBe(undefined)
  // a /clear is a new session id: the cleared chat is told again when it fills
  w.session = 's2'
  expect(((await readCall($)) as any).context[0]).toContain('knows no .task file')
})

test('the mid-turn note: a subagent call gets none and spends none, an unbound chat is asked for a file', async ($, on) => {
  const w = world()
  delete w.store['bond:s1']
  engine(on, w)
  await start($, w)
  expect(((await readCall($, { agentId: 'a1' })) as any).context).toBe(undefined)
  expect(((await readCall($)) as any).context[0]).toContain('Write .task/<p>_·<words>.md')
})

test('Off: no mid-turn note', async ($, on) => {
  const w = world()
  w.store[PROJECT] = { at: 1, mode: 'off', threshold: 150_000 }
  engine(on, w)
  await start($, w)
  expect(((await readCall($)) as any).context).toBe(undefined)
})

test('the last answer: only with a handoff line for the bound file, control characters out, at most 6000 characters from the end', () => {
  const line = (f: string) => `<!-- handoff .task/${f} Where: a Next: b Pitfall: - Open question: - -->`
  expect(lastAnswer(`hi${nl}${line('w.md')}`, 'w.md')).toBe('hi')
  expect(lastAnswer(`hi${nl}${line('x.md')}`, 'w.md')).toBeNull()
  expect(lastAnswer('hi, no line', 'w.md')).toBeNull()
  expect(lastAnswer(line('w.md'), 'w.md')).toBeNull()
  expect(lastAnswer(`hi${nl}${line('w.md')}`, null)).toBeNull()
  expect(lastAnswer(`a\r\nb\u0007c\td${nl}${line('w.md')}`, 'w.md')).toBe(`a${nl}b c\td`)
  const long = lastAnswer(`${'x'.repeat(7000)}END${nl}${line('w.md')}`, 'w.md') as string
  expect(long.length).toBe(6000)
  expect(long.startsWith('…')).toBe(true)
  expect(long.endsWith('END')).toBe(true)
})

test('arrowNext takes the last ➡️ or Next line, bounded, and none for "-", an empty line or no line', () => {
  expect(arrowNext(['a', '➡️ Next: one', 'b', '➡️ Next: two — x.ts'].join(nl))).toBe('two — x.ts')
  expect(arrowNext('Next: go')).toBe('go')
  expect(arrowNext('➡️ Next: -')).toBeNull()
  expect(arrowNext('nothing here')).toBeNull()
  expect(arrowNext(`➡️ Next: ${'a'.repeat(500)}`)!.length).toBeLessThanOrEqual(300)
  expect(arrowNext(12)).toBeNull()
})

test('the notes past the threshold name the writer by the plugin root, quoted for the shell, and the call they ask for binds', async ($, on) => {
  const w = world({ files: { 'b.md': '# b' } })
  delete w.store['bond:s1']
  engine(on, w)
  await start($, w)
  const mid: string = ((await readCall($)) as any).context[0]
  const path = /\| node '([^']+)' \.task\/<name>\.md --supersede/.exec(mid)?.[1] ?? ''
  expect(path).toMatch(WRITER)
  expect(JSON.stringify(await prompt($, 'go on'))).toContain(`node '${path}' .task/<file>`)
  await $.tool.call({ tool: 'Bash', command: `printf 'Where: x' | node '${path}' .task/b.md` })
  expect((w.store['bond:s1'] as any)?.file).toBe('b.md')
})

test('shQuote: one shell word, whatever the folder is called', () => {
  expect(shQuote('C:/a b/x.mjs')).toBe("'C:/a b/x.mjs'")
  expect(shQuote("/home/o'neil/$(id)/x.mjs")).toBe("'/home/o'\\''neil/$(id)/x.mjs'")
})

// seen 2026-12-23: the screen said "saved" while the toast beside it said the block was not saved
test('an unbound chat whose line names an existing file is told on the screen that it was not saved', async ($, on) => {
  const w = world({ files: { 'w.md': block('a', '-') }, msg: 60_000 })
  delete w.store['bond:s1']
  engine(on, w)
  await start($, w)
  expect(await shown($, `Done.${nl}${LINE}`)).toEqual({ displayContent: `Done.${nl}${nl}not saved: this chat is not bound to .task/w.md. Name that file in a prompt` })
  await stopWith($, `Done.${nl}${LINE}`)
  expect(w.argv).toEqual([])
})
