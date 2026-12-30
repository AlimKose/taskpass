// The test world: a folder, a store, git, a window and a clock in memory, beneath the plugin. Shared by the hook tests.
import { mainThere, nameId, planTwin, projectLetter, saidCode, SANE_CODE, topNumbers } from '../src/names.mjs'
import { readSteps } from '../src/plan.ts'
import { planLinks } from '../src/plans.ts'
import { codeAt } from '../src/title.ts'

const BLOCK_AT = Date.parse('2026-10-30T10:00:00Z')
export const NOW = BLOCK_AT + 60_000
export const DAY = '2026-10-30'
export const nl = String.fromCharCode(10)
export const block = (next: string, open: string) => ['# w', '', '## HANDOFF 2026-10-30T10:00Z · x', 'Where: a', `Next: ${next}`, 'Pitfall: -', `Open question: ${open}`, ''].join(nl)

export type World = {
  usageGate?: Promise<void>
  // the MessageDisplay hook beneath the plugin throws
  displayFails?: boolean
  // the next store call of this kind on this key waits: a get has read its value by then, a set has written nothing yet
  omitVersion?: boolean
  sessionGate?: Promise<void>
  storeGate?: { op: 'get' | 'set'; key: string; until: Promise<void> }
  tool?: (e: any) => unknown
  afters?: { ms: number; at: number; fire: () => void }[]
  // the waits of a clock.every of 30 s, which fire only when told as those of clock.after do; every other period is as before
  everys?: { fire: () => void }[]
  // the machine as the script of the CPU figure sees it: procs = [pid, parent, start, CPU ms, KB], chats = [pid, start, session id]; a
  // text = what the script prints; none = it fails. looked = how often it ran
  cpu?: { cores: number; procs: number[][]; chats: [number, number, string][] } | string
  looked?: number
  // the time the last look was given
  lookMs?: number
  msg: number
  agents: unknown[]
  file: string
  fileName: string
  surfaces: string[]
  dirty: string
  gitFails?: boolean
  // git status comes back cut at this many characters, isStdoutTruncated set
  gitCut?: number
  headAt: number
  openFails: boolean
  windowId: string
  // the second line of the window script: the open windows of the same VS Code run, space-separated
  live?: string
  // the start times of the processes that run now, for the list a held clear asks for; none = no list
  procs?: number[]
  // those of them another program that still runs started
  theirs?: number[]
  lists?: number
  startedAt: number
  session: string
  now: number
  cwd: string
  store: Record<string, unknown>
  opened: string[]
  argv: readonly string[]
  stdin?: string
  fails?: string
  beneath?: number
  sounds?: string[]
  submitted: string[]
  goals: string[]
  refuseGoal: boolean
  toasts: string[]
  box: string
  fills: string[]
  files?: Record<string, string>
  // this chat's transcript: what fs.read gives for a path ending in <session>.jsonl; read paths are kept
  transcript?: string
  reads?: string[]
  writes: string[]
  asUser?: boolean[]
  size?: number
  // every process.run that is not git or powershell, argv whole (handoff-write calls)
  runs?: string[][]
  // each start of the board's launcher, argv whole: every session asks for it, so it is kept out of runs
  wakes?: string[][]
  // a store write of this key rejects, as one whose lock was not got in time (~0.2% under load)
  refuse?: string
  // the first session.id after a renewal asked for the surfaces throws
  failsRead?: boolean
  // this many store deletes reject first, the same way
  refuseDeletes?: number
  // calls of this name that throw before the next one works
  breaks?: { [call: string]: number }
  // the one git repo: git run in a folder outside it exits 128, as in a folder with no repo; unset = every folder is one
  repo?: string
  // what is on disk at and under each .git, path to text (a file) or to a time (a .git folder, a log); unset = every .git/logs/HEAD is there, at headAt
  git?: Record<string, string | number>
  gitAsked?: string[]
  // what scripts/top-code.mjs answers in place of the codes of `files`; the folders it was asked for; the folder listings by $.fs
  codes?: { exitCode: number; stdout: string } | 'throws'
  codesOf?: string[]
  lists?: number
  // git's common folder of the repo; what scripts/top-number.mjs answers in place of it and the numbers in the names of `files`
  common?: string
  // plan names of the repo's other worktrees
  farPlans?: string[]
  tops?: { exitCode: number; stdout: string } | 'throws'
  // what scripts/blocked-by.mjs answers in place of what `files` say; how often it was asked
  blockers?: { exitCode: number; stdout: string } | 'throws'
  blockersAsked?: number
  // what session.info answers; unset platform = windows
  platform?: string
  transcriptPath?: string
  // what the session does, as session.info tells it; unset = idle
  state?: string
  // paths that are links
  links?: RegExp
  // the .task folders on disk; unset = every folder has one
  taskDirs?: string[]
  // the .task folder the files lie in; a stat of one in another folder finds nothing
  filesIn?: string
  // plans in other projects' .task folders, full path to text; every folder but C:/repo/.task is then read from here alone
  others?: Record<string, string>
  // the folder each process.run of `runs` ran in, same order: init.cwd, else the session's current one
  runCwds?: string[]
}

// the one hand-over or carry in flight: its own key, else the bare key a chat with older code writes
export const slot = (w: World, name: 'handover' | 'carry'): unknown => {
  const value = w.store[Object.keys(w.store).find(k => k.startsWith(`${name}:`)) ?? name] ?? null
  return value !== null && typeof value === 'object' && 'clear' in value ? value.clear : value
}
export const AUTO = 'autoChat:c:/repo#w.md'
// a chat with no key of its own starts from its folder's key; taskpass's own default is off
export const PROJECT = 'project:c:/repo'

export function world(over: Partial<World> = {}): World {
  return {
    msg: 160_000,
    agents: [],
    file: block('first command: ls', '-'),
    fileName: 'w.md',
    surfaces: ['vscode'],
    dirty: '',
    headAt: BLOCK_AT + 60_000,
    openFails: false,
    windowId: '4',
    startedAt: 1,
    session: 's1',
    now: NOW,
    cwd: 'C:/repo',
    // renew 'clear': the route B tests want the /clear route; the default tab has its own tests
    store: { [PROJECT]: { mode: 'over', threshold: 150_000, renew: 'clear', at: 1 }, [AUTO]: { on: true, max: 5, day: '', used: 0, lastAt: 0 }, 'bond:s1': { file: 'w.md', at: 0 } },
    opened: [],
    argv: [],
    submitted: [],
    goals: [],
    refuseGoal: false,
    toasts: [],
    box: '',
    fills: [],
    writes: [],
    ...over,
  }
}

export function engine(on: any, w: World) {
  const breaks = (call: string) => {
    const left = w.breaks?.[call] ?? 0
    if (left === 0) return
    w.breaks![call] = left - 1
    throw new Error(`${call} refused`)
  }
  on('session.usage', async () => {
    // one call waits, the next ones do not
    const gate = w.usageGate
    w.usageGate = undefined
    await gate
    return {
      value: {
        startedAt: w.startedAt,
        rateLimits: [],
        context: {
          tokens: w.msg + 50_000,
          window: 1_000_000,
          percent: 20,
          breakdown: { categories: [{ name: 'Messages', tokens: w.msg, kind: 'used', color: 'x', isDeferred: false }] },
        },
      },
    }
  })
  on('session.id', async () => {
    breaks('session.id')
    const id = w.session
    if (w.sessionGate) {
      const gate = w.sessionGate
      w.sessionGate = undefined
      await gate
    }
    return { value: id }
  })
  on('agent.list', () => ({ value: w.agents }))
  on('session.info', () => ({ value: { transcriptPath: w.transcriptPath ?? `D:/config/projects/C--repo/${w.session}.jsonl`, platform: w.platform ?? 'windows', state: { status: w.state ?? 'idle' } } }))
  on('clock.now', () => ({ value: w.now }))
  // versions as the engine's store keeps them (compare-and-set with ifVersion, an unset key at 0); a test that changes
  // w.store directly moves the version too, as another chat's write would
  const seen: Record<string, { json: string; v: number }> = {}
  let ticks = 0
  const version = (key: string): number => {
    if (w.store[key] === undefined) return 0
    const json = JSON.stringify(w.store[key])
    if (seen[key]?.json !== json) seen[key] = { json, v: ++ticks }
    return seen[key]!.v
  }
  const wrote = (key: string) => {
    if (w.store[key] === undefined) delete seen[key]
    else seen[key] = { json: JSON.stringify(w.store[key]), v: ++ticks }
  }
  const gated = async (op: 'get' | 'set', key: string) => {
    const gate = w.storeGate
    if (gate?.op !== op || gate.key !== key) return
    w.storeGate = undefined
    await gate.until
  }
  on('store.get', async (_: unknown, e: { key: string; isVersioned?: true }) => {
    const got = e.isVersioned === true && !(w.omitVersion && e.key.startsWith('handover:')) ? { value: w.store[e.key], version: version(e.key) } : { value: w.store[e.key] }
    await gated('get', e.key)
    return got
  })
  on('store.set', async (_: unknown, e: { key: string; value: unknown; ifVersion?: number }) => {
    await gated('set', e.key)
    breaks(`set ${e.key.split(':')[0]}`)
    if (w.refuse === e.key) throw new Error('store lock not got in time')
    if (e.ifVersion !== undefined && e.ifVersion !== version(e.key)) return { value: { isSet: false, version: version(e.key) } }
    w.store[e.key] = e.value
    wrote(e.key)
    return { value: e.ifVersion === undefined ? undefined : { isSet: true, version: version(e.key) } }
  })
  on('store.keys', () => (breaks('store.keys'), { value: Object.keys(w.store) }))
  on('store.delete', (_: unknown, e: { key: string; ifVersion?: number }) => {
    if ((w.refuseDeletes ?? 0) > 0) {
      w.refuseDeletes = w.refuseDeletes! - 1
      throw new Error('store lock not got in time')
    }
    if (e.ifVersion !== undefined && e.ifVersion !== version(e.key)) return { value: { isDeleted: false, version: version(e.key) } }
    delete w.store[e.key]
    wrote(e.key)
    return { value: e.ifVersion === undefined ? undefined : { isDeleted: true, version: 0 } }
  })
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  on('session.cwd', () => ({ value: w.cwd }))
  on('session.surfaces', () => {
    if (w.failsRead === true) w.breaks = { ...w.breaks, 'session.id': 1 }
    return { value: w.surfaces }
  })
  // off Windows C:/repo is a relative path, so the host puts the plugin's folder before it: that part goes
  const slashed = (p: string) => p.split(String.fromCharCode(92)).join('/').replace(/^\/.*\/(?=[A-Za-z]:\/)/, '')
  on('fs.exists', (_: unknown, e: { path: string }) => ({ value: w.taskDirs !== undefined ? w.taskDirs.includes(slashed(e.path)) : slashed(e.path).endsWith('/.task') }))
  const sum = (text: string) => [...text].reduce((n, c) => n + (c.codePointAt(0) ?? 0), 0)
  const base = (p: string) => p.split(/[\\/]/).pop() ?? ''
  const inTask = (p: string) => /[\\/]\.task[\\/][^\\/]+$/.test(p)
  // undefined = not one of the other folders, null = no such file there
  const other = (p: string): string | null | undefined => (w.others !== undefined && inTask(p) && !slashed(p).startsWith('C:/repo/.task/') ? (w.others[slashed(p)] ?? null) : undefined)
  on('fs.list', () => (w.lists = (w.lists ?? 0) + 1, {
    value: w.files
      ? Object.entries(w.files).map(([name, text]) => ({ name, kind: 'file', size: 100, mtimeMs: sum(text), isLink: false }))
      : [{ name: w.fileName, kind: 'file', size: 100, mtimeMs: sum(w.file), isLink: false }],
  }))
  // undefined = no .git path, or a world that does not say
  const gitAt = (path: string): string | number | null | undefined => {
    let p = slashed(path)
    for (let q = ''; q !== p; ) [q, p] = [p, p.replace(/[^/]+\/\.\.\//, '')]
    if (w.git === undefined || !/\/\.git(\/|$)|^\/\//.test(p)) return undefined
    ;(w.gitAsked ??= []).push(p)
    return w.git[p] ?? null
  }
  on('fs.read', (_: unknown, e: { path: string }) => {
    const git = gitAt(e.path)
    if (typeof git === 'string') return { value: git }
    if (git !== undefined) throw new Error('ENOENT')
    if (e.path.endsWith('.jsonl')) {
      ;(w.reads ??= []).push(slashed(e.path))
      if (w.transcript === undefined) throw new Error('ENOENT')
      return { value: w.transcript }
    }
    const far = other(e.path)
    if (far !== undefined) {
      if (far === null) throw new Error('ENOENT')
      return { value: far }
    }
    if (!w.files) return { value: w.file }
    const text = w.files[base(e.path)]
    if (text === undefined) throw new Error('ENOENT')
    return { value: text }
  })
  on('fs.stat', (_: unknown, e: { path: string }) => {
    const isLink = w.links?.test(e.path) === true
    const git = gitAt(e.path)
    if (git === null) throw new Error('ENOENT')
    if (git !== undefined) return { value: { kind: typeof git === 'number' && /\/\.git$/.test(slashed(e.path)) ? 'dir' : 'file', size: typeof git === 'string' ? git.length : 1, mtimeMs: typeof git === 'number' ? git : 1, isLink } }
    const far = other(e.path)
    if (far === null) throw new Error('ENOENT')
    if (far !== undefined) return { value: { kind: 'file', size: far.length, mtimeMs: sum(far), isLink } }
    if (inTask(e.path)) {
      if (w.filesIn !== undefined && slashed(e.path).replace(/\/[^/]+$/, '') !== w.filesIn) throw new Error('ENOENT')
      const text = w.files ? w.files[base(e.path)] : base(e.path) === w.fileName ? w.file : undefined
      if (text === undefined) throw new Error('ENOENT')
      return { value: { kind: 'file', size: w.size ?? 100, mtimeMs: sum(text), isLink } }
    }
    return { value: { kind: 'file', size: 1, mtimeMs: w.headAt, isLink } }
  })
  on('fs.write', (_: unknown, e: { path: string; text: string }) => {
    w.writes.push(base(e.path))
    if (other(e.path) !== undefined) {
      w.others![slashed(e.path)] = e.text
      return { value: undefined }
    }
    if (w.files) w.files[base(e.path)] = e.text
    else w.file = e.text
    return { value: undefined }
  })
  on('classic.UserPromptSubmit', () => ({}))
  on('classic.Stop', () => {
    w.beneath = w.opened.length
    return {}
  })
  on('classic.MessageDisplay', () => {
    if (w.displayFails === true) throw new Error('beneath failed')
    return {}
  })
  on('classic.SessionStart', () => ({}))
  on('classic.PostCompact', () => ({}))
  on('prompt.compose', () => ({ sections: [{ id: 'engine', text: 'x', scope: 'session' }] }))
  on('clock.every', (_: unknown, e: { ms: number }) => (e.ms === 30_000 ? new Promise(res => (w.everys ??= []).push({ fire: () => res({ value: undefined }) })) : { value: undefined }))
  // a one-shot timer fires only when the test says so
  on('clock.after', (_: unknown, e: { ms: number }) => new Promise(res => (w.afters ??= []).push({ ms: e.ms, at: w.now + e.ms, fire: () => res({ value: undefined }) })))
  on('tool.call', (_: unknown, e: any) => (w.tool ? w.tool(e) : { result: {} }))
  on('process.run', (_: unknown, e: { argv: readonly string[]; init?: { stdin?: string; cwd?: string; env?: Record<string, string>; timeoutMs?: number } }) => {
    if (/board[.]mjs$/.test(e.argv[1] ?? '')) {
      ;(w.wakes ??= []).push([...e.argv])
      return { value: { exitCode: w.fails === undefined ? 0 : 1, stdout: '', stderr: w.fails ?? '', isStdoutTruncated: false, isStderrTruncated: false } }
    }
    const ranIn = slashed(e.init?.cwd ?? w.cwd)
    // a pathspec list sees only its own entries; '.' or none sees them all
    if (e.argv[0] === 'git') {
      const done = (exitCode: number, stdout: string) => ({ value: { exitCode, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } })
      if (w.repo !== undefined && ranIn !== w.repo && !ranIn.startsWith(`${w.repo}/`)) return done(128, '')
      if (e.argv[1] === 'rev-parse') return done(0, `${w.repo ?? 'C:/repo'}${nl}`)
      if (w.gitFails === true) return done(128, '')
      if (w.gitCut !== undefined) return { value: { exitCode: 0, stdout: w.dirty.slice(0, w.gitCut), stderr: '', isStdoutTruncated: true, isStderrTruncated: false } }
      const dash = e.argv.indexOf('--')
      const spec = dash === -1 ? ['.'] : e.argv.slice(dash + 1).filter(x => !x.startsWith(':(exclude)'))
      const seen = (line: string) => spec.some(s => s === '.' || s.replace(/^:\([a-z,]+\)/, '').endsWith(line.slice(3)))
      const stdout = w.dirty.split(/[\0\n]/).filter(l => l.length > 3 && seen(l)).join(e.argv.includes('-z') ? '\0' : '\n')
      return { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    }
    if (e.argv[0] === 'powershell' && /SoundPlayer|beep/.test(e.argv[4] ?? '')) {
      ;(w.sounds ??= []).push(`${e.argv[4]} ${e.init?.env?.TASKPASS_WAV ?? ''}`)
      return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    }
    if (w.procs !== undefined && (e.argv[0] === 'ps' || (e.argv[0] === 'powershell' && (e.argv[4] ?? '').includes("'listed'")))) {
      w.lists = (w.lists ?? 0) + 1
      const two = (n: number) => String(n).padStart(2, '0')
      const etime = (t: number) => {
        const s = Math.floor((w.now - t) / 1_000)
        return s >= 86_400 ? `${Math.floor(s / 86_400)}-${two(Math.floor(s / 3_600) % 24)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : s >= 3_600 ? `${two(Math.floor(s / 3_600))}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${two(Math.floor(s / 60))}:${two(s % 60)}`
      }
      // 8 = a program from long before; the parent of what a command left, 999, is gone
      const rows = [`8 1 ${w.now - 86_400_000}`, ...w.procs.map((t, i) => `${100 + i} ${w.theirs?.includes(t) ? 8 : 999} ${t}`)]
      const stdout = e.argv[0] === 'ps' ? [...w.procs, w.now].map(etime).join(nl) : [...rows, 'listed'].join(String.fromCharCode(13, 10))
      return { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    }
    if (e.argv[0] === 'powershell' && (e.argv[4] ?? '').includes("'looked'")) {
      w.looked = (w.looked ?? 0) + 1
      w.lookMs = e.init?.timeoutMs
      const c = w.cpu
      const stdout = typeof c === 'string' ? c : c === undefined ? '' : [`cpu ${w.now} ${c.cores}`, ...c.procs.map(p => `p ${p.join(' ')}`), ...c.chats.map(x => `c ${x.join(' ')}`), 'looked'].join(String.fromCharCode(13, 10))
      return { value: { exitCode: c === undefined ? 1 : 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    }
    if (e.argv[0] === 'powershell') return { value: { exitCode: w.windowId === '' ? 1 : 0, stdout: w.windowId + String.fromCharCode(13, 10) + (w.live ?? '') + String.fromCharCode(13, 10), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    if (e.argv[1]?.endsWith('/scripts/top-code.mjs')) {
      ;(w.codesOf ??= []).push(slashed(e.argv[3] ?? ''))
      if (w.codes === 'throws') throw new Error('timed out')
      const said = Object.values(w.files ?? { [w.fileName]: w.file }).map(saidCode).filter(c => c !== undefined && SANE_CODE.test(c))
      return { value: { stderr: '', isStdoutTruncated: false, isStderrTruncated: false, ...(w.codes ?? { exitCode: 0, stdout: `${JSON.stringify([...new Set(said)])}${nl}` }) } }
    }
    if (e.argv[1]?.endsWith('/scripts/top-number.mjs')) {
      if (w.tops === 'throws') throw new Error('timed out')
      const repo = w.common ?? 'C:/repo/.git'
      const names = [...Object.keys(w.files ?? { [w.fileName]: '' }), ...(w.farPlans ?? [])]
      const tops = topNumbers(names, projectLetter(repo) ?? '')
      const twin = e.argv[4] === '--name' ? planTwin(names, e.argv[5] ?? '') : null
      return { value: { stderr: '', isStdoutTruncated: false, isStderrTruncated: false, ...(w.tops ?? { exitCode: 0, stdout: `${JSON.stringify({ repo, tops, twin, main: mainThere(names, projectLetter(repo) ?? '') })}${nl}` }) } }
    }
    if (e.argv[1]?.endsWith('/scripts/blocked-by.mjs')) {
      w.blockersAsked = (w.blockersAsked ?? 0) + 1
      if (w.blockers === 'throws') throw new Error('timed out')
      const left = e.argv.slice(4).flatMap(id => {
        const them = Object.entries(w.files ?? {}).filter(([name, text]) => (nameId(name) ?? planLinks(text).id) === id).map(([name, text]) => readSteps(name, text))
        return them.length === 0 ? [`${id} (not found)`] : them.every(s => s !== null && s.open === 0 && s.done > 0) ? [] : [id]
      })
      return { value: { stderr: '', isStdoutTruncated: false, isStderrTruncated: false, ...(w.blockers ?? { exitCode: 0, stdout: `${JSON.stringify(left)}${nl}` }) } }
    }
    ;(w.runs ??= []).push([...e.argv])
    ;(w.runCwds ??= []).push(ranIn)
    w.opened.push(e.argv[e.argv.length - 1] as string)
    w.argv = e.argv
    w.stdin = e.init?.stdin
    if (w.fails !== undefined) return { value: { exitCode: 1, stdout: '', stderr: w.fails, isStdoutTruncated: false, isStderrTruncated: false } }
    return { value: { exitCode: w.openFails ? 1 : 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('prompt.read', () => ({ value: { text: w.box, cursor: 0 } }))
  on('prompt.fill', (_: unknown, e: { text: string }) => {
    w.fills.push(e.text)
    return { isFilled: true }
  })
  on('prompt.submit', (_: unknown, e: { text: string; asUser?: boolean; origin?: { asUser?: boolean } }) => {
    breaks('prompt.submit')
    w.submitted.push(e.text)
    ;(w.asUser ??= []).push(e.asUser === true || e.origin?.asUser === true)
    return { text: e.text }
  })
  on('command.run', (_: unknown, e: { command: string; args: string }) => {
    if (w.refuseGoal) throw new Error('unknown command')
    w.goals.push(`${e.command}: ${e.args}`)
    return { text: 'Goal set' }
  })
  on('ui.toast', (_: unknown, e: { text: string }) => {
    w.toasts.push(e.text)
    return { value: undefined }
  })
  on('turn.start', (_: unknown, e: { turnId: string }) => ({ turnId: e.turnId }))
  on('turn.complete', (_: unknown, e: { answer: string }) => ({ text: e.answer }))
}

export const autoWorld = () => {
  const w = world({ msg: 60_000, headAt: BLOCK_AT, now: BLOCK_AT + 20 * 60_000 })
  w.store[PROJECT] = { at: 1, mode: 'over', threshold: 50_000, renew: 'clear' }
  w.store[AUTO] = { on: true, max: 5, day: '', used: 0, lastAt: 0 }
  return w
}

// an answer as Claude ends it when the run may go on: Auto acts on nothing else
export const goOn = <T,>(text: T): T => (typeof text === 'string' && !/Auto: (?:go|wait) -->\s*$/.test(text) ? (`${text}\n<!-- Auto: go -->` as T) : text)
export const turn = { answer: goOn('ok'), durationMs: 1, isAborted: false, turnId: 't', reason: 'answer' } as const
// a renewal carries the last answer word for word, with or without a handoff line
export const LAST_SEED = "The previous chat's last answer, word for word:"
export const OK = (seed: string) => [seed, LAST_SEED, 'ok'].join(nl)
export const start = ($: any, w: World) => $.session.start({ cwd: w.cwd, surface: 'vscode', isInteractive: true })
export const mount = ($: any, surface: string) =>
  $.ui.mount({ plugin: 'taskpass', surface, component: 'AbovePrompt', props: { hasSurvey: false, isWorking: false, maxRows: 10 } } as any)
export const settle = () => new Promise(r => setTimeout(r, 0))
export const older = ['# a', '- [ ] a-open', '', block('ls', '-')].join(nl)
export const newer = ['# b', '- [x] b-done', '- [ ] b-open', '', '## HANDOFF 2026-10-30T11:00Z · y', 'Where: b', 'Next: ls', 'Pitfall: -', 'Open question: -', ''].join(nl)

// a bond made in C:/repo: its plan's folder and the chat's own, fixed at the bind
export const bondOf = (file: string) => ({ file, at: NOW, dir: 'C:/repo/.task', home: 'C:/repo' })

export const prompt = ($: any, text: string, title?: string) =>
  $.classic.UserPromptSubmit({ hook_event_name: 'UserPromptSubmit', prompt: text, session_id: 's', transcript_path: 't', cwd: 'C:/repo', ...(title !== undefined ? { session_title: title } : {}) })
export const NAMED = 'continue from .task/w.md'
export const COUNT = 'chatCount:c:/repo/.task#w.md'
export const FIRST = codeAt(1)!

export const stop = ($: any, last: string, tasks?: unknown[]) =>
  $.classic.Stop({ hook_event_name: 'Stop', stop_hook_active: false, session_id: 's', transcript_path: 't', cwd: 'C:/repo', last_assistant_message: goOn(last), ...(tasks !== undefined ? { background_tasks: tasks } : {}) })
export const notify = ($: any, id: string) => $.prompt.submit({ text: `<task-notification>${nl}<task-id>${id}</task-id>${nl}<status>completed</status>${nl}</task-notification>`, origin: { kind: 'task-notification' } })

export const ASK = (q: string) => ['Finding here.', '', `Question: I recommend: ${q} — do you approve?`].join(nl)

const HOME_TRANSCRIPT = 'C:/Users/a/.claude/projects/p/s.jsonl'
export const LINE = '<!-- handoff .task/w.md Where: a  b Next: c, first ls Pitfall: - Open question: - -->'
export const stopWith = ($: any, last: string, transcript = HOME_TRANSCRIPT) =>
  $.classic.Stop({ hook_event_name: 'Stop', stop_hook_active: false, session_id: 's', transcript_path: transcript, cwd: 'C:/repo', last_assistant_message: goOn(last) })
export const shown = ($: any, delta: string) =>
  $.classic.MessageDisplay({ hook_event_name: 'MessageDisplay', session_id: 's', transcript_path: 't', cwd: 'C:/repo', turn_id: 't', message_id: 'm', index: 0, final: true, delta })

// a touched list that went full keeps its cause
export const lastLog = (w: World) => (w.store['autoLog:s1'] as { hold?: string; why?: object }[]).at(-1)

// the plan a chat writes binds it, and an unbound chat past the threshold gets a file from its turn-end line
export const write = ($: any, file_path: string, more: object = {}) => $.tool.call({ tool: 'Write', file_path, content: 'x', ...more } as any)
export const bond = (w: World) => (w.store['bond:s1'] as { file: string } | undefined)?.file ?? null

// the runner: under the threshold, Auto on a bound plan file, taskpass sends the next open step
export const RUN = 'run:c:/repo/.task#w.md'
export const PLAN = ['# w', '', '- [x] 1. a', '- [ ] 2. b', '  wrapped', '- [ ] 3. c', ''].join(nl)
export const runWorld = (over: Partial<World> = {}) => world({ msg: 40_000, file: PLAN, ...over })
export const sent = (w: World) => w.submitted.filter(t => t.startsWith('continue from'))
export const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10)

// route B, the stop and the Auto hover row
export const clears = (w: World) => w.goals.filter(g => g.startsWith('clear')).length
export const drain = async () => {
  for (let i = 0; i < 30; i++) await settle()
}
export const planWorld = (over: Partial<World> = {}) => {
  const w = autoWorld()
  w.file = [block('x', '-'), PLAN].join(nl)
  return Object.assign(w, over)
}
export const SEED = 'continue from .task/w.md: 2. b wrapped'
export const cleared = async ($: any, w: World) => {
  w.session = 's2'
  w.startedAt = w.now + 1_000
  await $.classic.SessionStart({ source: 'clear', session_id: w.session, cwd: 'C:/repo' } as any)
  await drain()
}
export const press = async ($: any, key: string, isWorking = false) => {
  const band = await $.ui.mount({ plugin: 'taskpass', surface: 'vscode', component: 'AbovePrompt', props: { hasSurvey: false, isWorking, maxRows: 10 } } as any)
  await band.press({ key } as any)
  await drain()
  await band.unmount()
}
export const hasButton = async ($: any, key: string, surface = 'vscode') => {
  const band = await mount($, surface)
  const found = await band.find({ type: 'Button', key } as any)
  await band.unmount()
  return found !== undefined
}

// the hover row of the Auto button
export const autoHint = async ($: any) => {
  const band = await mount($, 'vscode')
  const text = JSON.stringify(await band.find({ type: 'Box', key: 'hint-oto' } as any))
  await band.unmount()
  return text
}

// the record of each Auto decision past the threshold, in the chat that made it
export const logOf = (w: World, sid = 's1') => ((w.store[`autoLog:${sid}`] ?? []) as { route: string; hold?: string; error?: string }[]).map(e => [e.route, e.hold ?? e.error ?? '-'])

// the answer went through handoff-write and ended on "saved:" and its ➡️ line with no handoff line: a later press of Auto
// stands for that answer's turn end
export const SAVED = ['X-S40 fixed.', '', 'saved: .task/w.md', '', '➡️ Next: X-S41 red test — grep -n "queryStore"'].join(nl)

// the answer predates the store copy and a reload dropped the atom: the chat's own transcript still holds it
export const jl = (...xs: unknown[]) => xs.map(x => JSON.stringify(x)).join(nl) + nl
export const aSaid = (id: string, ...content: unknown[]) => ({ type: 'assistant', message: { id, model: 'm', content } })
export const T42 = jl(
  { type: 'user', message: { content: 'continue from .task/w.md: X-S40' } },
  aSaid('a', { type: 'text', text: 'working' }, { type: 'tool_use', id: 't', name: 'Bash', input: {} }),
  { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't', content: 'ok' }] } },
  aSaid('b', { type: 'thinking', thinking: 'x' }),
  aSaid('b', { type: 'text', text: SAVED }),
  { type: 'system', subtype: 'stop_hook_summary' },
  { type: 'last-prompt', lastPrompt: 'x' },
)

// the title is written where the chat binds, over an automatic title, never over a person's
export const unbound = (over: Partial<World> = {}) => {
  const w = world({ files: { 'w.md': block('a', '-'), 'plan.md': '# plan' }, ...over })
  delete w.store['bond:s1']
  return w
}
export const renames = (w: World) => w.goals.filter(g => g.startsWith('rename: '))

// the focus line on a person's prompt; a line to another file leaves the bond
export const plan = (step: string) => ['# w', '', `Code: ${codeAt(1)}`, '', '## Steps', '', '- [x] 1. done', `- [ ] 2. ${step}`, '- [ ] 3. later', ''].join(nl)
export const typedPrompt = async ($: any, text: string, kind = 'composer', title?: string) => {
  await $.prompt.submit({ text, origin: { kind } } as any)
  return prompt($, text, title)
}

// mode and threshold belong to one chat; Off says nothing in that chat
export const CHAT = (sid: string) => `chatSettings:${sid}`
export const label = async ($: any, key: string) => {
  const band = await mount($, 'vscode')
  const text = (await band.find({ type: 'Button', key } as any))?.text
  await band.unmount()
  return text
}

// the Next of this answer's own handoff line for the bound file goes before the first open box
export const said = (file: string, next: string, open = '-') =>
  `done${nl}<!-- handoff .task/${file} Where: run 1 done Next: ${next} Pitfall: - Open question: ${open} -->`

// I1 one driver chat per plan file, I2 model text alone never binds or saves into an existing file, I3 a conflict holds and
// says why, I4 a lease token that only grows, checked at each act. The test host runs one engine process, so a second chat is a
// second session id in it (as a /clear is). Lease: lease:<folder>#<file> = { session, token, at }, idle TTL 30 min.
export const LEASE = 'lease:c:/repo#w.md'
export const asChat = (w: World, session: string, startedAt: number) => {
  w.session = session
  w.startedAt = startedAt
}
export const lineFor = (file: string) => `Done.${nl}<!-- handoff .task/${file} Where: a Next: b Pitfall: - Open question: - -->${nl}`
// the writer the plugin ships, by an absolute path with no ~ and no backslash; the test's own $ has no plugin.root to compare with
export const WRITER = /^(?:[A-Za-z]:)?\/[^~\\]*\/plugins\/plugin\/scripts\/handoff-write\.mjs$/
export const saves = (w: World) => (w.runs ?? []).filter(a => /handoff-write\.mjs$/.test(a[1] ?? ''))
export const STEP = 'continue from .task/w.md: 2. b wrapped'
// a turn that did work: the plan changed, so taskpass's no-progress hold does not hide what Auto would do
export const work = (w: World) => {
  w.file = `${w.file}note${nl}`
}

// the session's current folder follows the chat's own cd; the project does not
export const TAB = { mode: 'over', threshold: 150_000, renew: 'tab', at: 1 }
export const NEW_TAB = 'vscode://anthropic.claude-code/open?windowId=4'
export const bash = ($: any, command: string) => $.tool.call({ tool: 'Bash', command } as any)
