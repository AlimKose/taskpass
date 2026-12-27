// What runs in this chat: tool calls, background tasks, and commands that leave a process behind.
import { atom, read, update } from 'claude-code'
import type { Atom } from 'claude-code'

import type { Busy, Reading, Running } from '../types'
import { LIVE_AGENT, showAgents } from './place.ts'
import { oneLine } from './text.ts'

const running: Atom<Running[]> = atom({ plugin: 'taskpass', key: 'running' } as const, [])
const ticked: Atom<number> = atom({ plugin: 'taskpass', key: 'ticked' } as const, 0)
// session crons the last Stop listed (/loop, ScheduleWakeup): a /clear would drop them, so such a chat is never cleared
const crons: Atom<number> = atom({ plugin: 'taskpass', key: 'crons' } as const, 0)
// a command that leaves a process with no task behind it: that chat is never cleared. Tested on shellLevel(command) only, so an
// & in a quoted string, a here-document body, a $(...) or backtick body or a comment is data, not a job. bash(1) "Lists": a
// command ended by a lone & runs in the background; && and the redirections >& &> <& |& are not that. "Here Documents": the
// body up to the delimiter line is input.
const DETACHED = /\b(?:setsid|disown|start-process)\b/i
// nohup(1) only ignores SIGHUP, the shell waits for it as for any command: it leaves something behind with a lone & beside it, or
// with the script of a shell, whose text is not read here (on 2026-12-25 one with neither held a terminal chat)
const NOHUP = /\bnohup\b/i
const NOHUP_JOB = /(?<![&<>|])&(?![&>])|\bnohup\s+(?:\S*\/)?(?:ba|da|z|k)?sh(?:\.exe)?\s+(?:-\w+\s+)*-\w*c\b/i
// what decides whether an & job outlives its command: the operators, a wait, the end of a compound (piped on, it ran in a
// subshell of its own), the start of a loop body, and a word that can end the shell before the wait. wait and exit count only
// where a command starts: after && or || a wait may not run
const JOB = new RegExp(
  [
    /&&|\|\|?|[();\n]/,
    /(?<![&<>|])&(?![&>])/,
    /\bwait\b(?<=(?:^|[;\n(]|(?<!&)&|\s\{)\s*(?:time\s+)?wait)/,
    /\b(?:done|fi|esac)\b|(?<=\s)\}/,
    /\bdo\b(?<=[;\n]\s*do)/,
    /\b(?:exit|exec|return)\b(?<=(?:^|[;&|\n({]|\b(?:then|do|else))\s*\w+)/,
    /\bset[ \t]+-[a-z]*e/,
  ]
    .map(r => r.source)
    .join('|'),
  'g',
)
// after wait: nothing, or pids kept in variables, then only redirections; anything else (-n, %1, a number) is not taken for a join
const WAITED = /((?:[ \t]+\$(?:\w+|\{\w+\}|!))*)(?:[ \t]+\d?>(?:&\d|[ \t]*[^\s;&|()<>]+))*[ \t\r]*(?=$|[;\n)]|&&|\|\|)/y
// "job & name=$!": the pid of the job just started
const NAMED = /\s*(\w+)=\$!(?!\w)/y
// where a word of shell grammar stands, and not an argument: "echo done"
const AT_COMMAND = /(?:^|[;&|\n({}]|\b(?:do|then|else|done|fi|esac))\s*$/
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
      // "$pid" alone in its quotes is the variable: wait "$p" waits for one job, not for all
      const end = quoted(i)
      const name = c === '"' && end - i <= 100 ? /^"(\$(?:\w+|\{\w+\}|!))"$/.exec(s.slice(i, end))?.[1] : undefined
      out += name ?? ' '
      i = end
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
// shell has ended, with a pid once that child has, so "( a ) & ( b ) & wait" and "a & p=$!; wait $p" leave nothing. Each ( ) is a
// shell of its own: a wait joins only its own shell's jobs
type Job = { name: string | null }
type Shell = { jobs: Job[]; latest: Job | null; loops: number[]; risk: boolean; part: boolean }
export function detaches(command: string): boolean {
  const s = shellLevel(command)
  if (DETACHED.test(s) || (NOHUP.test(s) && NOHUP_JOB.test(s))) return true
  // one entry per open subshell: the jobs no wait has joined yet, and where the open loops started among them. risk = a command
  // that can fail ran beside an open job; part = the list being read has such a command, an & at its end sends it all back
  const shell = (): Shell => ({ jobs: [], latest: null, loops: [], risk: false, part: false })
  const shells = [shell()]
  let compound = false
  // under set -e a failed command ends the shell before its wait
  let errexit = false
  let from = 0
  // the token before was the end of a ( ) or of a compound: a command with no word of its own left
  let closed = false
  JOB.lastIndex = 0
  for (let m = JOB.exec(s); m !== null; m = JOB.exec(s)) {
    const t = m[0]
    const me = shells[shells.length - 1]!
    const text = s.slice(from, m.index).trim()
    if (closed || (text !== '' && !/^\w+=\$!$/.test(text))) me.part = true
    from = JOB.lastIndex
    closed = false
    if (t === 'do') {
      me.loops.push(me.jobs.length)
      me.part = true
    } else if (t === 'done' || t === 'fi' || t === 'esac' || t === '}') {
      compound = true
      closed = true
      // the jobs of a loop body share one name: a pid joins only the last
      if (t === 'done' && AT_COMMAND.test(s.slice(Math.max(0, m.index - 20), m.index))) for (const job of me.jobs.slice(me.loops.pop() ?? me.jobs.length)) job.name = null
    } else if (t === '|') {
      if (compound && me.jobs.length > 0) return true
    } else {
      compound = false
      if (t === '(') {
        // what stands before the ( belongs to the list outside
        shells.push(shell())
      } else if (t === '&') {
        NAMED.lastIndex = from
        const name = NAMED.exec(s)
        // a name used again is the new job's
        if (name !== null) for (const job of me.jobs) if (job.name === name[1]) job.name = null
        me.latest = { name: name?.[1] ?? '!' }
        me.jobs.push(me.latest)
        me.part = false
      } else if (t === 'wait') {
        WAITED.lastIndex = from
        const w = WAITED.exec(s)
        if (w === null || (errexit && me.risk)) {
          me.part = true
          continue
        }
        from = JOB.lastIndex = WAITED.lastIndex
        const pids = (w[1] ?? '').match(/\w+|!/g)
        if (pids === null) me.jobs = []
        else {
          const joined = (job: Job) => job.name !== null && (job === me.latest && pids.includes('!') || (job.name !== '!' && pids.includes(job.name)))
          me.jobs = me.jobs.filter(job => !joined(job))
          // it returns that job's own status
          me.part = true
        }
        if (me.jobs.length === 0) me.risk = false
      } else if (t.startsWith('set')) errexit = true
      else if (t === '&&' || t === '||') continue
      else if (t === ';' || t === '\n') {
        if (me.part && me.jobs.length > 0) me.risk = true
        me.part = false
      } else if (me.jobs.length > 0) return true
      else if (t === ')' && shells.length > 1) {
        shells.pop()
        closed = true
      }
    }
  }
  return shells.some(x => x.jobs.length > 0)
}
// PowerShell reads other words: a backtick escapes, & calls, a here-string is @' to '@. Its text with comments and strings blanked
// to a space each, the lines a backtick or a | carries on joined; linear, one pass, cut at the same length
function psLevel(command: string): string {
  const s = command.slice(0, MAX_SHELL_CHARS)
  const n = s.length
  // the index after the next end mark, n when there is none
  const past = (mark: string, from: number): number => {
    const at = s.indexOf(mark, from)
    return at === -1 ? n : at + mark.length
  }
  let out = ''
  let i = 0
  while (i < n) {
    const c = s[i]
    const next = s[i + 1]
    if (c === '`') {
      out += ' '
      i += next === '\r' && s[i + 2] === '\n' ? 3 : 2
    } else if (c === '<' && next === '#') {
      out += ' '
      i = past('#>', i + 2)
    } else if (c === '#' && (i === 0 || /[\s;|(){}&]/.test(s[i - 1] ?? ''))) {
      while (i < n && s[i] !== '\n') i++
    } else if (c === '@' && (next === "'" || next === '"') && /^[ \t\r]*\n/.test(s.slice(i + 2, i + 100))) {
      out += ' '
      i = past(`\n${next}@`, i + 2)
    } else if (c === "'" || c === '"') {
      // a doubled quote ends one string and starts the next: the same text is blanked
      let j = i + 1
      while (j < n && s[j] !== c) j += c === '"' && s[j] === '`' ? 2 : 1
      out += ' '
      i = Math.min(j + 1, n)
    } else if (c === '|') {
      out += c
      i++
      while (i < n && /\s/.test(s[i] ?? '')) i++
    } else {
      out += c
      i++
    }
  }
  return out
}
// measured on Windows PowerShell 5.1: a Start-Process outlives its call; with -Wait or piped to Wait-Process the call ends after it,
// and a Start-Job dies with the call. Its short names count only where a command starts. A wait in a later statement
// ($p.WaitForExit()) is not read, that errs to a new tab
const PS_START = /(?<![\w-])start-process(?![\w-])|(?:^|[|(=&])\s*(?:saps|start)(?![\w-])|\bcmd(?:\.exe)?\s+\/c\s+start(?![\w-])/i
const PS_WAITED = /\s-wait(?![\w:-])|\|\s*wait-process(?![\w-])/i
export function detachesPs(command: string): boolean {
  return psLevel(command).split(/[;\n{}]|&&|\|\|/).some(x => PS_START.test(x) && !PS_WAITED.test(x))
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
const NOTE_ID = /<task-id>([^<\s]{1,100})<\/task-id>/
// the engine's own part of a notification: what a task says itself, in the summary and the event, comes after it
const noteHead = (text: string) => text.split(/<(?:summary|event)>/, 1)[0] ?? ''

// the id a call left running in the background: a shell's, a monitor's or a workflow's task, an async agent's own
export function backgroundId(result: any): string | null {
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

// Agent calls can also appear in the host's subagent list. Count the larger
// agent count once, plus the shell commands, monitors and workflows.
export function runningCount(rows: Running[], agents: number): number {
  const calls = rows.filter(row => /agent/i.test(row.kind)).length
  return rows.length - calls + Math.max(calls, agents)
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

// the subagents at work; null = the list could not be read, which says nothing about them
async function liveAgents($: any): Promise<any[] | null> {
  const all: unknown = await $.agent.list().catch(() => null)
  return Array.isArray(all) ? all.filter(a => LIVE_AGENT.has(a?.status)) : null
}

// A notification takes its task off the list only when the task is over. Measured on 2.1.358: an event of a monitor that goes on has
// no <status>, and a subagent that waits for a command of its own reports `completed` while the engine lists it as `waiting`
export async function noteRun($: any, text: string): Promise<void> {
  const head = noteHead(text)
  const id = NOTE_ID.exec(head)?.[1]
  if (id === undefined || !head.includes('<status>')) return
  const live = await liveAgents($)
  if (live?.some(a => a.id === id)) return
  await setRunning($, rows => rows.filter(x => x.id !== id))
  if (live !== null) await showAgents($, live.length)
}

// a message wakes a subagent that had ended, under its old id and in the background, with no Agent call; one to another chat has no pin
async function trackWoken($: any, result: any): Promise<void> {
  const id: unknown = result?.resumedAgentId ?? result?.pin?.id
  if (typeof id !== 'string') return
  const agent = (await liveAgents($))?.find(a => a.id === id)
  if (agent === undefined) return
  const startedAt: number = await $.clock.now()
  const row: Running = { id, kind: 'Agent', label: oneLine(agent.description) || 'Agent', startedAt, background: true }
  await setRunning($, rows => (rows.some(x => x.id === id) ? rows : [...rows, row]))
}

// a broken list never stops a tool: every write here is caught
export async function trackRun($: any, e: any, next: (e: any) => Promise<any>): Promise<any> {
  if (e.agentId === undefined && e.tool === 'SendMessage') {
    const sent: any = await next(e)
    await trackWoken($, sent?.result).catch(() => {})
    return sent
  }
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
