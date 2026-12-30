// Which file a chat is bound to, and what may bind it.
import { expect, test } from 'claude-code/testing'
import { focusText } from '../src/auto.ts'
import { foldersNamed, namedFile } from '../src/bind.ts'
import { codeAt } from '../src/title.ts'
import type { World } from './world.ts'
import { aSaid, AUTO, block, bond, bondOf, COUNT, DAY, drain, engine, FIRST, jl, label, LEASE, LINE, lineFor, mount, NAMED, newer, nl, NOW, OK, older, PLAN, plan, press, PROJECT, prompt, renames, saves, settle, shown, slot, start, stopWith, turn, typedPrompt, unbound, world, write, WRITER, goOn } from './world.ts'

const PANE = { plugin: 'taskpass', surface: 'vscode', component: 'Pane', requestId: 'tasks', props: { title: 'Tasks', isFocused: false, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} } } as any
const fileLine = async ($: any) => {
  const pane = await $.ui.mount(PANE)
  // the pane heads with .task/<file>
  const line = (await pane.find({ type: 'Text', text: /\.md/ }))?.text?.replace(/^\.task\//, '')
  await pane.unmount()
  return line
}

test('a chat binds to the one .task file its prompt names and keeps it while a newer block sits in another file', async ($, on) => {
  const w = world({ files: { 'a.md': older, 'b.md': newer } })
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  engine(on, w)
  await start($, w)
  // unbound: no file at all, a parallel chat's newest block is not this chat's
  expect(await fileLine($)).toBeUndefined()
  // two names bind nothing
  await $.prompt.submit({ text: 'compare .task/a.md with .task/b.md' })
  await settle()
  await $.turn.complete(turn)
  expect(await fileLine($)).toBeUndefined()
  // one name binds; the newer block elsewhere stays out of taskpass
  await $.prompt.submit({ text: 'continue from .task/a.md' })
  await settle()
  await $.turn.complete(turn)
  expect(await fileLine($)).toBe('a.md')
  const band = await mount($, 'vscode')
  expect((await band.find({ type: 'Button', key: 'tasks' } as any))?.text).toBe('Tasks 0/1')
  await band.unmount()
  // a later mention of the other file is a read, not a move
  await $.prompt.submit({ text: 'look at .task/b.md' })
  await settle()
  await $.turn.complete(turn)
  expect(await fileLine($)).toBe('a.md')
  // the block this chat writes is its own: handoff-write moves the bond
  await $.tool.call({ tool: 'Bash', command: "printf 'Where: x' | node ~/.claude/handoff-write.mjs .task/b.md --commit 'm' .task/b.md" })
  await settle()
  await $.turn.complete(turn)
  expect(await fileLine($)).toBe('b.md')
  // the bound file gone for more than a minute: the bond drops and nothing takes its place
  delete w.files!['b.md']
  await $.turn.complete(turn)
  w.now += 61_000
  await $.turn.complete(turn)
  expect(await fileLine($)).toBeUndefined()
})

test('Auto counts per bound file, the hand-over carries the file and the new chat binds to it', async ($, on) => {
  const w = world({ files: { 'a.md': older, 'b.md': newer } })
  const fileKey = 'autoChat:c:/repo#a.md'
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  w.store[fileKey] = { on: true, max: 5, day: '', used: 0, lastAt: 0 }
  engine(on, w)
  await start($, w)
  // unbound and the folder's Auto off: nothing opens
  await $.turn.complete(turn)
  expect(w.opened.length).toBe(0)
  await $.prompt.submit({ text: 'continue from .task/a.md' })
  await settle()
  await $.turn.complete(turn)
  expect(w.goals).toEqual(['clear: '])
  expect(slot(w, 'handover')).toEqual({ cwd: 'C:/repo', at: NOW, text: OK('continue from .task/a.md: a-open'), goal: null, file: 'a.md', via: 'clear', from: 's1' })
  expect(w.store[fileKey]).toEqual({ on: true, max: 5, day: DAY, used: 1, lastAt: NOW, acts: [[Math.floor(NOW / 3_600_000), 1]] })
  expect(w.store[AUTO]).toEqual({ on: false, max: 5, day: '', used: 0, lastAt: 0 })
})

test('a bond outlives the engine process: a restart under the same session id finds its file and Auto', async ($, on) => {
  const w = world({ files: { 'a.md': older, 'b.md': newer } })
  w.store[AUTO] = { on: true, max: 10, day: DAY, used: 6, lastAt: 0 }
  w.store['autoChat:c:/repo#a.md'] = { on: true, max: 5, day: DAY, used: 2, lastAt: 0 }
  w.store['bond:s1'] = { file: 'a.md', at: NOW }
  engine(on, w)
  await start($, w)
  expect(await fileLine($)).toBe('a.md')
  const band = await mount($, 'vscode')
  expect((await band.find({ type: 'Button', key: 'oto' } as any))?.text).toBe('Auto 2/5')
  await band.unmount()
})
test('binding writes the bond under the session id and a /clear leaves it behind', async ($, on) => {
  const w = world({ files: { 'a.md': older, 'b.md': newer } })
  engine(on, w)
  await start($, w)
  await $.prompt.submit({ text: 'continue from .task/a.md' })
  await settle()
  expect(w.store['bond:s1']).toEqual(bondOf('a.md'))
  await $.turn.complete(turn)
  expect(await fileLine($)).toBe('a.md')
  // /clear: same process, new session id, no session.start
  w.session = 's2'
  await $.turn.complete(turn)
  expect(await fileLine($)).toBeUndefined()
  expect(w.store['bond:s1']).toEqual(bondOf('a.md'))
  // the cleared chat names the other file: its own bond, the old one untouched
  await $.prompt.submit({ text: 'continue from .task/b.md' })
  await settle()
  await $.turn.complete(turn)
  expect(await fileLine($)).toBe('b.md')
  expect(w.store['bond:s2']).toEqual(bondOf('b.md'))
  expect(w.store['bond:s1']).toEqual(bondOf('a.md'))
})

test('a gone file drops the stored bond too', async ($, on) => {
  const w = world({ files: { 'a.md': older, 'b.md': newer } })
  w.store['bond:s1'] = { file: 'a.md', at: NOW }
  engine(on, w)
  await start($, w)
  expect(await fileLine($)).toBe('a.md')
  delete w.files!['a.md']
  await $.turn.complete(turn)
  w.now += 61_000
  await $.turn.complete(turn)
  expect(await fileLine($)).toBeUndefined()
  expect(w.store['bond:s1']).toBeUndefined()
})

test('a stored bond out of its bounds binds nothing', async ($, on) => {
  const w = world({ files: { 'a.md': older, 'b.md': newer } })
  w.session = 'bad'
  engine(on, w)
  await start($, w)
  for (const bad of [{ file: '../a.md', at: NOW }, { file: 'handoff-archive.md', at: NOW }, { file: 'a.md', at: 'x' }, { file: 'a.md' }, 'a.md', null]) {
    w.store['bond:bad'] = bad
    await $.turn.complete(turn)
    expect(await fileLine($)).toBeUndefined()
  }
})

test('the stored bonds stay under their ceiling, the oldest go first', async ($, on) => {
  const w = world({ files: { 'a.md': older, 'b.md': newer } })
  for (let i = 0; i < 500; i++) w.store[`bond:old${i}`] = { file: 'a.md', at: i }
  engine(on, w)
  await start($, w)
  await $.prompt.submit({ text: 'continue from .task/a.md' })
  await settle()
  const left = Object.keys(w.store).filter(k => k.startsWith('bond:'))
  expect(left.length).toBe(400)
  expect(w.store['bond:s1']).toEqual(bondOf('a.md'))
  expect(w.store['bond:old100']).toBeUndefined()
  expect(w.store['bond:old101']).toEqual({ file: 'a.md', at: 101 })
})

test('an unaddressed record cannot bind a chat on startup', async ($, on) => {
  const w = world({ startedAt: NOW + 1_000, now: NOW + 5_000, files: { 'a.md': older, 'b.md': newer } })
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  w.store.handover = { cwd: 'C:/repo', at: NOW, text: 'continue from .task/a.md', goal: null, file: 'a.md' }
  engine(on, w)
  await start($, w)
  expect(w.submitted).toEqual([])
  expect(w.store['bond:s1']).toBeUndefined()
})

test('an unbound chat takes the .task file its own Write or Edit names; a subagent, an archive, a missing file and another folder bind nothing', async ($, on) => {
  const w = world({ files: { 'plan.md': '# plan', 'w.md': block('a', '-'), 'handoff-archive.md': '# a' } })
  delete w.store['bond:s1']
  engine(on, w)
  await start($, w)
  await write($, 'C:/other/.task/plan.md')
  await write($, 'C:/repo/.task/handoff-archive.md')
  await write($, 'C:/repo/.task/gone.md')
  await write($, 'C:/repo/src/plan.md')
  await write($, 'C:/repo/.task/plan.md', { agentId: 'a1' })
  expect(bond(w)).toBe(null)
  await $.tool.call({ tool: 'Edit', file_path: ['C:', 'repo', '.task', 'plan.md'].join(String.fromCharCode(92)), old_string: 'x', new_string: 'y' } as any)
  expect(bond(w)).toBe('plan.md')
  // a bound chat keeps its file: a later edit of another plan is a read, not a move
  await write($, 'C:/repo/.task/w.md')
  expect(bond(w)).toBe('plan.md')
})

test('past the threshold an unbound chat is asked for a new file and taskpass creates the one its line names', async ($, on) => {
  const w = world({ files: { 'w.md': block('a', '-') } })
  delete w.store['bond:s1']
  engine(on, w)
  await start($, w)
  const over: any = await prompt($, 'next')
  expect(over.additionalContext.length).toBe(1)
  expect(over.additionalContext[0]).toContain('name a new file')
  expect(over.additionalContext[0]).toContain('no date')
  await stopWith($, LINE.replace('w.md', 'tender-reply.md'))
  // made, then given its code by the bind that titles the chat at the turn end
  expect(w.writes).toEqual(['tender-reply.md', 'tender-reply.md'])
  expect(w.files!['tender-reply.md']).toBe(`# tender-reply${nl}${nl}Code: ${FIRST}${nl}`)
  await $.turn.complete(turn)
  await settle()
  expect(w.goals.filter(g => g.startsWith('rename: '))).toEqual([`rename: ${FIRST}-tender-reply-1`])
  expect(w.argv).toEqual(['node', expect.stringMatching(WRITER), '.task/tender-reply.md'])
  expect(bond(w)).toBe('tender-reply.md')
  // bound now: the next prompt names the file, and the next line supersedes in it with no second create
  const next: any = await prompt($, 'next')
  expect(next.additionalContext[0]).toContain('.task/tender-reply.md')
})

test('no file is made below the threshold, for a bound chat or over a file that exists; an unbound chat\'s line for that file is not saved (I2)', async ($, on) => {
  const w = world({ files: { 'w.md': block('a', '-') }, msg: 60_000 })
  delete w.store['bond:s1']
  engine(on, w)
  await start($, w)
  await stopWith($, LINE.replace('w.md', 'new1.md'))
  w.msg = 160_000
  w.store['bond:s1'] = { file: 'w.md', at: 0 }
  await stopWith($, LINE.replace('w.md', 'new3.md'))
  const ran = w.argv
  delete w.store['bond:s1']
  await stopWith($, LINE)
  expect(w.writes).toEqual([])
  expect(w.argv).toBe(ran)
  expect(bond(w)).toBe(null)
  expect(w.toasts.filter(t => t.includes('.task/w.md') && t.includes('not bound'))).toHaveLength(1)
})

test('Off: an unbound chat past the threshold gets no note for a new file and none is made', async ($, on) => {
  const w = world({ files: { 'w.md': block('a', '-') } })
  w.store[PROJECT] = { at: 1, mode: 'off', threshold: 150_000 }
  delete w.store['bond:s1']
  engine(on, w)
  await start($, w)
  const r: any = await prompt($, 'next')
  expect(r.additionalContext ?? []).toEqual([])
  await stopWith($, LINE.replace('w.md', 'new2.md'))
  expect(w.writes).toEqual([])
})

test('a last answer naming an existing plan neither binds nor titles (I2); one naming the new file taskpass asked for is titled at that turn end', async ($, on) => {
  const w = unbound()
  engine(on, w)
  await start($, w)
  await prompt($, 'fix the login bug')
  await stopWith($, `Done.${nl}${LINE}${nl}`)
  await $.turn.complete(turn)
  await settle()
  expect(bond(w)).toBe(null)
  expect(renames(w)).toEqual([])
  expect(w.store[COUNT]).toBeUndefined()
  const NEW = LINE.replace('w.md', 'login.md')
  await prompt($, 'go on')
  await stopWith($, `Done.${nl}${NEW}${nl}`)
  expect(bond(w)).toBe('login.md')
  // a Stop hook holds the turn: the rename waits for its end
  expect(renames(w)).toEqual([])
  await $.turn.complete(turn)
  await settle()
  expect(renames(w)).toEqual([`rename: ${FIRST}-login-1`])
  expect(w.store['chatCount:c:/repo/.task#login.md']).toBe(1)
  // the next prompt carries taskpass's title and changes nothing
  expect((await prompt($, 'next', `${FIRST}-login-1`)).sessionTitle).toBeUndefined()
  await stopWith($, `Done.${nl}${NEW}${nl}`)
  await $.turn.complete(turn)
  await settle()
  expect(renames(w).length).toBe(1)
  expect(w.store['chatCount:c:/repo/.task#login.md']).toBe(1)
})

test("a person's prompt in a bound chat carries one line: the plan file and its first open step", async ($, on) => {
  const w = world({ msg: 40_000, files: { 'w.md': plan('write the focus line') } })
  // Auto off: with it on the line says so too
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  engine(on, w)
  await start($, w)
  const r: any = await typedPrompt($, 'fix taskpass')
  expect(r.additionalContext).toEqual([
    "taskpass: this chat's plan is .task/w.md, first open step: 2. write the focus line. Before work outside it, say so in one line and suggest a new chat.",
  ])
  // every typed prompt carries it, not only the first
  expect((await typedPrompt($, 'and the tests')).additionalContext.length).toBe(1)
})

test('no focus line on a prompt taskpass, a notification or a schedule sent, on a slash command, or in an unbound chat that names no file', async ($, on) => {
  const w = world({ msg: 40_000, files: { 'w.md': plan('x') } })
  engine(on, w)
  await start($, w)
  // taskpass's own continue skips its prompt.submit hook: only UserPromptSubmit runs
  expect((await prompt($, 'continue from .task/w.md: 2. x')).additionalContext ?? []).toEqual([])
  for (const kind of ['plugin', 'scheduled-trigger', 'peer', 'auto-continuation']) expect((await typedPrompt($, 'go', kind)).additionalContext ?? []).toEqual([])
  await $.prompt.submit({ text: '/review x', origin: { kind: 'composer' }, command: { name: 'review', args: 'x' } } as any)
  expect((await prompt($, '/review x')).additionalContext ?? []).toEqual([])
  // a mark is taken once: a later prompt of another origin does not find it
  await $.prompt.submit({ text: 'typed', origin: { kind: 'composer' } } as any)
  await prompt($, 'typed')
  expect((await prompt($, 'typed')).additionalContext ?? []).toEqual([])
  delete w.store['bond:s1']
  expect((await typedPrompt($, 'fix the login bug')).additionalContext).toEqual(['taskpass: taskpass is on in this chat: the Plan file rules of the system prompt apply.'])
})

test('the focus line names the file a first prompt binds, a file with no open step alone, and stays within 300 characters', async ($, on) => {
  const w = world({ msg: 40_000, files: { 'w.md': plan('y'.repeat(400)), 'notes.md': '# notes' } })
  delete w.store['bond:s1']
  engine(on, w)
  await start($, w)
  const first: any = await typedPrompt($, 'continue from .task/w.md')
  // with Auto on the rule of the word stands on top of the bound
  expect(first.additionalContext[0].indexOf(' End the answer on `<!-- Auto: go -->`')).toBe(300)
  expect(first.additionalContext[0].length).toBeLessThanOrEqual(560)
  expect(first.additionalContext[0]).toContain('first open step: 2. yyy')
  expect(first.additionalContext[0]).toContain('…. Before work outside it')
  w.store['bond:s1'] = { file: 'notes.md', at: 0 }
  expect((await typedPrompt($, 'go on')).additionalContext).toEqual(["taskpass: this chat's file is .task/notes.md. Before work outside it, say so in one line and suggest a new chat."])
  expect(focusText('../x.md', 'a')).toBeNull()
  expect(focusText('w.md', `a${nl}b`)).toContain('step: a b.')
  // past the threshold the handoff note rides beside it
  w.msg = 160_000
  const over: any = await typedPrompt($, 'go on')
  expect(over.additionalContext.length).toBe(2)
  expect(over.additionalContext[1]).toContain('even if nothing moved')
})

test('402c6832: a chat titled on one plan that writes its lines to another keeps its bond and title; the screen names both files', async ($, on) => {
  const w = unbound({ files: { 'w.md': block('a', '-'), 'other.md': block('b', '-') } })
  engine(on, w)
  await start($, w)
  expect((await typedPrompt($, NAMED)).sessionTitle).toBe(`${FIRST}-w-1`)
  await stopWith($, `Done.${nl}${LINE.replace('w.md', 'other.md')}`)
  expect(w.argv).toEqual(['node', expect.stringMatching(WRITER), '.task/other.md'])
  expect(bond(w)).toBe('w.md')
  expect(await shown($, `Done.${nl}${LINE.replace('w.md', 'other.md')}`)).toEqual({ displayContent: `Done.${nl}${nl}🔴 **saved: .task/other.md, this chat stays on .task/w.md**` })
  // its own file's line reads as before
  expect(await shown($, LINE)).toEqual({ displayContent: '🔴 **saved: .task/w.md**' })
  await $.turn.complete(turn)
  await settle()
  expect(renames(w)).toEqual([])
  expect(w.files!['other.md']).toBe(block('b', '-'))
})

test("the chat's own handoff-write call still moves the bond, and taskpass's title follows; it survives the prompt that carries the old one", async ($, on) => {
  const w = unbound({ files: { 'w.md': block('a', '-'), 'other.md': block('b', '-') } })
  engine(on, w)
  await start($, w)
  expect((await typedPrompt($, NAMED)).sessionTitle).toBe(`${FIRST}-w-1`)
  // the host hands taskpass's title back on the next prompt: no person's title, nothing dropped
  await typedPrompt($, 'go', 'composer', `${FIRST}-w-1`)
  await $.tool.call({ tool: 'Bash', command: "printf 'Where: x' | node ~/.claude/handoff-write.mjs .task/other.md" })
  expect(bond(w)).toBe('other.md')
  await typedPrompt($, 'go', 'composer', `${FIRST}-w-1`)
  await $.turn.complete(turn)
  await settle()
  expect(renames(w)).toEqual([`rename: ${codeAt(2)}-other-1`])
  expect(w.store['chatCount:c:/repo/.task#other.md']).toBe(1)
  // and a move back follows too
  await typedPrompt($, 'go', 'composer', `${codeAt(2)}-other-1`)
  await $.tool.call({ tool: 'Bash', command: "printf 'Where: x' | node ~/.claude/handoff-write.mjs .task/w.md" })
  await $.turn.complete(turn)
  await settle()
  expect(renames(w)).toEqual([`rename: ${codeAt(2)}-other-1`, `rename: ${FIRST}-w-2`])
})

test("a person's title stays when the chat's own handoff-write call moves the bond", async ($, on) => {
  const w = unbound({ files: { 'w.md': block('a', '-'), 'other.md': block('b', '-') } })
  engine(on, w)
  await start($, w)
  expect((await typedPrompt($, NAMED)).sessionTitle).toBe(`${FIRST}-w-1`)
  await $.command.run({ command: 'rename', args: 'my work' })
  await $.tool.call({ tool: 'Bash', command: "printf 'Where: x' | node ~/.claude/handoff-write.mjs .task/other.md" })
  await $.turn.complete(turn)
  await settle()
  expect(bond(w)).toBe('other.md')
  expect(renames(w)).toEqual(['rename: my work'])
  expect(w.store['chatCount:c:/repo/.task#other.md']).toBeUndefined()
  // a title typed on a prompt is a person's too
  await typedPrompt($, 'go', 'composer', 'their name')
  await $.tool.call({ tool: 'Bash', command: "printf 'Where: x' | node ~/.claude/handoff-write.mjs .task/w.md" })
  await $.turn.complete(turn)
  await settle()
  expect(renames(w)).toEqual(['rename: my work'])
})

test('a pasted saved label names the saved file, not the file the old chat stays on', async ($, on) => {
  const w = world({ files: { 'a.md': older, 'b.md': newer } })
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  engine(on, w)
  await start($, w)
  expect(namedFile('🔴 saved: .task/b.md, this chat stays on .task/a.md\nok, add it')).toBe('b.md')
  expect(namedFile('saved: .task/b.md, this chat stays on .task/a.md, see .task/c.md')).toBeNull()
  expect(namedFile('compare .task/a.md with .task/b.md')).toBeNull()
  await $.prompt.submit({ text: '<pasted_content>\ndraft ready\n🔴 saved: .task/b.md, this chat stays on .task/a.md\n</pasted_content>\nok, add it' })
  await settle()
  await $.turn.complete(turn)
  expect(await fileLine($)).toBe('b.md')
})

test('a pasted answer that names a handoff archive beside its one plan binds that plan', async ($, on) => {
  const w = world({ files: { 'a.md': older, 'b.md': newer, 'handoff-archive.md': '# a' } })
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  engine(on, w)
  await start($, w)
  expect(namedFile('old notes in .task/handoff-archive.md\nsaved: .task/b.md')).toBe('b.md')
  expect(namedFile('old notes in .task/handoff-archive.md')).toBeNull()
  expect(namedFile('.task/handoff-archive.md, .task/a.md and .task/b.md')).toBeNull()
  await $.prompt.submit({ text: '<pasted_content>\nold notes in .task/handoff-archive.md\n\nsaved: .task/b.md\n</pasted_content>' })
  await settle()
  await $.turn.complete(turn)
  expect(await fileLine($)).toBe('b.md')
})

// a plan written by a command is as much the chat's as one written by Write
const shell = async ($: any, w: World, command: string, does: () => void, more: object = {}) => {
  w.tool = () => {
    does()
    return { result: {} }
  }
  await $.tool.call({ tool: 'Bash', command, ...more } as any)
  await drain()
}
const PLANS = () => ({ 'w.md': '# w', 'other.md': '# other' })
const free = () => {
  const w = unbound({ msg: 40_000, files: PLANS() })
  return w
}

test('a plan a chat writes through a script in Bash binds it, and its boxes are on the row with no press of Auto', async ($, on) => {
  const w = free()
  engine(on, w)
  await start($, w)
  await shell($, w, "cat > fix.py <<'EOF'\nP = Path('.task/w.md')  # see .task/other.md\nEOF\npython fix.py", () => (w.files!['w.md'] = PLAN))
  expect(bond(w)).toBe('w.md')
  expect(await label($, 'tasks')).toBe('Tasks 1/3')
  await stopWith($, lineFor('w.md'))
  expect(saves(w).length).toBe(1)
})

// seen in a live chat, 2026-12-22: mkdir -p .task && cat > .task/note-count.md, the first plan of a project
test('the first plan of a project, whose command makes the .task folder too, binds the chat', async ($, on) => {
  const w = unbound({ msg: 40_000, files: {}, taskDirs: [], now: 1 })
  engine(on, w)
  await start($, w)
  await shell($, w, "mkdir -p .task && cat > .task/w.md <<'EOF'\n# w\nEOF", () => {
    w.taskDirs = ['C:/repo/.task']
    w.files!['w.md'] = PLAN
  })
  expect(bond(w)).toBe('w.md')
})
test('the same below a folder that has a .task of its own: the nearer one the command made counts', async ($, on) => {
  const w = unbound({ msg: 40_000, files: {}, taskDirs: ['C:/.task'], filesIn: 'C:/repo/.task', now: 1 })
  engine(on, w)
  await start($, w)
  await shell($, w, "mkdir -p .task && cat > .task/w.md <<'EOF'\n# w\nEOF", () => {
    w.taskDirs = ['C:/.task', 'C:/repo/.task']
    w.files!['w.md'] = PLAN
  })
  expect(bond(w)).toBe('w.md')
  expect((w.store['bond:s1'] as { dir: string }).dir).toBe('C:/repo/.task')
})
test('a .task folder that only comes into sight with a command, its plan older than the command, binds nothing', async ($, on) => {
  const w = unbound({ msg: 40_000, files: { 'w.md': PLAN }, taskDirs: [] })
  engine(on, w)
  await start($, w)
  await shell($, w, 'cd ../other && cat .task/w.md', () => (w.taskDirs = ['C:/repo/.task']))
  expect(bond(w)).toBeNull()
})

test('a plan a command creates binds the chat; PowerShell counts as Bash does', async ($, on) => {
  const w = free()
  engine(on, w)
  await start($, w)
  await shell($, w, 'Set-Content .task/new.md $plan', () => (w.files!['new.md'] = PLAN), { tool: 'PowerShell' })
  expect(bond(w)).toBe('new.md')
})

test('a command that only reads a plan, changes two, or runs in a subagent binds nothing, and a bound chat keeps its plan', async ($, on) => {
  const w = free()
  engine(on, w)
  await start($, w)
  await shell($, w, 'cat .task/w.md', () => {})
  expect(bond(w)).toBeNull()
  await shell($, w, 'sed -i s/a/b/ .task/w.md .task/other.md', () => (w.files = { 'w.md': '# w2', 'other.md': '# other2' }))
  expect(bond(w)).toBeNull()
  await shell($, w, 'echo x >> .task/w.md', () => (w.files!['w.md'] += 'x'), { agentId: 'a1' })
  expect(bond(w)).toBeNull()
  w.store['bond:s1'] = { file: 'other.md', at: NOW }
  await shell($, w, 'echo x >> .task/w.md', () => (w.files!['w.md'] += 'x'))
  expect(bond(w)).toBe('other.md')
})

test('a plan another chat drives, an archive and a path outside .task are not taken from a command', async ($, on) => {
  const w = free()
  engine(on, w)
  await start($, w)
  w.store[LEASE] = { session: 'other', token: 3, at: w.now }
  await shell($, w, 'echo x >> .task/w.md', () => (w.files!['w.md'] += 'x'))
  await shell($, w, 'echo x >> .task/handoff-archive.md', () => (w.files!['handoff-archive.md'] = 'x'))
  await shell($, w, 'echo x >> docs/w.md', () => (w.files!['other.md'] += 'x'))
  expect(bond(w)).toBeNull()
})

// a chat started in one folder that works on a plan of another project (live, 2026-12-23): the start folder has a .task of its own,
// so nothing there named the plan and Auto could not be turned on
const FAR = 'C:/other/.task/far.md'
const FAR_PLAN = ['# far', '', '- [x] 1. a', '- [ ] 2. b', '- [ ] 3. c', ''].join(nl)
const FAR_AUTO = 'autoChat:c:/other#far.md'
const far = (over: Partial<World> = {}) => {
  const w = unbound({ msg: 40_000, files: PLANS(), taskDirs: ['C:/repo/.task', 'C:/other/.task', 'C:/third/.task'], others: { [FAR]: '# far', 'C:/third/.task/more.md': '# more' }, transcript: jl(aSaid('a', { type: 'text', text: 'Done.' })), ...over })
  delete w.store[AUTO]
  return w
}
const wrote = (w: World) => () => (w.others![FAR] = FAR_PLAN)
const isOn = (w: World, key: string) => (w.store[key] as { on?: boolean } | undefined)?.on === true

// the whole plan is there: the prompt only names it
const FAR_BOND = { file: 'far.md', at: NOW, dir: 'C:/other/.task', home: 'C:/repo', other: true }
test('a prompt that names one plan by its full path binds the chat to that folder, and Auto on sends its first step', async ($, on) => {
  const w = far()
  wrote(w)()
  w.store[FAR_AUTO] = { on: true, max: 5, day: '', used: 0, lastAt: 0 }
  engine(on, w)
  await start($, w)
  const r: any = await typedPrompt($, 'continue from C:/other/.task/far.md')
  await drain()
  expect(w.store['bond:s1']).toEqual(FAR_BOND)
  // the prompt's own note and title are already that plan's
  expect((r.additionalContext ?? []).join(' ')).toContain('.task/far.md (in C:/other), first open step: 2. b')
  expect(r.sessionTitle).toContain('far-1')
  await stopWith($, 'ok')
  await $.turn.complete(turn)
  await drain()
  expect(w.submitted.at(-1)).toBe('continue from .task/far.md (in C:/other): 2. b')
})

test('each form of a full path names the plan; the same name in the start folder does not take its place', async ($, on) => {
  const w = far()
  wrote(w)()
  w.files!['far.md'] = '# mine'
  engine(on, w)
  await start($, w)
  for (const said of [
    'C:\\other\\.task\\far.md',
    'file:///C:/other/.task/far.md',
    '@C:/other/.task/far.md',
    '"C:/other/.task/far.md"',
    '(C:/other/.task/far.md).',
    '/c/other/.task/far.md',
    'C:/repo/../other/.task/far.md',
    '.task/far.md, that is C:/other/.task/far.md',
    // taskpass's own words for a plan of another project
    '.task/far.md (in C:/other)',
    '.task/far.md (in C:/other): 2. b',
    '.task\\far.md (in C:\\other\\)',
    'C:/other/.task/far.md, or .task/far.md (in C:/other)',
  ]) {
    delete w.store['bond:s1']
    await typedPrompt($, `continue from ${said}`)
    await drain()
    expect([said, w.store['bond:s1']]).toEqual([said, FAR_BOND])
  }
  // the chat's own folder by its full path is no other project's
  delete w.store['bond:s1']
  await typedPrompt($, 'continue from C:/repo/.task/far.md')
  await drain()
  expect(w.store['bond:s1']).toEqual({ file: 'far.md', at: NOW, dir: 'C:/repo/.task', home: 'C:/repo' })
  // words in brackets that are no full path name no folder
  delete w.store['bond:s1']
  await typedPrompt($, 'continue from .task/far.md (in the evening)')
  await drain()
  expect(w.store['bond:s1']).toEqual({ file: 'far.md', at: NOW, dir: 'C:/repo/.task', home: 'C:/repo' })
})

test("the folder in taskpass's own words may hold spaces and brackets, and belongs to the plan it stands after", () => {
  expect(foldersNamed('continue from .task/far.md (in C:/My Files (x86)/app): 2. b (now)', 'far.md', true)).toEqual(['C:/My Files (x86)/app/.task'])
  expect(foldersNamed('continue from .task/far.md (in /home/me/app)', 'far.md', false)).toEqual(['/home/me/app/.task'])
  expect(foldersNamed('.task/more.md (in C:/third)', 'far.md', true)).toEqual([])
})

test('a full path to another machine, a linked folder, a missing plan or two folders binds nothing', async ($, on) => {
  const w = far({ links: /third/ })
  wrote(w)()
  // the same names in the start folder must not be taken for them
  w.files!['far.md'] = '# mine'
  w.files!['more.md'] = '# mine'
  w.others!['//server/share/.task/far.md'] = FAR_PLAN
  engine(on, w)
  await start($, w)
  for (const said of [
    '//server/share/.task/far.md',
    '\\\\server\\share\\.task\\far.md',
    'file://server/share/.task/far.md',
    'C:/third/.task/more.md',
    'C:/other/.task/more.md',
    'C:/nowhere/.task/far.md',
    'C:/other/.task/far.md or C:/repo/.task/far.md',
    '.task/far.md (in //server/share)',
    '.task/far.md (in \\\\server\\share)',
    '.task/far.md (in file://server/share)',
    '.task/more.md (in C:/third)',
    '.task/far.md (in C:/nowhere)',
    '.task/far.md (in C:/other) or C:/repo/.task/far.md',
  ]) {
    await typedPrompt($, `continue from ${said}`)
    await drain()
    expect([said, bond(w)]).toEqual([said, null])
  }
})

test('a press of Auto binds the plan the chat wrote in another project, and Auto works it there; the write alone binds nothing', async ($, on) => {
  const w = far()
  engine(on, w)
  await start($, w)
  await shell($, w, 'python fix.py C:/other/.task/far.md', wrote(w))
  expect(bond(w)).toBeNull()
  await press($, 'oto')
  expect(w.store['bond:s1']).toEqual({ file: 'far.md', at: NOW, dir: 'C:/other/.task', home: 'C:/repo', other: true })
  expect(isOn(w, FAR_AUTO)).toBe(true)
  // a plan of the same name in the start folder keeps its own switch
  expect(isOn(w, 'autoChat:c:/repo#far.md')).toBe(false)
  expect(w.store['lease:c:/other#far.md']).toBeDefined()
  expect(await label($, 'tasks')).toBe('Tasks 1/3')
  // the plan check names the folder, since .task/far.md alone is a file of the start folder
  expect(w.submitted.length).toBe(1)
  expect(w.submitted[0]).toContain('compare .task/far.md (in C:/other) with this chat')
  await stopWith($, 'ok')
  await $.turn.complete(turn)
  await drain()
  expect(w.submitted.at(-1)).toBe('continue from .task/far.md (in C:/other): 2. b')
})

test('the plan is found in each form a command names it in, and in an Edit or a Write', async ($, on) => {
  const w = far({ transcriptPath: 'C:/Users/a/.claude/projects/p/s1.jsonl' })
  engine(on, w)
  await start($, w)
  const forms = [
    'R=C:/other; F=.task/far.md; python fix.py "$R/$F"',
    'R=C:/other; F=$R/.task/far.md; python fix.py $F',
    'git -C C:/other diff -- .task/far.md && python fix.py',
    "python - <<'E'\nopen(r'C:\\other\\.task\\far.md','a')\nE",
    'echo x >> /c/other/.task/far.md',
    'echo x >> ../other/.task/far.md',
    'echo x >> ~/../../other/.task/far.md',
    'cp "C:/my plans/far.md" "C:/other/.task/far.md"',
    "printf 'Where: a\\nNext: b' | node 'C:/p/scripts/handoff-write.mjs' C:/other/.task/far.md --supersede",
  ]
  for (const form of forms) {
    delete w.store['wrote:s1']
    w.others![FAR] = '# far'
    await shell($, w, form, wrote(w))
    expect([form, (w.store['wrote:s1'] as { plans: unknown[] } | undefined)?.plans]).toEqual([form, [{ dir: 'C:/other/.task', file: 'far.md' }]])
  }
  for (const tool of ['Edit', 'Write']) {
    delete w.store['wrote:s1']
    w.others![FAR] = '# far'
    w.tool = () => (wrote(w)(), { result: {} })
    await $.tool.call({ tool, file_path: 'C:\\other\\.task\\far.md', content: 'x' } as any)
    await drain()
    expect((w.store['wrote:s1'] as { plans: unknown[] } | undefined)?.plans).toEqual([{ dir: 'C:/other/.task', file: 'far.md' }])
  }
  expect(bond(w)).toBeNull()
})

test('a plan of another project that was only read, a note with no box, a subagent, an archive, a link and another machine count for nothing', async ($, on) => {
  const w = far({ links: /third/ })
  engine(on, w)
  await start($, w)
  await shell($, w, 'cat C:/other/.task/far.md', () => {})
  await shell($, w, 'echo x >> C:/other/.task/far.md', wrote(w), { agentId: 'a1' })
  w.others![FAR] = '# far'
  await shell($, w, 'echo x >> C:/other/.task/handoff-archive.md', () => (w.others!['C:/other/.task/handoff-archive.md'] = FAR_PLAN))
  await shell($, w, 'echo x >> C:/third/.task/more.md', () => (w.others!['C:/third/.task/more.md'] = FAR_PLAN))
  await shell($, w, 'echo x >> //server/share/.task/far.md', () => (w.others!['//server/share/.task/far.md'] = FAR_PLAN))
  expect(w.store['wrote:s1']).toBeUndefined()
  // a report is no plan: the press asks for one, as before
  await shell($, w, 'echo x >> C:/other/.task/far.md', () => (w.others![FAR] = '# a report'))
  await press($, 'oto')
  expect(bond(w)).toBeNull()
  expect(w.submitted[0]).toContain('It has no plan file yet')
})

test('plans in two other projects, or one another chat drives: the press binds nothing and says where they are', async ($, on) => {
  const w = far()
  engine(on, w)
  await start($, w)
  await shell($, w, 'echo x >> C:/other/.task/far.md', wrote(w))
  w.store['lease:c:/other#far.md'] = { session: 'other', token: 3, at: w.now }
  await press($, 'oto')
  expect(bond(w)).toBeNull()
  expect(w.toasts.at(-1)).toContain('.task/far.md (in C:/other) is driven by another chat')
  delete w.store['lease:c:/other#far.md']
  await shell($, w, 'echo x >> C:/third/.task/more.md', () => (w.others!['C:/third/.task/more.md'] = FAR_PLAN))
  await press($, 'oto')
  expect(bond(w)).toBeNull()
  expect(w.toasts.at(-1)).toContain('.task/far.md (in C:/other), .task/more.md (in C:/third)')
  expect(w.toasts.at(-1)).toContain('Open Claude Code')
  expect(w.submitted).toEqual([])
})

const bound = (renew: 'clear' | 'tab') => {
  const w = far({ msg: 160_000, others: { [FAR]: [block('2. b', '-'), FAR_PLAN].join(nl) } })
  w.store[PROJECT] = { mode: 'over', threshold: 150_000, renew, at: 1 }
  w.store['bond:s1'] = { file: 'far.md', at: 0, dir: 'C:/other/.task', home: 'C:/repo', other: true }
  w.store[FAR_AUTO] = { on: true, max: 5, day: '', used: 0, lastAt: 0 }
  return w
}
test('past the threshold the cleared chat finds that plan again from the start folder and goes on with its next step', async ($, on) => {
  const w = bound('clear')
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  expect(w.goals.filter(g => g.startsWith('clear')).length).toBe(1)
  expect((slot(w, 'handover') as { cwd: string; dir: string }).dir).toBe('C:/other/.task')
  w.session = 's2'
  w.startedAt = w.now + 1_000
  await $.classic.SessionStart({ source: 'clear', session_id: w.session, cwd: 'C:/repo' } as any)
  await drain()
  expect(w.store['bond:s2']).toMatchObject({ file: 'far.md', dir: 'C:/other/.task', home: 'C:/repo', other: true })
  expect(w.submitted.at(-1)).toBe(OK('continue from .task/far.md (in C:/other): 2. b'))
  w.msg = 10_000
  w.others![FAR] = w.others![FAR]!.replace('- [ ] 2. b', '- [x] 2. b')
  await $.turn.complete(turn)
  await drain()
  expect(w.submitted.at(-1)).toBe('continue from .task/far.md (in C:/other): 3. c')
})
test('New chat shows the folder only in the source chat', async ($, on) => {
  const w = bound('tab')
  w.msg = 40_000
  w.store[FAR_AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  w.transcript = undefined
  engine(on, w)
  await start($, w)
  await press($, 'newchat')
  expect(slot(w, 'handover')).toBeNull()
  expect(w.toasts.join()).toContain('continue from .task/far.md (in C:/other)')
  expect(w.opened.join()).not.toContain('far.md')
})
test('asked for a plan by a press, a chat that writes it in the other project is bound there and Auto starts', async ($, on) => {
  // the test disk gives a file the time of its text: the press must be older than that
  const w = far({ now: 1_000, others: {} })
  engine(on, w)
  await start($, w)
  await press($, 'oto')
  expect(w.submitted[0]).toContain('It has no plan file yet')
  await shell($, w, "cat > C:/other/.task/far.md <<'EOF'\n# far\nEOF", wrote(w))
  await stopWith($, 'The plan is in .task/far.md.')
  await $.turn.complete({ ...turn, answer: goOn('The plan is in .task/far.md.') })
  await drain()
  expect(w.store['bond:s1']).toMatchObject({ file: 'far.md', dir: 'C:/other/.task', other: true })
  expect(isOn(w, FAR_AUTO)).toBe(true)
  expect(w.submitted.at(-1)).toBe('continue from .task/far.md (in C:/other): 2. b')
})
test('a new tab cannot inherit another folder’s plan', async ($, on) => {
  const w = bound('tab')
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  w.session = 's2'
  w.startedAt = w.now + 1_000
  await start($, w)
  await drain()
  expect(w.store['bond:s2']).toBeUndefined()
  expect(w.submitted).toEqual([])
})

test('a plan named at the end of a sentence is named; a longer file name is another file', () => {
  expect(namedFile('Go on with .task/w.md.')).toBe('w.md')
  expect(namedFile('Go on with .task/w.md...')).toBeNull()
  expect(namedFile('See .task/w.md.bak')).toBeNull()
})

// a new plan's name has a middle dot between its parts; git prints that dot as two octal bytes unless core.quotepath is off
const DOTTED = 's36·local·full·sweep.md'
const ESCAPED = 's36\\302\\267local\\302\\267full\\302\\267sweep.md'
test('a plan name with a middle dot is named whole, at the end of a sentence and as git escapes it too', () => {
  expect(namedFile(`continue from .task/${DOTTED}`)).toBe(DOTTED)
  expect(namedFile(`Go on with .task/${DOTTED}.`)).toBe(DOTTED)
  expect(namedFile(` M ".task/${ESCAPED}"`)).toBe(DOTTED)
  // the two spellings are one file
  expect(namedFile(`.task/${DOTTED} is "?? .task/${ESCAPED}"`)).toBe(DOTTED)
  expect(namedFile(`saved: .task/${DOTTED}, this chat stays on .task/s1·a.md`)).toBe(DOTTED)
  expect(namedFile('compare .task/s36·local.md with .task/s37·local.md')).toBeNull()
  // more name after .md is another file
  expect(namedFile('See .task/w.md·old')).toBeNull()
  expect(namedFile('See .task/w.md.·old')).toBeNull()
})
test('a plan with a middle dot in its name is bound by a prompt, by a command and by the chat’s own handoff-write', async ($, on) => {
  const w = unbound({ msg: 40_000, files: { ...PLANS(), [DOTTED]: PLAN, 's37·next.md': PLAN } })
  engine(on, w)
  await start($, w)
  await shell($, w, `echo x >> '.task/${DOTTED}'`, () => (w.files![DOTTED] += 'x'))
  expect(bond(w)).toBe(DOTTED)
  await stopWith($, lineFor(DOTTED))
  expect(saves(w).length).toBe(1)
  await $.tool.call({ tool: 'Bash', command: "printf 'Where: x' | node ~/.claude/handoff-write.mjs .task/s37·next.md" })
  await settle()
  expect(bond(w)).toBe('s37·next.md')
})

test('a plan of another folder with a middle dot in its name is read with its folder', () => {
  expect(foldersNamed('continue from .task/s36·local.md (in C:/other): 2. b', 's36·local.md', true)).toEqual(['C:/other/.task'])
  expect(foldersNamed('C:/other/.task/s36·local.md', 's36·local.md', true)).toEqual(['C:/other/.task'])
})
