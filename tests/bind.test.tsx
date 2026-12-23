// Which file a chat is bound to, and what may bind it.
import { expect, test } from 'claude-code/testing'
import { focusText } from '../src/auto.ts'
import { namedFile } from '../src/bind.ts'
import { codeAt } from '../src/title.ts'
import type { World } from './world.ts'
import { AUTO, block, bond, bondOf, COUNT, DAY, drain, engine, FIRST, label, LEASE, LINE, lineFor, mount, NAMED, newer, nl, NOW, OK, older, PLAN, plan, PROJECT, prompt, renames, saves, settle, shown, slot, start, stopWith, turn, typedPrompt, unbound, world, write, WRITER } from './world.ts'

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
  expect(w.store[fileKey]).toEqual({ on: true, max: 5, day: DAY, used: 1, lastAt: NOW })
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

test('the chat a hand-over opens is bound to its file before the first turn', async ($, on) => {
  const w = world({ startedAt: NOW + 1_000, now: NOW + 5_000, files: { 'a.md': older, 'b.md': newer } })
  w.store[AUTO] = { on: false, max: 5, day: '', used: 0, lastAt: 0 }
  w.store.handover = { cwd: 'C:/repo', at: NOW, text: 'continue from .task/a.md', goal: null, file: 'a.md' }
  engine(on, w)
  await start($, w)
  expect(w.submitted).toEqual(['continue from .task/a.md'])
  expect(await fileLine($)).toBe('a.md')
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
  expect(first.additionalContext[0].length).toBe(300)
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

test('a plan named at the end of a sentence is named; a longer file name is another file', () => {
  expect(namedFile('Go on with .task/w.md.')).toBe('w.md')
  expect(namedFile('Go on with .task/w.md...')).toBeNull()
  expect(namedFile('See .task/w.md.bak')).toBeNull()
})
