// The number of a new plan: the letters of its project and branch, one counter for all worktrees of a repo, and no number when none is known.
import { expect, test } from 'claude-code/testing'
import { namesPlan, numberedName, projectLetter, SANE_TITLE, topNumbers } from '../src/names.mjs'
import { titleOf } from '../src/title.ts'
import type { World } from './world.ts'
import { asChat, bond, DAY, engine, LINE, nl, prompt, renames, settle, start, stopWith, turn, world, write } from './world.ts'

const REPO = 'C:/dev/shop/.git'
const KEY = (branch = '') => `planNo:c:/dev/shop/.git#${branch}`
// the paths the tool below wrote, in order
const tool = (w: World) => {
  const paths: string[] = []
  w.tool = e => {
    paths.push(e.file_path)
    w.files![e.file_path.split('/').pop()] = e.content
    return { result: {} }
  }
  return paths
}
const fresh = (over: Partial<World> = {}) => {
  const w = world({ msg: 40_000, files: {}, common: REPO, ...over })
  delete w.store['bond:s1']
  return w
}
const plan = ($: any, name: string, dir = 'C:/repo/.task', more = {}) => write($, `${dir}/${name}`, { content: `# p${nl}`, ...more })
const said = (r: any) => (r.context ?? []).join(nl)

test('two worktrees that ask at once get two numbers', async ($, on) => {
  const w = fresh()
  const paths = tool(w)
  engine(on, w)
  await start($, w)
  // the first chat has read the counter and stands before its write; a chat of another worktree of the repo takes a number meanwhile
  let go = () => {}
  w.storeGate = { op: 'set', key: KEY('r'), until: new Promise<void>(r => (go = r)) }
  const one = plan($, 'sr_·one.md')
  await settle()
  await settle()
  w.cwd = 'C:/wt/two'
  asChat(w, 's2', 2)
  await start($, w)
  await plan($, 'sr_·two.md', 'C:/wt/two/.task')
  w.cwd = 'C:/repo'
  asChat(w, 's1', 1)
  go()
  await one
  expect(paths).toEqual(['C:/wt/two/.task/sr1·two.md', 'C:/repo/.task/sr2·one.md'])
  expect(w.store[KEY('r')]).toBe(2)
})

test('a new plan gets the next number of its branch, the project its own; the chat hears the name and is bound to it', async ($, on) => {
  const w = fresh({ files: { 's0.md': '# s', 's7·a.md': '# a', 'sr·repricer.md': '# r', 'sr3·b.md': '# b', 'old-plan.md': '# o' } })
  const paths = tool(w)
  engine(on, w)
  await start($, w)
  const r = await plan($, 's_·local·sweep.md')
  expect(paths).toEqual(['C:/repo/.task/s8·local·sweep.md'])
  expect(said(r)).toContain('.task/s8·local·sweep.md')
  expect(bond(w)).toBe('s8·local·sweep.md')
  await plan($, 'sr_·c.md')
  await plan($, 'srw_·d.md')
  expect(paths.slice(1)).toEqual(['C:/repo/.task/sr4·c.md', 'C:/repo/.task/srw1·d.md'])
  expect([w.store[KEY()], w.store[KEY('r')], w.store[KEY('rw')]]).toEqual([8, 4, 1])
})

test('a bound chat’s new numbered plan has no code of the bound plan; a plan with a plain name still takes it', async ($, on) => {
  const w = fresh({ files: { 'w.md': `# w${nl}${nl}Code: k7${nl}` } })
  w.store['bond:s1'] = { file: 'w.md', at: 0 }
  const paths = tool(w)
  engine(on, w)
  await start($, w)
  await plan($, 's_·part.md')
  expect(paths).toEqual(['C:/repo/.task/s1·part.md'])
  expect(w.files!['s1·part.md']).toBe(`# p${nl}`)
  await plan($, 'part.md')
  expect(w.files!['part.md']).toContain('Code: k7')
})

test('the project’s letter is the repo’s, whatever the chat wrote; a name on disk above the counter moves it', async ($, on) => {
  const w = fresh({ files: { 's40·pulled.md': '# x' } })
  w.store[KEY()] = 12
  const paths = tool(w)
  engine(on, w)
  await start($, w)
  await plan($, 'x_·a.md')
  expect(paths).toEqual(['C:/repo/.task/s41·a.md'])
  expect(w.store[KEY()]).toBe(41)
})

test('a subagent’s new plan is numbered too, and the subagent hears the name', async ($, on) => {
  const w = fresh()
  const paths = tool(w)
  engine(on, w)
  await start($, w)
  const r = await plan($, 's_·a.md', 'C:/repo/.task', { agentId: 'a1' })
  expect(paths).toEqual(['C:/repo/.task/s1·a.md'])
  expect(said(r)).toContain('.task/s1·a.md')
})

test('the first plan of a project, with no .task folder yet, gets a number', async ($, on) => {
  const w = fresh({ taskDirs: [] })
  const paths = tool(w)
  engine(on, w)
  await start($, w)
  await plan($, 's_·first.md')
  expect(paths).toEqual(['C:/repo/.task/s1·first.md'])
})

test('999 is the last: the next plan keeps its _, and the person hears so once a day', async ($, on) => {
  const w = fresh()
  w.store[KEY('r')] = 998
  const paths = tool(w)
  engine(on, w)
  await start($, w)
  await plan($, 'sr_·a.md')
  const r = await plan($, 'sr_·b.md')
  await plan($, 'sr_·c.md')
  expect(paths.map(p => p.split('/').pop())).toEqual(['sr999·a.md', 'sr_·b.md', 'sr_·c.md'])
  expect(said(r)).toContain('no number')
  expect(w.store[KEY('r')]).toBe(999)
  const out = () => w.toasts.filter(t => t.includes('999'))
  expect(out().length).toBe(1)
  expect(w.store['planNoOut:c:/dev/shop/.git#r']).toBe(DAY)
  w.now += 86_400_000
  await plan($, 'sr_·d.md')
  expect(out().length).toBe(2)
})

const NONE: [string, (w: World) => void][] = [
  ['the reader fails', w => (w.tops = { exitCode: 1, stdout: '' })],
  ['the reader does not end', w => (w.tops = 'throws')],
  ['the reader says no JSON', w => (w.tops = { exitCode: 0, stdout: 'x' })],
  ['a number out of its bounds', w => (w.tops = { exitCode: 0, stdout: '{"repo":"C:/dev/shop/.git","tops":{"":1000}}' })],
  ['a repo that is no path', w => (w.tops = { exitCode: 0, stdout: '{"repo":7,"tops":{}}' })],
  ['a project with no letter', w => (w.common = 'C:/dev/2048/.git')],
  ['the store refuses the write', w => (w.refuse = KEY())],
]
for (const [why, make] of NONE) {
  test(`no number known, none given: ${why}`, async ($, on) => {
    const w = fresh()
    make(w)
    const paths = tool(w)
    engine(on, w)
    await start($, w)
    const r = await plan($, 's_·a.md')
    expect(paths).toEqual(['C:/repo/.task/s_·a.md'])
    expect(said(r)).toContain('no number')
    expect(w.store[KEY()]).toBeUndefined()
  })
}

for (const bad of [-1, 1_000, 1.5, 'x', { n: 1 }]) {
  test(`a counter out of its bounds counts as lost, the names on disk say the number: ${JSON.stringify(bad)}`, async ($, on) => {
    const w = fresh({ files: { 's5·a.md': '# a' } })
    w.store[KEY()] = bad
    const paths = tool(w)
    engine(on, w)
    await start($, w)
    await plan($, 's_·b.md')
    expect(paths).toEqual(['C:/repo/.task/s6·b.md'])
  })
}

test('only a new plan of this project with a _ in its name’s place is numbered', async ($, on) => {
  const w = fresh({ files: { 's_·kept.md': '# k' } })
  const paths = tool(w)
  engine(on, w)
  await start($, w)
  const names = ['s_·kept.md', 's12·named.md', 'snake_case.md', 's_.md', 'sl_·a.md', 'srwx_·a.md', 'S_·a.md', `s_·${'x'.repeat(75)}.md`]
  for (const n of names) await plan($, n)
  await plan($, 's_·far.md', 'C:/other/.task')
  await plan($, 's_·doc.md', 'C:/repo/docs')
  expect(paths).toEqual([...names.map(n => `C:/repo/.task/${n}`), 'C:/other/.task/s_·far.md', 'C:/repo/docs/s_·doc.md'])
  expect(Object.keys(w.store).filter(k => k.startsWith('planNo'))).toEqual([])
})

test('a new plan named with letters outside ASCII gets its number and a name in plain ones, and the chat hears it', async ($, on) => {
  const w = fresh({ files: { 's0.md': '# s', 'sr3·b.md': '# b' } })
  const paths = tool(w)
  engine(on, w)
  await start($, w)
  const r = await plan($, 'sr_·eklenti·farkı.md')
  expect(paths).toEqual(['C:/repo/.task/sr4·eklenti·farki.md'])
  expect(said(r)).toContain('.task/sr4·eklenti·farki.md')
  expect(bond(w)).toBe('sr4·eklenti·farki.md')
  await plan($, 's_·İŞ·ğüşöç.md')
  // the same letters, each as a base letter and its mark
  await plan($, `s_·${'çöp'.normalize('NFD')}.md`)
  await plan($, 's_·straße·øl.md')
  expect(paths.slice(1)).toEqual(['C:/repo/.task/s1·IS·gusoc.md', 'C:/repo/.task/s2·cop.md', 'C:/repo/.task/s3·strasse·ol.md'])
})

test('a free number a chat wrote itself with such letters stays, in a plain name the chat hears; no plan that is there is written over', async ($, on) => {
  const w = fresh({ files: { 's0.md': '# s', 's5·cop.md': '# old', 's_·kutuları.md': '# k' } })
  const paths = tool(w)
  engine(on, w)
  await start($, w)
  const r = await plan($, 's9·farkı.md')
  expect(paths).toEqual(['C:/repo/.task/s9·farki.md'])
  expect(said(r)).toContain('.task/s9·farki.md')
  const two = await plan($, 's5·çöp.md')
  expect(paths[1]).toBe('C:/repo/.task/s10·cop.md')
  expect(said(two)).toContain('s5·cop.md')
  expect(w.files!['s5·cop.md']).toBe('# old')
  // a file that is there keeps its name
  await plan($, 's_·kutuları.md')
  expect(paths[2]).toBe('C:/repo/.task/s_·kutuları.md')
})

// a number a chat wrote itself
test('a number another plan has is not given a second time: the new plan gets the next one, and the chat hears both names', async ($, on) => {
  const w = fresh({ files: { 'sr12·one.md': '# o', 'sr14·c.md': '# c' } })
  const paths = tool(w)
  engine(on, w)
  await start($, w)
  const r = await plan($, 'sr12·two.md')
  expect(paths).toEqual(['C:/repo/.task/sr15·two.md'])
  expect(said(r)).toContain('sr12·one.md')
  expect(said(r)).toContain('.task/sr15·two.md')
  expect(bond(w)).toBe('sr15·two.md')
  expect(w.store[KEY('r')]).toBe(15)
})

test('the number of a plan in another worktree is taken too; the same plan written into this one keeps its name', async ($, on) => {
  const w = fresh({ farPlans: ['s7·far.md'] })
  const paths = tool(w)
  engine(on, w)
  await start($, w)
  await plan($, 's7·near.md')
  expect(said(await plan($, 's7·far.md'))).toBe('')
  expect(paths).toEqual(['C:/repo/.task/s8·near.md', 'C:/repo/.task/s7·far.md'])
})

for (const [has, name, id] of [['sr·repricer.md', 'sr·other.md', 'sr'], ['s0.md', 's0·shop.md', 's0']] as const) {
  test(`a second ${id} keeps its name, and the chat is told of the first`, async ($, on) => {
    const w = fresh({ files: { [has]: '# x' } })
    const paths = tool(w)
    engine(on, w)
    await start($, w)
    const r = await plan($, name)
    expect(paths).toEqual([`C:/repo/.task/${name}`])
    expect(said(r)).toContain(has)
    expect(said(r)).toContain(`Parent: ${id}`)
    expect(Object.keys(w.store).filter(k => k.startsWith('planNo'))).toEqual([])
  })
}

test('a free number a chat wrote itself stays, with no word; one that could not be checked is said', async ($, on) => {
  const w = fresh({ files: { 's0.md': '# s', 's3·a.md': '# a' } })
  const paths = tool(w)
  engine(on, w)
  await start($, w)
  expect(said(await plan($, 's9·b.md'))).toBe('')
  w.tops = 'throws'
  expect(said(await plan($, 's3·c.md'))).toContain('could not check')
  w.tops = { exitCode: 0, stdout: '{"repo":"C:/dev/shop/.git","tops":{},"twin":"../x"}' }
  expect(said(await plan($, 's3·d.md'))).toContain('could not check')
  expect(paths.map(p => p.split('/').pop())).toEqual(['s9·b.md', 's3·c.md', 's3·d.md'])
})

const under = (id: string) => ({ content: `# p${nl}Goal: x${nl}Parent: ${id}${nl}` })
test('a project with no main plan: a Parent line that names it is to go, and the main plan is offered once', async ($, on) => {
  const w = fresh({ files: { 's3·a.md': '# a' } })
  tool(w)
  engine(on, w)
  await start($, w)
  const one = said(await plan($, 's_·b.md', undefined, under('s0')))
  expect(one).toContain('`Parent: s0` names nothing')
  expect(one).toContain('.task/s0·<words>.md')
  const two = said(await plan($, 's_·c.md', undefined, under('s0')))
  expect(two).toContain('`Parent: s0` names nothing')
  expect(two).not.toContain('.task/s0·<words>.md')
  // the number the chat wrote itself
  expect(said(await plan($, 's9·d.md', undefined, under('s0')))).toContain('`Parent: s0` names nothing')
  // a parent that is no main plan is not looked up here
  expect(said(await plan($, 's_·e.md', undefined, under('s3')))).not.toContain('names nothing')
})

test('a new plan with no Parent line hears of the main plan once too; one under a branch, and the main plan itself, do not', async ($, on) => {
  const w = fresh({ files: { 'sr·repricer.md': '# r' } })
  tool(w)
  engine(on, w)
  await start($, w)
  expect(said(await plan($, 'sr_·a.md', undefined, under('sr')))).not.toContain('main plan')
  expect(said(await plan($, 's_·b.md'))).toContain('.task/s0·<words>.md')
  expect(said(await plan($, 's_·c.md'))).not.toContain('main plan')
  delete w.store['mainOffered:c:/dev/shop/.git']
  expect(said(await plan($, 's0·shop.md'))).toBe('')
})

test('with a main plan, here or in another worktree, nothing is said of it; with goals.md none is offered', async ($, on) => {
  const w = fresh({ files: { 's0·shop.md': '# s' } })
  tool(w)
  engine(on, w)
  await start($, w)
  expect(said(await plan($, 's_·a.md', undefined, under('s0')))).not.toContain('main plan')
  w.files = {}
  w.farPlans = ['s0·shop.md']
  expect(said(await plan($, 's_·b.md', undefined, under('s0')))).not.toContain('main plan')
  w.farPlans = []
  w.files = { 'goals.md': '- GOAL-A: x' }
  const r = said(await plan($, 's_·c.md', undefined, under('s0')))
  expect(r).toContain('goals.md')
  expect(r).not.toContain('.task/s0·<words>.md')
})

test('a write the person refused tells no name', async ($, on) => {
  const w = fresh()
  w.tool = () => ({ deny: 'no' })
  engine(on, w)
  await start($, w)
  expect(said(await plan($, 's_·a.md'))).toBe('')
})

test('what a plan’s name says: project, branch and number; a branch and an old name have none', () => {
  expect(numberedName('s36·local·sweep.md')).toEqual({ letter: 's', branch: '', n: 36 })
  expect(numberedName('sr12·a.md')).toEqual({ letter: 's', branch: 'r', n: 12 })
  expect(numberedName('srw999·a.md')).toEqual({ letter: 's', branch: 'rw', n: 999 })
  expect(numberedName('s0.md')).toEqual({ letter: 's', branch: '', n: 0 })
  expect(numberedName('s0·shop.md')).toEqual({ letter: 's', branch: '', n: 0 })
  for (const no of ['sr·repricer.md', 'w1.md', 's1000·a.md', 's01·a.md', 'sr0·a.md', 'sl1·a.md', 'S1·a.md', 's1·.md', 's1-a.md', 'title-code.md', 's1·a']) expect(numberedName(no)).toBeNull()
  expect(topNumbers(['s3·a.md', 's11·b.md', 'sr2·c.md', 'x90·d.md', 'old.md'], 's')).toEqual({ '': 11, r: 2 })
})

test('the project’s letter is the first one of its folder’s name', () => {
  expect(projectLetter('C:/dev/Shop-Tools/.git')).toBe('s')
  expect(projectLetter('/srv/taskpass.git')).toBe('t')
  expect(projectLetter('C:/dev/app/.git/modules/lib')).toBe('l')
  expect(projectLetter('C:\\dev\\2-Élan\\')).toBe('e')
  for (const none of ['C:/dev/2048/.git', '/', '']) expect(projectLetter(none)).toBeNull()
})

test('a new numbered plan that lists its work with no box is told so on that same Write', async ($, on) => {
  const w = fresh({ msg: 40_000 })
  tool(w)
  engine(on, w)
  await start($, w)
  const r = await write($, 'C:/repo/.task/s_·a.md', { content: ['# a', '', '## Steps', '1. one', '2. two', ''].join(nl) })
  expect(said(r)).toContain('.task/s1·a.md lists work but has no')
})

const line = (file: string) => `Done so far.${nl}${LINE.replace('w.md', file)}`
test('past the threshold the plan taskpass makes from an unbound chat’s handoff line gets a number too', async ($, on) => {
  const w = fresh({ msg: 160_000, files: { 's4·a.md': '# a' } })
  engine(on, w)
  await start($, w)
  expect(((await prompt($, 'next')) as any).additionalContext[0]).toContain('.task/<p>_·<words>.md')
  await stopWith($, line('s_·reply.md'))
  expect(Object.keys(w.files!)).toEqual(['s4·a.md', 's5·reply.md'])
  expect(w.argv?.at(-1)).toBe('.task/s5·reply.md')
  expect(bond(w)).toBe('s5·reply.md')
  expect(w.store[KEY()]).toBe(5)
  // the answer that named it with a _ is this plan's: a new chat still opens on it
  await $.turn.complete({ ...turn, answer: line('s_·reply.md') })
  await settle()
  expect(w.store['seen:s1']).toMatchObject({ last: 'Done so far.', next: 'c, first ls' })
  // a turn held at its end says the line again before the chat heard the name: the same plan, no second number
  await stopWith($, line('s_·reply.md'))
  expect(Object.keys(w.files!)).toEqual(['s4·a.md', 's5·reply.md'])
  expect(w.argv?.slice(-2)).toEqual(['.task/s5·reply.md', '--supersede'])
  expect(w.store[KEY()]).toBe(5)
})

test('with no number known the plan made from a line keeps its _, and the person hears so', async ($, on) => {
  const w = fresh({ msg: 160_000, tops: 'throws' })
  engine(on, w)
  await start($, w)
  await stopWith($, line('s_·reply.md'))
  expect(Object.keys(w.files!)).toEqual(['s_·reply.md'])
  expect(bond(w)).toBe('s_·reply.md')
  expect(w.toasts.filter(t => t.includes('no number'))).toHaveLength(1)
})

// one name: the chat's title is the plan's file name and ·<chat>
for (const [file, title] of [
  ['s36·local·sweep.md', 's36·local·sweep'],
  ['s0.md', 's0'],
  ['sr·repricer.md', 'sr·repricer'],
  ['s_·no·number.md', 's_·no·number'],
]) {
  test(`a chat of ${file} is titled with that name and its own number, and the file gets no Code: line`, async ($, on) => {
    const w = fresh({ files: { [file]: `# p${nl}` } })
    engine(on, w)
    await start($, w)
    expect((await prompt($, `continue from .task/${file}`)).sessionTitle).toBe(`${title}·1`)
    asChat(w, 's2', 2)
    await start($, w)
    expect((await prompt($, `continue from .task/${file}`)).sessionTitle).toBe(`${title}·2`)
    expect(w.files![file]).toBe(`# p${nl}`)
    expect(Object.keys(w.store).filter(k => k.startsWith('codeSeq'))).toEqual([])
  })
}

test('the chat that writes a new plan is renamed to its numbered name at the turn end', async ($, on) => {
  const w = fresh()
  tool(w)
  engine(on, w)
  await start($, w)
  await plan($, 's_·local.md')
  await $.turn.complete(turn)
  await settle()
  expect(renames(w)).toEqual(['rename: s1·local·1'])
  expect(w.files!['s1·local.md']).toBe(`# p${nl}`)
})

test('a new plan’s name is at most 20 characters, its number in them: a longer one is cut at a word, for the file and the title alike', async ($, on) => {
  const w = fresh()
  const paths = tool(w)
  engine(on, w)
  await start($, w)
  const names = () => paths.map(p => p.split('/').pop())
  const fits = 'x'.repeat(15)
  await plan($, `srw_·${fits}.md`)
  await plan($, `srw_·${fits}y.md`)
  await plan($, 'srw_·walmart·parity·of·the·old.md')
  await plan($, 'srw_·walmart·pari·of.md')
  expect(names()).toEqual([`srw1·${fits}.md`, `srw2·${fits}.md`, 'srw3·walmart·parity.md', 'srw4·walmart·pari·of.md'])
  // a longer number leaves less for the words
  w.store[KEY('rw')] = 99
  await plan($, 'srw_·walmart·pari·of.md')
  expect(names().at(-1)).toBe('srw100·walmart·pari.md')
  // a VS Code tab shows 24: the name and chats 1 to 999
  const name = `srw999·${'x'.repeat(13)}`
  expect([name.length, titleOf(null, `${name}.md`, 999)?.length, titleOf(null, `${name}.md`, 9_999)]).toEqual([20, 24, `${name}·9999`])
})

test('a handoff line that says the long name with a _ is the plan that was cut to its bound', () => {
  expect(namesPlan('srw_·walmart·parity·of·the·old.md', 'srw3·walmart·parity.md')).toBe(true)
  expect(namesPlan('srw_·walmart·pari·of.md', 'srw100·walmart·pari.md')).toBe(true)
  expect(namesPlan('srw_·walmart·pari·of.md', 'srw4·walmart·pari.md')).toBe(false)
})

test('a title of the new form outside its bounds is none', () => {
  expect(titleOf(null, `s1·${'x'.repeat(60)}.md`, 1)).toBeNull()
  expect([titleOf(null, 's1·a.md', 0), titleOf(null, 's1·a.md', 10_000), titleOf(null, '·a.md', 1)]).toEqual([null, null, null])
  for (const bad of ['s1·a', 's1·a·0', 's1··1', 's1·a b·1', 's1·a·1\n/clear', '-s·1', 's1·a·12345']) expect(SANE_TITLE.test(bad)).toBe(false)
})
