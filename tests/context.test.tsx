import { expect, test } from 'claude-code/testing'
import { contextView, saneUse } from '../src/context.ts'

const cat = (id: string, name: string, tokens: number, kind = 'used') => ({ id, name, tokens, kind, color: 'x', isDeferred: kind === 'deferred' })

// a chat of 60k: four memory files (two of them rules), three skills, two agents, two MCP servers, hook output
const breakdown = (): any => ({
  totalTokens: 60_000,
  maxTokens: 1_000_000,
  rawMaxTokens: 1_000_000,
  categories: [
    cat('system_prompt', 'System prompt', 3_200),
    cat('memory_files', 'Memory files', 9_000),
    cat('skills', 'Skills', 555),
    cat('custom_agents', 'Custom agents', 185),
    cat('mcp_instructions', 'MCP instructions', 1_400),
    cat('mcp_tools_deferred', 'MCP tools (deferred)', 1_000, 'deferred'),
    cat('messages', 'Messages', 40_000),
    cat('autocompact_buffer', 'Autocompact buffer', 33_000, 'buffer'),
    cat('free_space', 'Free space', 900_000, 'free'),
  ],
  memoryFiles: [
    { path: 'C:\\Users\\a\\.claude\\CLAUDE.md', type: 'User', tokens: 2_700 },
    { path: '/repo/CLAUDE.md', type: 'Project', tokens: 3_000 },
    { path: '/repo/.claude/rules/messaging.md', type: 'Project', tokens: 2_500 },
    { path: '/repo/.claude/rules/small.md', type: 'Project', tokens: 800 },
  ],
  mcpTools: [
    { name: 'mcp__docs__read', serverName: 'docs', tokens: 300, isLoaded: false },
    { name: 'mcp__docs__write', serverName: 'docs', tokens: 400, isLoaded: true },
    { name: 'mcp__shop__list', serverName: 'shop', tokens: 300, isLoaded: false },
  ],
  agents: [
    { agentType: 'budget', source: 'userSettings', tokens: 150 },
    { agentType: 'Explore', source: 'built-in', tokens: 35 },
  ],
  skills: {
    totalSkills: 3,
    includedSkills: 3,
    tokens: 555,
    skillFrontmatter: [
      { name: 'anthropic-skills:docs', source: 'syncedSkills', tokens: 343 },
      { name: 'lint', source: 'userSettings', tokens: 400 },
      { name: 'release', source: 'userSettings', tokens: 12 },
    ],
  },
  messageBreakdown: {
    toolCallTokens: 1_000,
    toolResultTokens: 20_000,
    attachmentTokens: 5_000,
    assistantMessageTokens: 9_000,
    userMessageTokens: 3_000,
    toolCallsByType: [{ name: 'Bash', callTokens: 500, resultTokens: 15_000 }],
    attachmentsByType: [
      { name: 'hook_success', tokens: 2_071 },
      { name: 'hook_additional_context', tokens: 1_708 },
    ],
  },
})

const group = (v: any, id: string) => v.groups.find((g: any) => g.id === id)
const advised = (v: any, re: RegExp) => v.advice.find((a: any) => re.test(a.text))

test('the view lists what is in the window by tokens and leaves the free space out', () => {
  const v = contextView(breakdown(), 5, {}, null)!
  expect(v.total).toBe(60_000)
  expect(v.window).toBe(1_000_000)
  expect(v.error).toBeNull()
  expect(v.groups.map((g: any) => g.id)).toEqual(['messages', 'memory_files', 'system_prompt', 'mcp_instructions', 'skills', 'custom_agents', 'mcp_tools_deferred', 'attachments'])
  expect(group(v, 'mcp_tools_deferred').outside).toBe(true)
  expect(group(v, 'memory_files').items.map((x: any) => `${x.tokens} ${x.name} ${x.note}`)).toEqual([
    '3000 repo/CLAUDE.md Project',
    '2700 .claude/CLAUDE.md User',
    '2500 rules/messaging.md Project',
    '800 rules/small.md Project',
  ])
  // one row a server, named as its tools name it, so the 30-day count finds it
  expect(group(v, 'mcp_tools_deferred').items.map((x: any) => `${x.tokens} ${x.name} ${x.note}`)).toEqual(['700 docs 2 tools, 1 loaded', '300 shop 1 tool'])
  expect(group(v, 'messages').items[0]).toEqual({ name: 'tool Bash', tokens: 15_500, note: null })
  expect(group(v, 'attachments').items.map((x: any) => x.name)).toEqual(['hook_success', 'hook_additional_context'])
})

test('advice names what the listed items take and the documented setting, heaviest first', () => {
  const v = contextView(breakdown(), 5, { '/repo/CLAUDE.md': { bytes: 9_000, share: 0.04 }, '/repo/.claude/rules/small.md': { bytes: 900, share: 0.01 } }, null)!
  expect(advised(v, /paths:/)).toEqual(expect.objectContaining({ tokens: 3_300 }))
  expect(advised(v, /paths:/).text).toContain('rules/messaging.md, rules/small.md')
  expect(advised(v, /English/)).toEqual(expect.objectContaining({ tokens: 3_000 }))
  expect(advised(v, /English/).text).not.toContain('small.md')
  // a skill listed by name only is left alone; a plugin or account skill does not hear skillOverrides
  expect(advised(v, /name-only/)).toEqual(expect.objectContaining({ tokens: 400 }))
  expect(advised(v, /name-only/).text).toContain('lint')
  expect(advised(v, /name-only/).text).not.toContain('release')
  expect(advised(v, /skillListingMaxDescChars/)).toEqual(expect.objectContaining({ tokens: 343 }))
  expect(advised(v, /one line/).text).toContain('budget')
  expect(advised(v, /one line/).text).not.toContain('Explore')
  expect(advised(v, /hook/i)).toEqual(expect.objectContaining({ tokens: 3_779 }))
  expect(advised(v, /deniedMcpServers/)).toEqual(expect.objectContaining({ tokens: 1_400 }))
  const order = v.advice.map((a: any) => a.tokens)
  expect(order).toEqual([...order].sort((a, b) => b - a))
  // nothing counted yet: no line about use, no calls on a row
  expect(advised(v, /not called/)).toBeUndefined()
  expect(group(v, 'skills').items[0].calls).toBeUndefined()
})

test('a MEMORY.md past the documented load cap is named', () => {
  const b = breakdown()
  b.memoryFiles.push({ path: '/home/.claude/projects/x/memory/MEMORY.md', type: 'AutoMem', tokens: 9_000 })
  const v = contextView(b, 5, { '/home/.claude/projects/x/memory/MEMORY.md': { bytes: 29_497, share: 0 } }, null)!
  expect(advised(v, /25 KB/).text).toContain('29 KB')
  expect(advised(contextView(b, 5, { '/home/.claude/projects/x/memory/MEMORY.md': { bytes: 10_000, share: 0 } }, null)!, /25 KB/)).toBeUndefined()
})

test('a list shows 15 rows and sums the rest', () => {
  const b = breakdown()
  b.memoryFiles = Array.from({ length: 20 }, (_, i) => ({ path: `/repo/docs/f${i}.md`, type: 'Project', tokens: 100 + i }))
  const g = group(contextView(b, 5, {}, null)!, 'memory_files')
  expect(g.items.length).toBe(15)
  expect(g.items[0].tokens).toBe(119)
  expect(g.more).toEqual({ n: 5, tokens: 100 + 101 + 102 + 103 + 104 })
})

test('with a 30-day count the rows carry their calls and the idle ones are named', () => {
  const use = saneUse({ day: '2026-12-11', days: 30, files: 12, cut: false, skill: { lint: 4 }, agent: {}, mcp: { docs: 7 } })!
  const v = contextView(breakdown(), 5, {}, use)!
  expect(v.use).toEqual({ day: '2026-12-11', days: 30, files: 12, cut: false })
  expect(group(v, 'skills').items.map((x: any) => `${x.name} ${x.calls}`)).toEqual(['lint 4', 'anthropic-skills:docs 0', 'release 0'])
  // the count keeps an account skill by its last part
  const both = contextView(breakdown(), 5, {}, saneUse({ ...use, skill: { lint: 4, docs: 2 } }))!
  expect(group(both, 'skills').items.map((x: any) => `${x.name} ${x.calls}`)).toEqual(['lint 4', 'anthropic-skills:docs 2', 'release 0'])
  expect(advised(both, /skills? not called/).text).not.toContain('docs')
  // a built-in agent cannot be taken off the listing: no count on it
  expect(group(v, 'custom_agents').items.map((x: any) => `${x.name} ${x.calls}`)).toEqual(['budget 0', 'Explore undefined'])
  expect(advised(v, /skills not called/).text).toContain('anthropic-skills:docs, release')
  expect(advised(v, /skills not called/).text).not.toContain('lint')
  expect(advised(v, /agents? not called/).text).toContain('budget')
  expect(advised(v, /servers? not called/).text).toContain('shop')
  expect(advised(v, /servers? not called/).text).not.toContain('docs')
})

test('a count out of bounds is no count', () => {
  const ok = { day: '2026-12-11', days: 30, files: 1, cut: false, skill: {}, agent: {}, mcp: {} }
  expect(saneUse(ok)).not.toBeNull()
  expect(saneUse(null)).toBeNull()
  expect(saneUse({ ...ok, day: '11.12.2026' })).toBeNull()
  expect(saneUse({ ...ok, days: 0 })).toBeNull()
  expect(saneUse({ ...ok, days: 366 })).toBeNull()
  expect(saneUse({ ...ok, files: -1 })).toBeNull()
  expect(saneUse({ ...ok, skill: [] })).toBeNull()
  expect(saneUse({ ...ok, mcp: { a: 'many' } })).toBeNull()
  expect(saneUse({ ...ok, agent: { ['x'.repeat(101)]: 1 } })).toBeNull()
  expect(saneUse({ ...ok, skill: Object.fromEntries(Array.from({ length: 501 }, (_, i) => [`s${i}`, 1])) })).toBeNull()
  // a name the object's prototype also has is still only a count
  expect(contextView(breakdown(), 5, {}, saneUse({ ...ok, skill: { constructor: 2 } }))!.advice.length).toBeGreaterThan(0)
})

test('a breakdown that is not one gives no view, and wild values are cut to their bounds', () => {
  expect(contextView(null, 5, {}, null)).toBeNull()
  expect(contextView({ categories: 'x' }, 5, {}, null)).toBeNull()
  const b = breakdown()
  b.totalTokens = Number.NaN
  b.rawMaxTokens = 1e99
  b.memoryFiles = [
    { path: `/repo/${'n'.repeat(500)}\u0007.md`, type: 'Project', tokens: -5 },
    { path: 42, type: 'Project', tokens: 10 },
    'not a file',
  ]
  b.skills = 'none'
  b.agents = [{ agentType: 'a\nb', source: 'userSettings', tokens: Number.POSITIVE_INFINITY }]
  const v = contextView(b, 5, {}, null)!
  expect(v.total).toBe(0)
  expect(v.window).toBe(10_000_000)
  const files = group(v, 'memory_files').items
  expect(files.length).toBe(1)
  expect(files[0].tokens).toBe(0)
  expect(files[0].name.length).toBeLessThanOrEqual(60)
  expect(files[0].name).not.toContain('\u0007')
  expect(group(v, 'skills').items).toEqual([])
  expect(group(v, 'custom_agents').items).toEqual([{ name: 'a b', tokens: 0, note: 'userSettings' }])
})

// the engine hands a path on in the host's own form
const slashed = (p: string) => p.split(String.fromCharCode(92)).join('/')

// engine stand-ins: a session that answers usage with the breakdown above and counts every call the press could make
function engine(on: any) {
  const seen = { usage: 0, reads: [] as string[], opened: [] as string[], submitted: 0, ran: [] as string[][], store: {} as Record<string, unknown> }
  on('session.usage', () => {
    seen.usage++
    return { value: { startedAt: 1, rateLimits: [], context: { tokens: 60_000, window: 1_000_000, percent: 6, breakdown: breakdown() } } }
  })
  on('agent.list', () => ({ value: [] }))
  on('clock.now', () => ({ value: 1_000_000 }))
  on('store.get', (_: unknown, e: { key: string }) => ({ value: seen.store[e.key] }))
  on('store.set', (_: unknown, e: { key: string; value: unknown }) => {
    seen.store[e.key] = e.value
    return { value: undefined }
  })
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  on('session.cwd', () => ({ value: '/repo' }))
  on('session.id', () => ({ value: 's1' }))
  on('fs.exists', () => ({ value: false }))
  on('fs.stat', (_: unknown, e: { path: string }) => {
    if (!slashed(e.path).endsWith('/repo/CLAUDE.md')) throw new Error('ENOENT')
    return { value: { kind: 'file', size: 9_000, mtimeMs: 1, isLink: false } }
  })
  on('fs.read', (_: unknown, e: { path: string }) => {
    seen.reads.push(slashed(e.path).replace(/^[A-Za-z]:/, ''))
    return { value: `${'\u00e7\u011f\u0131\u015f'.repeat(100)}${'a'.repeat(600)}` }
  })
  on('ui.open', (_: unknown, e: { id: string }) => {
    seen.opened.push(e.id)
    return { value: { isPlaced: true } }
  })
  on('prompt.submit', (_: unknown, e: { text: string }) => {
    seen.submitted++
    return { text: e.text }
  })
  return seen
}

const settle = async () => {
  for (let i = 0; i < 20; i++) await new Promise(r => setTimeout(r, 0))
}
const band = ($: any, surface: string) => $.ui.mount({ plugin: 'taskpass', surface, component: 'AbovePrompt', props: { hasSurvey: false, isWorking: false, maxRows: 10 } } as any)
const paneAt = { plugin: 'taskpass', surface: 'vscode', component: 'Pane', requestId: 'context', props: { title: 'Context', isFocused: false, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} } } as any

test('the c figure is a button: nothing is read until it is pressed, then the pane lists the context and sends nothing', async ($, on) => {
  const seen = engine(on)
  await $.session.start({ cwd: '/repo', surface: 'vscode', isInteractive: true })
  for (const surface of ['desktop', 'vscode']) {
    const ui = await band($, surface)
    expect(await ui.find({ type: 'Button', key: 'ctx' } as any)).toBeDefined()
    await ui.unmount()
  }
  expect(seen.reads).toEqual([])
  expect(seen.opened).toEqual([])
  const before = seen.usage

  const ui = await band($, 'vscode')
  await ui.press({ key: 'ctx' } as any)
  await settle()
  await ui.unmount()
  expect(seen.opened).toEqual(['context'])
  // one usage call a press; only a listed memory file is read, for its language share
  expect(seen.usage).toBe(before + 1)
  expect(seen.reads).toEqual(['/repo/CLAUDE.md'])
  expect(seen.submitted).toBe(0)

  const pane = await $.ui.mount(paneAt)
  expect((await pane.find({ type: 'Text', text: /tokens in use/ }))?.text).toContain('60,000 of 1.0M')
  expect(await pane.find({ type: 'Text', text: /Memory files · 9,000/ })).toBeDefined()
  expect(await pane.find({ type: 'Text', text: /repo\/CLAUDE\.md/ })).toBeDefined()
  expect(await pane.find({ type: 'Text', text: /name-only/ })).toBeDefined()
  // the stand-in file is 40 % Turkish letters
  expect(await pane.find({ type: 'Text', text: /in English/ })).toBeDefined()
  expect(await pane.find({ type: 'Button', key: 'ctx-refresh' } as any)).toBeDefined()
  await pane.unmount()
})

test('the pane before any press says so and reads nothing', async ($, on) => {
  const seen = engine(on)
  await $.session.start({ cwd: '/repo', surface: 'vscode', isInteractive: true })
  const pane = await $.ui.mount(paneAt)
  expect(await pane.find({ type: 'Text', text: /Reading the context/ })).toBeDefined()
  await pane.unmount()
  expect(seen.reads).toEqual([])
})

// the pane has its buttons once `c` was pressed
const openPane = async ($: any) => {
  const ui = await band($, 'vscode')
  await ui.press({ key: 'ctx' } as any)
  await settle()
  await ui.unmount()
}

const counted = { day: '2026-12-11', days: 30, files: 12, cut: false, skill: { lint: 4 }, agent: {}, mcp: { docs: 7 } }

test('Count 30-day use runs the counter once for this folder, keeps the count and marks the rows', async ($, on) => {
  const seen = engine(on)
  on('process.run', (_: unknown, e: { argv: readonly string[] }) => {
    // the board's launcher, which each session asks for
    if (/board[.]mjs$/.test(e.argv[1] ?? '')) return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    seen.ran.push([...e.argv])
    return { value: { exitCode: 0, stdout: `${JSON.stringify(counted)}\n`, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  await $.session.start({ cwd: '/repo', surface: 'vscode', isInteractive: true })
  await openPane($)
  const pane = await $.ui.mount(paneAt)
  expect(seen.ran).toEqual([])
  await pane.press({ key: 'ctx-use' } as any)
  await settle()
  await pane.unmount()
  expect(seen.ran.length).toBe(1)
  const argv = seen.ran[0]!
  expect(argv[0]).toBe('node')
  expect(slashed(argv[1]!).endsWith('/tools/usage-count.mjs')).toBe(true)
  expect(argv.slice(2)).toEqual(['--cwd', '/repo', '--days', '30'])
  expect(seen.store['ctxUse:/repo']).toEqual(counted)
  expect(seen.submitted).toBe(0)

  const after = await $.ui.mount(paneAt)
  expect(await after.find({ type: 'Text', text: /12 transcripts of this folder, last 30 days/ })).toBeDefined()
  expect(await after.find({ type: 'Text', text: /4 calls/ })).toBeDefined()
  expect(await after.find({ type: 'Text', text: /skills not called here in 30 days: anthropic-skills:docs, release/ })).toBeDefined()
  await after.unmount()
})

test('a counter that fails or prints something else leaves no count', async ($, on) => {
  const seen = engine(on)
  const toasts: string[] = []
  const outs = [
    { exitCode: 2, stdout: JSON.stringify(counted), stderr: 'usage-count: bad' },
    { exitCode: 0, stdout: 'not json', stderr: '' },
    { exitCode: 0, stdout: JSON.stringify({ ...counted, days: 0 }), stderr: '' },
    { exitCode: 0, stdout: `${JSON.stringify(counted)}${' '.repeat(200_000)}`, stderr: '' },
  ]
  on('process.run', (_: unknown, e: { argv: readonly string[] }) => {
    const out = /board[.]mjs$/.test(e.argv[1] ?? '') ? { exitCode: 0, stdout: '', stderr: '' } : outs.shift()!
    return { value: { ...out, isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('ui.toast', (_: unknown, e: { text: string }) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  await $.session.start({ cwd: '/repo', surface: 'vscode', isInteractive: true })
  await openPane($)
  for (let i = 0; i < 4; i++) {
    const pane = await $.ui.mount(paneAt)
    await pane.press({ key: 'ctx-use' } as any)
    await settle()
    await pane.unmount()
  }
  expect(outs.length).toBe(0)
  expect(toasts.length).toBe(4)
  expect(toasts[0]).toContain('could not count')
  expect(seen.store['ctxUse:/repo']).toBeUndefined()
  // a failed count does not redraw the pane
  expect(seen.opened).toEqual(['context'])
})
