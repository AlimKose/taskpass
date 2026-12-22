// What runs in this chat: tool calls, background tasks, and commands that leave a process behind.
import { atom, read, update } from 'claude-code'
import type { Atom } from 'claude-code'

import type { Busy, Reading, Running } from '../types'
import { LIVE_AGENT } from './place.ts'
import { oneLine } from './text.ts'

const running: Atom<Running[]> = atom({ plugin: 'taskpass', key: 'running' } as const, [])
const ticked: Atom<number> = atom({ plugin: 'taskpass', key: 'ticked' } as const, 0)
// session crons the last Stop listed (/loop, ScheduleWakeup): a /clear would drop them, so such a chat is never cleared
const crons: Atom<number> = atom({ plugin: 'taskpass', key: 'crons' } as const, 0)
// a command that leaves a process with no task behind it: that chat is never cleared. Tested on shellLevel(command) only, so an
// & in a quoted string, a here-document body, a $(...) or backtick body or a comment is data, not a job. bash(1) "Lists": a
// command ended by a lone & runs in the background; && and the redirections >& &> <& |& are not that. "Here Documents": the
// body up to the delimiter line is input.
const DETACHED = /\b(?:nohup|setsid|disown|start-process)\b/i
// what decides whether an & job outlives its command: the operators, a bare wait, the end of a compound (piped on, it ran in a
// subshell of its own), and a word that can end the shell before the wait. wait and exit count only where a command starts:
// after && or || a wait may not run. A wait with operands (a pid, -n) is not taken for a join
const JOB = new RegExp(
  [
    /&&|\|\|?|[();\n]/,
    /(?<![&<>|])&(?![&>])/,
    /\bwait\b(?<=(?:^|[;\n(]|(?<!&)&|\s\{)\s*wait)(?=[ \t\r]*(?:$|[;\n)]|&&|\|\|))/,
    /\b(?:done|fi|esac)\b|(?<=\s)\}/,
    /\b(?:exit|exec|return)\b(?<=(?:^|[;&|\n({]|\b(?:then|do|else))\s*\w+)/,
    /\bset[ \t]+-[a-z]*e/,
  ]
    .map(r => r.source)
    .join('|'),
  'g',
)
// {0..MAX_SHELL_CHARS} characters are scanned, a longer command is cut there: taskpass only asks clear or tab, never runs it
const MAX_SHELL_CHARS = 200_000
// the command as bash parses its words, with every part that is data blanked to one space; linear, one pass
export function shellLevel(command: string): string {
  const s = command.slice(0, MAX_SHELL_CHARS)
  const n = s.length
  let out = ''
  let i = 0
  // here-documents opened on the current line, read once that line ends: [delimiter, strip leading tabs]
  const docs: [string, boolean][] = []
  // the end of a quoted span starting at j (the quote itself), or n if it never closes
  const quoted = (j: number): number => {
    const q = s[j]
    let k = j + 1
    while (k < n && s[k] !== q) k += q !== "'" && s[k] === '\\' ? 2 : 1
    return Math.min(k + 1, n)
  }
  // the end of a $( ... ) whose ( is at j, quotes inside skipped, nested parentheses counted
  const sub = (j: number): number => {
    let depth = 1
    let k = j + 1
    while (k < n) {
      const c = s[k]
      if (c === '\\') k += 2
      else if (c === "'" || c === '"' || c === '`') k = quoted(k)
      else {
        if (c === '(') depth++
        else if (c === ')' && --depth === 0) return k + 1
        k++
      }
    }
    return n
  }
  while (i < n) {
    const c = s[i]
    if (c === '\\') {
      out += ' '
      i += 2
    } else if (c === "'" || c === '"' || c === '`') {
      out += ' '
      i = quoted(i)
    } else if (c === '$' && s[i + 1] === '(') {
      out += ' '
      i = sub(i + 1)
    } else if (c === '#' && (i === 0 || /[\s;&|()]/.test(s[i - 1] ?? ''))) {
      while (i < n && s[i] !== '\n') i++
    } else if (c === '<' && s[i + 1] === '<' && s[i + 2] !== '<') {
      // <<word or <<-word; the word may be quoted, a quoted word only turns expansion off
      let k = i + 2
      const tabs = s[k] === '-'
      if (tabs) k++
      while (k < n && (s[k] === ' ' || s[k] === '\t')) k++
      let word = ''
      while (k < n && !/[\s;&|<>()]/.test(s[k] ?? '')) {
        const ch = s[k] ?? ''
        if (ch === "'" || ch === '"') {
          const e = quoted(k)
          word += s.slice(k + 1, e - 1)
          k = e
        } else {
          word += ch === '\\' ? (s[k + 1] ?? '') : ch
          k += ch === '\\' ? 2 : 1
        }
      }
      if (word !== '') docs.push([word, tabs])
      out += ' '
      i = k
    } else if (c === '\n' && docs.length > 0) {
      // each body runs to its own delimiter line, the next body starts after it
      out += '\n'
      i++
      for (const [word, tabs] of docs.splice(0)) {
        while (i < n) {
          const e = s.indexOf('\n', i)
          const end = e === -1 ? n : e
          const line = s.slice(i, end).replace(/\r$/, '')
          i = e === -1 ? n : e + 1
          if ((tabs ? line.replace(/^\t+/, '') : line) === word) break
        }
      }
    } else {
      out += c
      i++
    }
  }
  return out
}
// true when the command leaves a process behind. bash(1) and POSIX "wait": with no operands it returns once every child of that
// shell has ended, so "( a ) & ( b ) & wait" leaves nothing. Each ( ) is a shell of its own: a wait joins only its own shell's jobs
export function detaches(command: string): boolean {
  const s = shellLevel(command)
  if (DETACHED.test(s)) return true
  // one entry per open subshell: does it have a job no wait has joined yet
  const jobs = [false]
  let compound = false
  // under set -e a failed command ends the shell before its wait
  let errexit = false
  for (const [t] of s.matchAll(JOB)) {
    const last = jobs.length - 1
    if (t === 'done' || t === 'fi' || t === 'esac' || t === '}') compound = true
    else if (t === '|') {
      if (compound && jobs[last]) return true
    } else {
      compound = false
      if (t === '(') jobs.push(false)
      else if (t === '&') jobs[last] = true
      else if (t === 'wait') jobs[last] = jobs[last] === true && errexit
      else if (t.startsWith('set')) errexit = true
      else if (t === '&&' || t === '||' || t === ';' || t === '\n') continue
      else if (jobs[last]) return true
      else if (t === ')' && last > 0) jobs.pop()
    }
  }
  return jobs.includes(true)
}
// the tools that run long; a Read or an Edit would only flicker in the list
const RUN_TOOLS = new Set(['Agent', 'Bash', 'Monitor', 'PowerShell', 'Workflow'])
// rows at once {1..20}, a label {1..80} characters: both only ever draw in the pane
export const MAX_RUNNING = 20
// a task the engine listed at a turn's end; an entry that cannot be read is still a task that runs
export function taskRow(t: any, i: number, now: number): Running {
  const id = typeof t?.id === 'string' && t.id !== '' && t.id.length <= 200 ? (t.id as string) : `task-${i}`
  const kind = oneLine(t?.type) || 'task'
  return { id, kind, label: oneLine(t?.description) || oneLine(t?.command) || kind, startedAt: now, background: true }
}
// the elapsed times move every 5 s, only while something runs: 12 state writes a minute at most, none on an idle chat
const TICK_MS = 5_000
// measured, claude -p: <task-notification><task-id>b7p8p6vof</task-id>...
export const NOTE_ID = /<task-id>([^<\s]{1,100})<\/task-id>/

// the id a call left running in the background: a shell's, a monitor's or a workflow's task, an async agent's own
function backgroundId(result: any): string | null {
  const id = result?.backgroundTaskId ?? result?.taskId ?? (result?.status === 'async_launched' ? result.agentId : undefined)
  return typeof id === 'string' && id !== '' ? id : null
}

// a hot reload cancels the timer with the old module and starts this over: the next row restarts it
let stopTick: (() => void) | null = null
export async function setRunning($: any, fn: (rows: Running[]) => Running[]): Promise<void> {
  await update($, running, rows => fn(rows).slice(-MAX_RUNNING))
  const now: number = await $.clock.now()
  await update($, ticked, () => now)
  const live = (await read($, running)).length > 0
  if (live && stopTick === null) {
    const timer = $.clock.every(TICK_MS, () => void $.clock.now().then((at: number) => update($, ticked, () => at)).catch(() => {}))
    stopTick = () => timer.cancel()
  } else if (!live && stopTick !== null) {
    stopTick()
    stopTick = null
  }
}

// idle = no subagent and no running call, foreground or background, of this chat
export async function idle($: any, r: Reading): Promise<boolean> {
  return r.agents === 0 && (await read($, running)).length === 0
}
export const wholeIn = (v: unknown, min: number, max: number): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= max
// what a 'running' hold saw, so a subagent that stays `waiting` after its last answer is measured, not guessed. agents =
// running, pending or waiting ones, waiting = the waiting among them, calls = this chat's own running calls
const MAX_BUSY = 10_000
export const saneBusy = (v: any): Busy | null =>
  v !== null && typeof v === 'object' && [v.agents, v.waiting, v.calls].every(n => wholeIn(n, 0, MAX_BUSY)) ? { agents: v.agents, waiting: v.waiting, calls: v.calls } : null
export async function busyNow($: any): Promise<Busy> {
  const live: { status: string }[] = (await $.agent.list().catch(() => [])).filter((a: { status: string }) => LIVE_AGENT.has(a.status))
  const cap = (n: number) => Math.min(n, MAX_BUSY)
  return { agents: cap(live.length), waiting: cap(live.filter(a => a.status === 'waiting').length), calls: cap((await read($, running)).length) }
}

// a broken list never stops a tool: every write here is caught
export async function trackRun($: any, e: any, next: (e: any) => Promise<any>): Promise<any> {
  if (e.agentId !== undefined || !RUN_TOOLS.has(e.tool)) return next(e)
  const startedAt: number = await $.clock.now().catch(() => 0)
  const id: string = e.tool_use_id ?? `${e.tool}-${startedAt}`
  const row: Running = { id, kind: e.tool, label: oneLine(e.description) || oneLine(e.command) || oneLine(e.name) || e.tool, startedAt, background: false }
  await setRunning($, rows => [...rows, row]).catch(() => {})
  let task: string | null = null
  try {
    const ran: any = await next(e)
    task = backgroundId(ran?.result)
    return ran
  } finally {
    const bg = task
    await setRunning($, rows => (bg !== null ? rows.map(x => (x.id === id ? { ...x, id: bg, background: true } : x)) : rows.filter(x => x.id !== id))).catch(() => {})
  }
}
