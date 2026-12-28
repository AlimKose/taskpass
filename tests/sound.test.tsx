import { expect, test } from 'claude-code/testing'

// engine stand-ins: the sound store, the process calls and the panes taskpass opens
const ON = { on: true, tone: 'glass' }
function engine(on: any, store: Record<string, unknown> = { sound: ON }, fail = false, platform = 'windows') {
  const seen = { now: 1_000_000, store, ran: [] as string[][], wavs: [] as (string | undefined)[], opened: [] as string[] }
  on('session.usage', () => ({ value: { startedAt: 1, rateLimits: [], context: { tokens: 60_000, window: 1_000_000, percent: 6, breakdown: null } } }))
  on('agent.list', () => ({ value: [] }))
  on('clock.now', () => ({ value: seen.now }))
  on('session.info', () => ({ value: { transcriptPath: '', platform } }))
  on('classic.Stop', () => ({}))
  on('classic.Notification', () => ({}))
  on('store.get', (_: unknown, e: { key: string }) => ({ value: seen.store[e.key] }))
  on('store.set', (_: unknown, e: { key: string; value: unknown }) => {
    seen.store[e.key] = e.value
    return { value: undefined }
  })
  on('store.delete', (_: unknown, e: { key: string }) => {
    delete seen.store[e.key]
    return { value: undefined }
  })
  on('store.keys', () => ({ value: Object.keys(seen.store) }))
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  on('session.cwd', () => ({ value: '/repo' }))
  on('session.id', () => ({ value: 's1' }))
  on('fs.exists', () => ({ value: false }))
  on('ui.open', (_: unknown, e: { id: string }) => {
    seen.opened.push(e.id)
    return { value: { isPlaced: true } }
  })
  on('process.run', (_: unknown, e: { argv: readonly string[]; init?: { env?: Record<string, string> } }) => {
    // the board's launcher, which each session asks for
    if (/board[.]mjs$/.test(e.argv[1] ?? '')) return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    if (fail) throw new Error('ENOENT powershell')
    seen.ran.push([...e.argv])
    seen.wavs.push(e.init?.env?.TASKPASS_WAV)
    return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  return seen
}

// the script is one of three fixed texts; the file's path goes beside it, in the environment
const PLAY = '(New-Object Media.SoundPlayer $env:TASKPASS_WAV).PlaySync()'
const settle = async () => {
  for (let i = 0; i < 20; i++) await new Promise(r => setTimeout(r, 0))
}
const band = ($: any) => $.ui.mount({ plugin: 'taskpass', surface: 'vscode', component: 'AbovePrompt', props: { hasSurvey: false, isWorking: false, maxRows: 10 } } as any)
const paneAt = { plugin: 'taskpass', surface: 'vscode', component: 'Pane', requestId: 'sound', props: { title: 'Sound', isFocused: false, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} } } as any
const slashed = (p: string) => p.split(String.fromCharCode(92)).join('/')

test('the ♪ button opens the Sound pane in every mode and plays nothing', async ($, on) => {
  const seen = engine(on)
  await $.session.start({ cwd: '/repo', surface: 'vscode', isInteractive: true })
  const ui = await band($)
  expect(await ui.find({ type: 'Button', key: 'sound' } as any)).toBeDefined()
  await ui.press({ key: 'sound' } as any)
  await settle()
  await ui.unmount()
  expect(seen.opened).toEqual(['sound'])
  expect(seen.ran).toEqual([])
})

test('a fresh install has Sound off with Soft glass picked; a turn end plays nothing and nothing is written until a press', async ($, on) => {
  const seen = engine(on, {})
  await $.session.start({ cwd: '/repo', surface: 'vscode', isInteractive: true })
  const pane = await $.ui.mount(paneAt)
  expect((await pane.find({ type: 'Button', key: 'snd-on' } as any))?.text).toContain('☐ Sound')
  expect((await pane.find({ type: 'Button', key: 'snd-glass' } as any))?.text).toContain('● Soft glass')
  expect((await pane.find({ type: 'Button', key: 'snd-ding' } as any))?.text).toContain('○ Ding')
  await pane.unmount()
  await stop($)
  await settle()
  expect(seen.ran).toEqual([])
  expect(seen.store.sound).toBeUndefined()
})

test('a pick stores the tone and plays it once: one PowerShell call, the plugin wav for glass, Silent plays nothing', async ($, on) => {
  const seen = engine(on)
  await $.session.start({ cwd: '/repo', surface: 'vscode', isInteractive: true })
  const pane = await $.ui.mount(paneAt)
  await pane.press({ key: 'snd-glass' } as any)
  await settle()
  expect(seen.ran.length).toBe(1)
  const argv = seen.ran[0]!
  expect(argv.slice(0, 3)).toEqual(['powershell', '-NoProfile', '-NonInteractive'])
  expect(argv[4]).toBe(PLAY)
  expect(slashed(seen.wavs[0]!)).toMatch(/\/sounds\/soft-glass\.wav$/)

  await pane.press({ key: 'snd-ding' } as any)
  await settle()
  expect(seen.ran.length).toBe(2)
  expect(seen.ran[1]![4]).toBe(PLAY)
  expect(seen.wavs[1]).toBe('C:\\Windows\\Media\\Windows Ding.wav')
  expect(seen.store.sound).toEqual({ on: true, tone: 'ding' })

  await pane.press({ key: 'snd-beep' } as any)
  await settle()
  expect(seen.ran[2]![4]).toBe('[console]::beep(1400,200)')

  await pane.press({ key: 'snd-silent' } as any)
  await settle()
  expect(seen.ran.length).toBe(3)
  expect(seen.store.sound).toEqual({ on: true, tone: 'silent' })
  await pane.unmount()
})

test('the added tones: ten plugin wavs and two Windows message sounds, each a pick plays its own file once', async ($, on) => {
  const seen = engine(on)
  await $.session.start({ cwd: '/repo', surface: 'vscode', isInteractive: true })
  const pane = await $.ui.mount(paneAt)
  const own: [string, string, string][] = [
    ['ping', 'Glass', 'glass'],
    ['drop', 'Water drop', 'drop'],
    ['harp', 'Harp', 'harp'],
    ['musicbox', 'Music box', 'music-box'],
    ['hum', 'Soft hum', 'hum'],
    ['crystal', 'Crystal', 'crystal'],
    ['three', 'Three notes', 'three-notes'],
    ['pop', 'Bubble pop', 'bubble-pop'],
    ['marimba', 'Marimba', 'marimba'],
    ['bell', 'Soft bell', 'soft-bell'],
  ]
  for (const [id, name, file] of own) {
    expect((await pane.find({ type: 'Button', key: 'snd-' + id } as any))?.text).toContain('○ ' + name)
    await pane.press({ key: 'snd-' + id } as any)
    await settle()
    expect(seen.ran.at(-1)![4]).toBe(PLAY)
    expect(slashed(seen.wavs.at(-1)!).endsWith(`/sounds/${file}.wav`)).toBe(true)
    expect(seen.store.sound).toEqual({ on: true, tone: id })
  }
  await pane.press({ key: 'snd-messaging' } as any)
  await settle()
  expect(seen.ran.at(-1)![4]).toBe(PLAY)
  expect(seen.wavs.at(-1)).toBe('C:\\Windows\\Media\\Windows Notify Messaging.wav')
  await pane.press({ key: 'snd-email' } as any)
  await settle()
  expect(seen.ran.at(-1)![4]).toBe(PLAY)
  expect(seen.wavs.at(-1)).toBe('C:\\Windows\\Media\\Windows Notify Email.wav')
  expect(seen.ran.length).toBe(12)
  await pane.unmount()
})

test('the switch flips Sound and keeps the tone; a pick still plays with Sound off', async ($, on) => {
  const seen = engine(on, { sound: { on: true, tone: 'chimes' } })
  await $.session.start({ cwd: '/repo', surface: 'vscode', isInteractive: true })
  const pane = await $.ui.mount(paneAt)
  expect((await pane.find({ type: 'Button', key: 'snd-on' } as any))?.text).toContain('☑ Sound')
  await pane.press({ key: 'snd-on' } as any)
  await settle()
  expect(seen.store.sound).toEqual({ on: false, tone: 'chimes' })
  expect(seen.ran).toEqual([])
  await pane.press({ key: 'snd-notify' } as any)
  await settle()
  expect(seen.ran.length).toBe(1)
  expect(seen.store.sound).toEqual({ on: false, tone: 'notify' })
  await pane.unmount()
})

const BAD = [{ on: 'yes', tone: 'glass' }, { on: true, tone: 'airhorn' }, null, 7, { tone: 'ding' }]
BAD.forEach((bad, i) => {
  test(`a stored value out of bounds counts as none (${i})`, async ($, on) => {
    const seen = engine(on, { sound: bad })
    await $.session.start({ cwd: '/repo', surface: 'vscode', isInteractive: true })
    const pane = await $.ui.mount(paneAt)
    expect((await pane.find({ type: 'Button', key: 'snd-glass' } as any))?.text).toContain('● Soft glass')
    expect((await pane.find({ type: 'Button', key: 'snd-on' } as any))?.text).toContain('☐ Sound')
    await pane.unmount()
    expect(seen.ran).toEqual([])
  })
})

test('a player that fails or is missing leaves no error and no stored change', async ($, on) => {
  const seen = engine(on, { sound: ON }, true)
  await $.session.start({ cwd: '/repo', surface: 'vscode', isInteractive: true })
  const pane = await $.ui.mount(paneAt)
  await pane.press({ key: 'snd-glass' } as any)
  await settle()
  await pane.unmount()
  expect(seen.store.sound).toEqual({ on: true, tone: 'glass' })
})

const stop = ($: any) => $.classic.Stop({ hook_event_name: 'Stop', session_id: 's1', transcript_path: 't', cwd: '/repo', last_assistant_message: 'Done.' } as any)
const notify = ($: any, type: string) => $.classic.Notification({ hook_event_name: 'Notification', session_id: 's1', transcript_path: 't', cwd: '/repo', message: 'm', notification_type: type } as any)

test('a turn end plays the chosen tone once, in any mode, with the glass wav by default', async ($, on) => {
  const seen = engine(on)
  await $.session.start({ cwd: '/repo', surface: 'vscode', isInteractive: true })
  await stop($)
  await settle()
  expect(seen.ran.length).toBe(1)
  expect(slashed(seen.wavs[0]!)).toContain('/sounds/soft-glass.wav')
})

// a turn that only takes in a subagent's report ends while others still work: nobody is waited for. Seen live 2026-12-22, five left
const AGENT = { id: 'a1', type: 'subagent', status: 'running', description: 'x', agent_type: 'Explore' }
const SHELL = { id: 'b1', type: 'shell', status: 'running', description: 'server', command: 'node server.js' }
const REPORT = { text: '<task-notification><task-id>a0</task-id></task-notification>', origin: { kind: 'task-notification' } }
const PERSON = { text: 'go on', origin: { kind: 'composer' } }
const REPORT_CASES: [string, object[], object[], string, boolean][] = [
  ['a report while another subagent runs is quiet', [REPORT], [AGENT], 'Noted.', false],
  ['a report while a workflow runs is quiet', [REPORT], [{ ...AGENT, type: 'workflow' }], 'Noted.', false],
  ['the last report plays', [REPORT], [], 'All done.', true],
  ['a report beside a background shell alone plays: a server never ends', [REPORT], [SHELL], 'All done.', true],
  ['a report whose answer asks plays', [REPORT], [AGENT], '❗ [reversible] Shall I go on? Suggestion: yes, because x', true],
  ['the answer to a person plays while subagents run', [PERSON], [AGENT], 'Started.', true],
  ['a report that lands in the turn of a person takes no sound from it', [PERSON, REPORT], [AGENT], 'Started.', true],
]
for (const [name, prompts, tasks, answer, plays] of REPORT_CASES) {
  test(`turn-end sound: ${name}`, async ($, on) => {
    const seen = engine(on)
    on('prompt.submit', (_: unknown, e: { text: string }) => ({ text: e.text }))
    await $.session.start({ cwd: '/repo', surface: 'vscode', isInteractive: true })
    // the turn before is over, and its ring was stopped
    await stop($)
    await settle()
    const quiet = await ringOf($)
    await quiet.ui.press({ key: 'ring' } as any)
    await settle()
    await quiet.ui.unmount()
    seen.ran.length = 0
    seen.now += 60_000
    for (const p of prompts) await $.prompt.submit(p as any)
    await settle()
    await $.classic.Stop({ hook_event_name: 'Stop', session_id: 's1', transcript_path: 't', cwd: '/repo', last_assistant_message: answer, background_tasks: tasks, session_crons: [] } as any)
    await settle()
    const up = await ringOf($)
    expect([seen.ran.length, up.ring !== undefined]).toEqual([plays ? 1 : 0, plays])
    await up.ui.unmount()
  })
}

test('Sound off, or the Silent tone, plays nothing at a turn end or a wait', async ($, on) => {
  const seen = engine(on, { sound: { on: false, tone: 'ding' } })
  await $.session.start({ cwd: '/repo', surface: 'vscode', isInteractive: true })
  await stop($)
  await notify($, 'permission_prompt')
  await settle()
  expect(seen.ran).toEqual([])
})

test('a permission or idle wait plays; taskpass\'s own notify does not; a Stop and a Notification together play once', async ($, on) => {
  const seen = engine(on, { sound: { on: true, tone: 'beep' } })
  await $.session.start({ cwd: '/repo', surface: 'vscode', isInteractive: true })
  await notify($, 'plugin_notification')
  await settle()
  expect(seen.ran).toEqual([])
  await notify($, 'permission_prompt')
  await stop($)
  await settle()
  expect(seen.ran.length).toBe(1)
  expect(seen.ran[0]![4]).toBe('[console]::beep(1400,200)')
  seen.now += 5_000
  await notify($, 'idle_prompt')
  await settle()
  expect(seen.ran.length).toBe(2)
})

test('a player that could not run is named in the pane, and the line goes once a tone plays', async ($, on) => {
  engine(on, { sound: ON }, true)
  await $.session.start({ cwd: '/repo', surface: 'vscode', isInteractive: true })
  await stop($)
  await settle()
  const pane = await $.ui.mount(paneAt)
  expect((await pane.find({ type: 'Text', text: /did not play/ } as any))?.text).toContain('PowerShell')
  await pane.unmount()
})

for (const [platform, name] of [['macos', 'macOS'], ['linux', 'Linux'], ['wsl', 'WSL'], ['unknown', 'this system']] as const) {
  test(`no PowerShell on ${platform}: no process at a turn end, the pane says why and has no buttons, the ring still swings`, async ($, on) => {
    const seen = engine(on, { sound: ON }, false, platform)
    await $.session.start({ cwd: '/repo', surface: 'vscode', isInteractive: true })
    await stop($)
    await notify($, 'permission_prompt')
    await settle()
    expect(seen.ran).toEqual([])
    const pane = await $.ui.mount(paneAt)
    expect((await pane.find({ type: 'Text', text: /Sound is off/ } as any))?.text).toContain(name)
    expect(await pane.findAll({ type: 'Button' } as any)).toEqual([])
    await pane.unmount()
    const up = await ringOf($)
    expect(up.ring).toBeDefined()
    await up.ui.unmount()
  })
}

test('a player that is missing never stops the hook: the turn end still returns', async ($, on) => {
  engine(on, { sound: ON }, true)
  await $.session.start({ cwd: '/repo', surface: 'vscode', isInteractive: true })
  await stop($)
  await settle()
})

// the ring swings from a turn end or a wait until its × or the person's next prompt
const ringOf = async ($: any, working = false) => {
  const ui = await $.ui.mount({ plugin: 'taskpass', surface: 'vscode', component: 'AbovePrompt', props: { hasSurvey: false, isWorking: working, maxRows: 10 } } as any)
  const svgs = (await ui.findAll({ type: 'Svg' } as any)) as any[]
  const ring = svgs.find(x => x.props.alt === 'turn ended')
  return { ui, ring, stop: await ui.find({ type: 'Button', key: 'ring' } as any) }
}

test('no ring before a turn end; a turn end raises a ringing blue alarm clock, its × stops it', async ($, on) => {
  engine(on)
  await $.session.start({ cwd: '/repo', surface: 'vscode', isInteractive: true })
  const before = await ringOf($)
  expect(before.ring).toBeUndefined()
  expect(before.stop).toBeUndefined()
  await before.ui.unmount()
  await stop($)
  await settle()
  const up = await ringOf($)
  const svg = JSON.stringify(up.ring)
  expect(svg).toContain('<animateTransform')
  expect(svg).toContain('type=\\"rotate\\"')
  expect(svg).toContain('#3794FF')
  expect(svg).toContain('data-part=\\"bells\\"')
  expect(up.stop?.text).toBe('×')
  await up.ui.press({ key: 'ring' } as any)
  await settle()
  await up.ui.unmount()
  const after = await ringOf($)
  expect(after.ring).toBeUndefined()
  await after.ui.unmount()
})

test('the next prompt of the person stops the ring; a wait raises it again; taskpass\'s own notify does not', async ($, on) => {
  engine(on)
  on('prompt.submit', (_: unknown, e: { text: string }) => ({ text: e.text }))
  await $.session.start({ cwd: '/repo', surface: 'vscode', isInteractive: true })
  await stop($)
  await settle()
  await $.prompt.submit({ text: 'next thing', origin: { kind: 'composer' } } as any)
  await settle()
  const quiet = await ringOf($)
  expect(quiet.ring).toBeUndefined()
  await quiet.ui.unmount()
  await notify($, 'plugin_notification')
  await settle()
  const still = await ringOf($)
  expect(still.ring).toBeUndefined()
  await still.ui.unmount()
  await notify($, 'permission_prompt')
  await settle()
  const up = await ringOf($)
  expect(up.ring).toBeDefined()
  await up.ui.unmount()
})

test('the ring swings with Sound off and in Off mode, and the terminal shows none', async ($, on) => {
  engine(on, { sound: { on: false, tone: 'glass' }, 'project:/repo': { mode: 'off', threshold: 150_000 } })
  await $.session.start({ cwd: '/repo', surface: 'vscode', isInteractive: true })
  await stop($)
  await settle()
  const up = await ringOf($)
  expect(up.ring).toBeDefined()
  expect((await up.ui.find({ type: 'Button', key: 'mode' } as any))?.text).toBe('Off')
  await up.ui.unmount()
  const term = await $.ui.mount({ plugin: 'taskpass', surface: 'terminal', component: 'AbovePrompt', props: { hasSurvey: false, isWorking: false, maxRows: 10 } } as any)
  expect(await term.find({ type: 'Button', key: 'ring' } as any)).toBeUndefined()
  await term.unmount()
})

// the tone volume is a share of the system volume: {10..100} %, steps of 10; none stored is 100 and plays through SoundPlayer;
// under 100 a WPF MediaPlayer with Volume = share
test('the volume row: 100 % by default; − and + move it by 10 within 10..100, store it and play the tone at that share', async ($, on) => {
  const seen = engine(on)
  await $.session.start({ cwd: '/repo', surface: 'vscode', isInteractive: true })
  const pane = await $.ui.mount(paneAt)
  expect((await pane.find({ type: 'Text', text: /Volume \d+ %/ } as any))?.text).toContain('Volume 100 % of system')
  await pane.press({ key: 'snd-vol-up' } as any)
  await settle()
  expect(seen.store.sound).toEqual(ON)
  for (let i = 0; i < 5; i++) await pane.press({ key: 'snd-vol-down' } as any)
  await settle()
  expect(seen.store.sound).toEqual({ on: true, tone: 'glass', vol: 50 })
  expect((await pane.find({ type: 'Text', text: /Volume \d+ %/ } as any))?.text).toContain('Volume 50 % of system')
  const last = slashed(seen.ran.at(-1)![4]!)
  expect(last).toContain('Add-Type -AssemblyName PresentationCore')
  expect(last).toContain('$p.Volume = 0.50')
  expect(last).toContain('$p.Open([uri]$env:TASKPASS_WAV)')
  expect(slashed(seen.wavs.at(-1)!)).toContain('/sounds/soft-glass.wav')
  for (let i = 0; i < 9; i++) await pane.press({ key: 'snd-vol-down' } as any)
  await settle()
  expect(seen.store.sound).toEqual({ on: true, tone: 'glass', vol: 10 })
  await pane.unmount()
})

test('a pick and a turn end play at the stored share; 100 % stays the SoundPlayer call', async ($, on) => {
  const seen = engine(on, { sound: { on: true, tone: 'ding', vol: 30 } })
  await $.session.start({ cwd: '/repo', surface: 'vscode', isInteractive: true })
  await stop($)
  await settle()
  expect(seen.ran.at(-1)![4]).toContain('$p.Open([uri]$env:TASKPASS_WAV)')
  expect(seen.wavs.at(-1)).toBe('C:\\Windows\\Media\\Windows Ding.wav')
  expect(seen.ran.at(-1)![4]).toContain('$p.Volume = 0.30')
  const pane = await $.ui.mount(paneAt)
  for (let i = 0; i < 7; i++) await pane.press({ key: 'snd-vol-up' } as any)
  await settle()
  expect(seen.store.sound).toEqual({ on: true, tone: 'ding', vol: 100 })
  await pane.press({ key: 'snd-ding' } as any)
  await settle()
  expect(seen.ran.at(-1)![4]).toBe(PLAY)
  expect(seen.wavs.at(-1)).toBe('C:\\Windows\\Media\\Windows Ding.wav')
  await pane.unmount()
})

const BAD_VOL = [0, 5, 105, 55, 50.5, '50', null]
BAD_VOL.forEach((vol, i) => {
  test(`a stored volume out of bounds counts as 100 % (${i})`, async ($, on) => {
    const seen = engine(on, { sound: { on: true, tone: 'glass', vol } })
    await $.session.start({ cwd: '/repo', surface: 'vscode', isInteractive: true })
    const pane = await $.ui.mount(paneAt)
    expect((await pane.find({ type: 'Text', text: /Volume \d+ %/ } as any))?.text).toContain('Volume 100 % of system')
    expect((await pane.find({ type: 'Button', key: 'snd-glass' } as any))?.text).toContain('● Soft glass')
    await pane.unmount()
    expect(seen.ran).toEqual([])
  })
})
