// /taskpass typed by the person: each word does what its button does, says so in a toast and gives Claude nothing to read.
import { expect, test } from 'claude-code/testing'
import { AUTO, drain, engine, mount, PROJECT, runWorld, sent, settle, start, turn, unbound, goOn } from './world.ts'
import type { World } from './world.ts'

// a one-shot timer of the test world fires only when told: Auto acts on one, a moment after the command is over
let world: World
const run = (on: any, w: World) => {
  world = w
  engine(on, w)
}
const type = async ($: any, args: string, kind = 'composer', presentation?: { isFullscreen: boolean; columns: number }) => {
  const r = await $.command.run({ command: 'taskpass', args, origin: { kind }, ...(presentation !== undefined ? { presentation } : {}) } as any)
  await settle()
  const due = (world.afters ?? []).filter(t => t.ms === 20)
  world.afters = (world.afters ?? []).filter(t => t.ms !== 20)
  for (const t of due) t.fire()
  await drain()
  return r
}
const auto = (w: any) => w.store[AUTO] as { on: boolean; max: number; accept?: boolean }
const last = (w: any) => w.toasts[w.toasts.length - 1] ?? ''
const panes = (on: any) => {
  const ids: string[] = []
  on('ui.open', (_: unknown, e: { id: string }) => {
    ids.push(e.id)
    return { value: { isPlaced: true } }
  })
  return ids
}
const ASKS = '❓ [person] Which one? Suggestion: a, because b.'

test('the session registers /taskpass, to run while a turn runs too', async ($, on) => {
  const w = runWorld()
  const specs: any[] = []
  on('command.register', (_: unknown, e: any) => {
    specs.push(e)
    return { value: { command: e.name } }
  })
  run(on, w)
  await start($, w)
  expect(specs.map(s => [s.name, s.immediate])).toEqual([['taskpass', true]])
})

test('auto off turns Auto off, auto on turns it on; a word that is so already changes nothing', async ($, on) => {
  const w = runWorld()
  run(on, w)
  await start($, w)
  await type($, 'auto off')
  expect([auto(w).on, last(w)]).toEqual([false, 'taskpass: Auto is off'])
  await type($, 'auto off')
  expect(auto(w).on).toBe(false)
  await type($, '  AUTO   on ')
  expect([auto(w).on, last(w)]).toEqual([true, 'taskpass: Auto is on for .task/w.md'])
  await type($, 'auto on')
  expect(auto(w).on).toBe(true)
})

test('auto on while a turn runs sends nothing', async ($, on) => {
  const w = runWorld()
  w.store[AUTO] = { on: false, max: 10, day: '', used: 0, lastAt: 0 }
  run(on, w)
  await start($, w)
  await $.turn.start({ text: 'x', turnId: 't' })
  await type($, 'auto on')
  expect([auto(w).on, w.submitted]).toEqual([true, []])
})

test('auto on in an idle chat sends the plan check at once, though Claude Code draws itself at work while a command runs', async ($, on) => {
  const w = runWorld()
  w.store[AUTO] = { on: false, max: 10, day: '', used: 0, lastAt: 0 }
  run(on, w)
  await start($, w)
  await $.turn.start({ text: 'x', turnId: 't' })
  await $.turn.complete({ ...turn, answer: goOn('Done.') })
  await drain()
  // a subagent's turn is not the chat's
  await $.turn.start({ text: 'x', turnId: 'u', agentId: 'a1' })
  await settle()
  const props = { hasSurvey: false, isWorking: true, maxRows: 10 }
  const row = await $.ui.mount({ plugin: 'taskpass', surface: 'terminal', component: 'AbovePrompt', props } as any)
  const beside = await $.ui.mount({ plugin: 'taskpass', surface: 'terminal', component: 'BesidePrompt', viewport: { columns: 80, rows: 30, isFullscreen: true }, props: { maxColumns: 0, floatRows: 10, floatColumns: 80, isWorking: true } } as any)
  await type($, 'auto on')
  await drain()
  expect([auto(w).on, w.submitted.length]).toEqual([true, 1])
  // one message, the check's own
  expect(w.toasts.map(t => t.slice(0, 40))).toEqual(['taskpass: Auto is on. First Claude compa'])
  await beside.unmount()
  await row.unmount()
})

test('auto on in a chat with no plan says what is missing, as the button does', async ($, on) => {
  const w = unbound({ files: {} })
  run(on, w)
  await start($, w)
  await type($, 'auto on')
  expect(w.toasts.length).toBe(1)
  expect(last(w)).toMatch(/^taskpass: Auto did not start/)
})

test('auto on in Off mode changes nothing and names the word that helps', async ($, on) => {
  const w = runWorld()
  w.store[PROJECT] = { mode: 'off', threshold: 150_000, at: 1 }
  w.store[AUTO] = { on: false, max: 10, day: '', used: 0, lastAt: 0 }
  run(on, w)
  await start($, w)
  await type($, 'auto on')
  expect([auto(w).on, last(w)]).toEqual([false, 'taskpass: type /taskpass on first, taskpass is off in this chat'])
})

test('limit takes 5, 10, 25, 50 and 100 and no other number', async ($, on) => {
  const w = runWorld()
  run(on, w)
  await start($, w)
  for (const n of [5, 10, 25, 50, 100]) {
    await type($, `limit ${n}`)
    expect([auto(w).max, last(w)]).toEqual([n, `taskpass: limit ${n} for .task/w.md`])
  }
  for (const bad of ['', '0', '9', '20', '60', '101', '-10', '1e1', '10.0', '010', 'ten', '20 30']) {
    await type($, `limit ${bad}`)
    expect([bad, auto(w).max, last(w).startsWith('Usage: /taskpass ')]).toEqual([bad, 100, true])
  }
  expect(auto(w).on).toBe(true)
})

// in parts: over 50 commands in one test ran into its 5 s on a loaded machine
const threshold = (w: World) => (w.store[PROJECT] as { threshold: number }).threshold
for (const [form, k] of [['50', ''], ['50k', 'k'], ['50K', 'K']] as const) {
  test(`threshold takes the sizes a click steps through, written as ${form}`, async ($, on) => {
    const w = runWorld()
    run(on, w)
    await start($, w)
    for (const n of [50, 100, 150, 200, 250, 300, 400]) {
      await type($, 'threshold 100')
      await type($, `threshold ${n}${k}`)
      expect([n, threshold(w), last(w)]).toEqual([n, n * 1000, `taskpass: threshold ${n}k in this chat`])
    }
  })
}
for (const [what, words] of [
  ['number', ['', '0', '49', '75', '350', '401', '500', '-50']],
  ['form', ['50000', '5e1', '50.0', '050', '50kk', 'k', 'on', '50 100']],
] as const) {
  test(`threshold takes no other ${what}`, async ($, on) => {
    const w = runWorld()
    run(on, w)
    await start($, w)
    await type($, 'threshold 400')
    const before = JSON.stringify(w.store)
    for (const bad of words) {
      await type($, `threshold ${bad}`)
      expect([bad, JSON.stringify(w.store) === before, last(w).startsWith('Usage: /taskpass ')]).toEqual([bad, true, true])
    }
  })
}

test('threshold needs no plan and leaves the mode and Auto as they are', async ($, on) => {
  const w = unbound()
  w.store[PROJECT] = { mode: 'off', threshold: 300_000, renew: 'clear', at: 1 }
  run(on, w)
  await start($, w)
  await type($, 'threshold 50')
  expect(w.store[PROJECT]).toMatchObject({ mode: 'off', threshold: 50_000, renew: 'clear' })
  expect([last(w), w.submitted]).toEqual(['taskpass: threshold 50k in this chat', []])
})

test('accept on and accept off set Accept of the plan, twice the same word keeps it', async ($, on) => {
  const w = runWorld()
  run(on, w)
  await start($, w)
  for (const [word, is] of [['on', true], ['on', true], ['off', undefined], ['off', undefined]] as const) {
    await type($, `accept ${word}`)
    expect([auto(w).accept, last(w)]).toEqual([is, `taskpass: Accept is ${word} for .task/w.md`])
  }
})

test('limit and accept in a chat with no plan say so and store nothing', async ($, on) => {
  const w = unbound()
  run(on, w)
  await start($, w)
  const before = JSON.stringify(w.store)
  for (const word of ['limit 25', 'accept on']) {
    await type($, word)
    expect(last(w)).toBe('taskpass: this chat has no plan file, and the limit and Accept belong to one')
  }
  expect(JSON.stringify(w.store)).toBe(before)
})

test('off and on set the mode of this chat, twice the same word keeps it', async ($, on) => {
  const w = runWorld()
  run(on, w)
  await start($, w)
  for (const [word, mode] of [['off', 'off'], ['off', 'off'], ['on', 'over'], ['on', 'over']]) {
    await type($, word!)
    expect([(w.store[PROJECT] as { mode: string }).mode, last(w)]).toEqual([mode, `taskpass is ${word} in this chat`])
  }
})

test('plan, sound and help open their window and say nothing', async ($, on) => {
  const w = runWorld()
  const ids = panes(on)
  run(on, w)
  await start($, w)
  for (const word of ['plan', 'sound', 'help']) await type($, word)
  expect([ids, w.toasts]).toEqual([['plans', 'sound', 'help'], []])
})

test('board opens the board in the browser: the launcher runs once with --open, and Claude is sent nothing', async ($, on) => {
  const w = runWorld()
  run(on, w)
  await start($, w)
  w.wakes = []
  await type($, 'board', 'plugin')
  expect([w.wakes, w.toasts]).toEqual([[], []])
  await type($, 'board')
  expect(w.wakes.map(a => [a[0], a[1]!.endsWith('/board/board.mjs'), a.slice(2)])).toEqual([['node', true, ['--open']]])
  expect([last(w), w.submitted]).toEqual(['taskpass: the board opens in your browser, http://localhost:4747/', []])
})

test('board says why it did not open, in the words of the launcher and not its stack', async ($, on) => {
  const w = runWorld({ fails: "file:///C:/p/board/client.mjs:49\n    throw Error(taken)\n    ^\n\nError: Port 4747 is taken by another program.\n    at ask (file:///C:/p/board/client.mjs:49:11)" })
  run(on, w)
  await start($, w)
  await type($, 'board')
  expect(last(w)).toBe('taskpass: the board did not open: Port 4747 is taken by another program.')
})

test('board on a system that is not Windows says so and starts nothing', async ($, on) => {
  const w = runWorld({ platform: 'macos' })
  run(on, w)
  await start($, w)
  await type($, 'board')
  expect([last(w), w.wakes ?? []]).toEqual(['taskpass: the board works on Windows only, and this is macOS', []])
})

test('any other word prints the usage and changes nothing', async ($, on) => {
  const w = runWorld()
  const ids = panes(on)
  run(on, w)
  await start($, w)
  const before = JSON.stringify(w.store)
  const bad = ['', 'auto', 'auto maybe', 'auto on now', 'accept', 'accept yes', 'cpu', 'cpu maybe', 'cpu on now', 'board on', 'approve', 'save handoff', 'constructor', '__proto__', 'x'.repeat(5_000)]
  for (const word of bad) await type($, word)
  expect(w.toasts.length).toBe(bad.length)
  for (const t of w.toasts) expect(t).toBe('Usage: /taskpass auto on|off · limit 5|10|25|50|100 · threshold 50|100|150|200|250|300|400 · accept on|off · findings on|off · cpu on|off · on|off · plan · sound · board · help')
  expect([JSON.stringify(w.store), ids, w.submitted]).toEqual([before, [], []])
})

test('where a terminal would cut the usage the toast names the help, and the help of a terminal starts with the usage', async ($, on) => {
  const w = runWorld()
  run(on, w)
  await start($, w)
  for (const [isFullscreen, columns, cut] of [[true, 45, false], [false, 45, true], [false, 200, false]] as const) {
    await type($, 'x', 'composer', { isFullscreen, columns })
    expect([columns, last(w) === 'taskpass: see /taskpass help', last(w).startsWith('Usage: ')]).toEqual([columns, cut, !cut])
  }
  const help = await $.ui.mount({ plugin: 'taskpass', surface: 'terminal', component: 'Pane', requestId: 'help', props: { id: 'help', title: 'taskpass help', placement: 'inline', bodyColumns: 80 } } as any)
  expect(((await help.findAll({ type: 'Text' } as any)) as any[])[0]?.text).toMatch(/^Usage: \/taskpass auto on\|off/)
  await help.unmount()
})

test('the answer holds no text and no context: nothing of it reaches Claude', async ($, on) => {
  const w = runWorld()
  panes(on)
  run(on, w)
  await start($, w)
  for (const word of ['auto off', 'limit 25', 'threshold 50', 'plan', 'nonsense']) {
    const r = await type($, word)
    expect([word, r?.text, r?.context]).toEqual([word, undefined, undefined])
  }
  // the engine's own run of the command is not asked for
  expect(w.goals).toEqual([])
})

test('a command that a plugin, a schedule or a peer runs does nothing', async ($, on) => {
  const w = runWorld()
  const ids = panes(on)
  run(on, w)
  await start($, w)
  const before = JSON.stringify(w.store)
  for (const kind of ['plugin', 'peer', 'schedule', 'task-notification']) for (const word of ['auto off', 'threshold 50', 'plan', 'x']) await type($, word, kind)
  expect([JSON.stringify(w.store), ids, w.toasts]).toEqual([before, [], []])
})

test('/taskpass is no prompt: the open question stays, so auto on after it does not run over the question', async ($, on) => {
  const w = runWorld()
  w.store[AUTO] = { on: false, max: 10, day: '', used: 0, lastAt: 0 }
  run(on, w)
  await start($, w)
  await $.classic.Stop({ hook_event_name: 'Stop', last_assistant_message: goOn(ASKS), stop_hook_active: false, session_id: 's', transcript_path: 't', cwd: 'C:/repo' } as any)
  await $.turn.complete({ ...turn, answer: goOn(ASKS) })
  await settle()
  const has = async () => {
    const row = await mount($, 'vscode')
    const text = JSON.stringify(await row.findAll({ type: 'Button' } as any))
    await row.unmount()
    return text
  }
  const before = await has()
  await $.prompt.submit({ text: '/taskpass auto on', origin: { kind: 'composer' }, command: { name: 'taskpass', args: 'auto on' } } as any)
  await settle()
  expect(await has()).toBe(before)
  await type($, 'auto on')
  expect([auto(w).on, sent(w)]).toEqual([true, []])
})
