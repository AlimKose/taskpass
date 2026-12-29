// The CPU of each chat with all it started, in % of the whole machine. One switch and one look for all chats of the machine, never one
// each: a look took 1.5 s of CPU, 0.6 of it the start of PowerShell (measured on 12 cores with 555 processes: 0.4 % of the machine at one
// look each 30 s). While it is off no timer runs and no process starts.
import { atom, read, update } from 'claude-code'
import type { Atom } from 'claude-code'

import type { CpuView } from '../types'
import { notWindows } from './platform.ts'

const cpu: Atom<CpuView | null> = atom({ plugin: 'taskpass', key: 'cpu' } as const, null)

// one record for every chat: on = the switch, at = when a look was last asked for, look = what the last good one gave
const KEY = 'cpu'
const EVERY_MS = 30_000
// under EVERY_MS, so a chat alone looks at each tick. It counts from the asking, so a look that fails is not repeated by the others
const GAP_MS = 25_000
// an older figure, or one over a longer time, is none
const STALE_MS = 90_000
// a look took 5.5 to 9.7 s with the machine at 100 %, 3 s of it the start of PowerShell (2026-12-29). Under EVERY_MS
const TIMEOUT_MS = 20_000
// the share of the machine in % from which a look counts as warm or hot, and how many in a row give the colour
const WARM = 25
const HOT = 50
const ROW_OF = 3
// bounds: processes of a list {1..20,000}, those of chats that are kept {0..2,000}, chats {0..200}, cores {1..1,024}
const MAX_LIST = 20_000
const MAX_KEPT = 2_000
const MAX_CHATS = 200
const MAX_CORES = 1_024
const SID = /^[0-9A-Za-z-]{1,64}$/

type Figure = { pct: number | null; mb: number; n: number; warm: number; hot: number }
// procs = [pid, start, CPU ms] of the processes of chats
type Look = { at: number; procs: [number, number, number][]; chats: Record<string, Figure> }
type Kept = { on: false } | { on: true; at: number; look: Look | null }

const within = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max
const whole = (v: unknown, max: number): v is number => Number.isSafeInteger(v) && within(v, 0, max)
const isFigure = (f: any): f is Figure =>
  f !== null && typeof f === 'object' && (f.pct === null || within(f.pct, 0, 100)) && whole(f.mb, 1e9) && whole(f.n, MAX_KEPT) && whole(f.warm, ROW_OF) && whole(f.hot, ROW_OF)

function saneLook(v: any): Look | null {
  if (v === null || typeof v !== 'object' || !within(v.at, 1, Number.MAX_SAFE_INTEGER) || !Array.isArray(v.procs) || v.procs.length > MAX_KEPT) return null
  if (!v.procs.every((p: unknown) => Array.isArray(p) && p.length === 3 && p.every(n => whole(n, Number.MAX_SAFE_INTEGER)))) return null
  if (v.chats === null || typeof v.chats !== 'object') return null
  const chats = Object.entries(v.chats)
  return chats.length <= MAX_CHATS && chats.every(([sid, f]) => SID.test(sid) && isFigure(f)) ? v : null
}
function saneKept(v: any): Kept {
  if (v === null || typeof v !== 'object' || v.on !== true) return { on: false }
  return { on: true, at: within(v.at, 0, Number.MAX_SAFE_INTEGER) ? v.at : 0, look: saneLook(v.look) }
}

// Constant, no input of any kind reaches it. Which chat a process is comes from sessions/<pid>.json, a file Claude Code does not
// document: procStart there is the start of the process, so a file left behind whose number another process has now is told apart. The key
// files beside them are not opened. One that is just being written is left out
const SCRIPT = `
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
'cpu {0} {1}' -f [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds(), [Environment]::ProcessorCount
Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,CreationDate,KernelModeTime,UserModeTime,WorkingSetSize | ForEach-Object {
  if ($_.CreationDate) { 'p {0} {1} {2} {3} {4}' -f $_.ProcessId, $_.ParentProcessId, ([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds(), [long][Math]::Floor(($_.KernelModeTime + $_.UserModeTime) / 10000), [long][Math]::Floor($_.WorkingSetSize / 1024) }
}
$home_ = if ($env:CLAUDE_CONFIG_DIR) { $env:CLAUDE_CONFIG_DIR } else { Join-Path $env:USERPROFILE '.claude' }
$dir = Join-Path $home_ 'sessions'
if (Test-Path -LiteralPath $dir) {
  Get-ChildItem -LiteralPath $dir -Filter *.json -File | Where-Object { $_.BaseName -match '^[0-9]{1,10}$' -and $_.Length -lt 65536 } | Select-Object -First 200 | ForEach-Object {
    try {
      $j = Get-Content -LiteralPath $_.FullName -Raw -Encoding UTF8 | ConvertFrom-Json
      if ([string]$j.sessionId -match '^[0-9A-Za-z-]{1,64}$' -and [string]$j.procStart -match '^[0-9]{1,18}$') { 'c {0} {1} {2}' -f $_.BaseName, [long][Math]::Floor(([decimal]$j.procStart - 116444736000000000) / 10000), $j.sessionId }
    } catch {}
  }
}
'looked'
`
type Proc = { up: number; start: number; ms: number; kb: number }
type Seen = { at: number; cores: number; procs: Map<number, Proc>; chats: Map<number, string> }

function readSeen(out: string, now: number): Seen | null {
  const lines = out.split(/\r?\n/).map(x => x.trim()).filter(x => x !== '')
  if (lines.pop() !== 'looked' || lines.length > MAX_LIST) return null
  const head = /^cpu (\d{1,16}) (\d{1,4})$/.exec(lines.shift() ?? '')
  const at = Number(head?.[1])
  const cores = Number(head?.[2])
  if (head === null || !within(at, now - STALE_MS, now + STALE_MS) || !within(cores, 1, MAX_CORES)) return null
  const procs = new Map<number, Proc>()
  const chats = new Map<number, string>()
  for (const line of lines) {
    const p = /^p (\d{1,10}) (\d{1,10}) (\d{1,15}) (\d{1,15}) (\d{1,15})$/.exec(line)
    const c = p === null ? /^c (\d{1,10}) (\d{1,15}) ([0-9A-Za-z-]{1,64})$/.exec(line) : null
    if (p !== null) procs.set(Number(p[1]), { up: Number(p[2]), start: Number(p[3]), ms: Number(p[4]), kb: Number(p[5]) })
    else if (c === null) return null
    // both times are cut to the ms, one of them after a division
    else if (Math.abs((procs.get(Number(c[1]))?.start ?? -10) - Number(c[2])) <= 1) chats.set(Number(c[1]), c[3]!)
  }
  return procs.size === 0 || chats.size > MAX_CHATS ? null : { at, cores, procs, chats }
}

// the nearest chat above a process, itself included; {0..100} parents are followed. A "parent" younger than its child has the number of one
// that is gone
function chatOf(seen: Seen, pid: number): string | null {
  let p = seen.procs.get(pid)
  for (let i = 0; i < 100 && p !== undefined; i++) {
    const chat = seen.chats.get(pid)
    if (chat !== undefined) return chat
    const up = seen.procs.get(p.up)
    if (up === undefined || up === p || up.start > p.start) return null
    pid = p.up
    p = up
  }
  return null
}

// A command that starts and ends between two looks is in neither, so it does not count
function lookFrom(seen: Seen, was: Look | null): Look | null {
  const span = was === null ? 0 : seen.at - was.at
  const base = span > 0 && span <= STALE_MS ? was : null
  const before = new Map((base?.procs ?? []).map(([pid, start, ms]) => [pid, { start, ms }]))
  const sums = new Map<string, { ms: number | null; kb: number; n: number }>()
  const procs: Look['procs'] = []
  for (const [pid, p] of seen.procs) {
    const chat = chatOf(seen, pid)
    if (chat === null) continue
    procs.push([pid, p.start, p.ms])
    const old = before.get(pid)
    // one that ran at the look before but was in no chat then: what it took since is not known, so the chat has no figure
    const took = base === null ? null : old?.start === p.start ? p.ms - old.ms : p.start >= base.at ? p.ms : null
    const sum = sums.get(chat) ?? { ms: 0, kb: 0, n: 0 }
    sums.set(chat, { ms: sum.ms === null || took === null || took < 0 ? null : sum.ms + took, kb: sum.kb + p.kb, n: sum.n + 1 })
  }
  if (procs.length > MAX_KEPT) return null
  const chats: Look['chats'] = {}
  for (const [chat, s] of sums) {
    const pct = s.ms === null ? null : Math.min(100, Math.round((10_000 * s.ms) / (span * seen.cores)) / 100)
    const old = base !== null && Object.hasOwn(base.chats, chat) ? base.chats[chat] : undefined
    const run = (from: number, n = 0) => (pct !== null && pct >= from ? Math.min(ROW_OF, n + 1) : 0)
    chats[chat] = { pct, mb: Math.round(s.kb / 1024), n: s.n, warm: run(WARM, old?.warm), hot: run(HOT, old?.hot) }
  }
  return { at: seen.at, procs, chats }
}

async function look($: any, was: Look | null, now: number): Promise<Look | null> {
  const r = await $.process.run(['powershell', '-NoProfile', '-NonInteractive', '-Command', SCRIPT], { timeoutMs: TIMEOUT_MS }).catch(() => null)
  const seen = r === null || r.exitCode !== 0 || r.isStdoutTruncated === true ? null : readSeen(String(r.stdout), now)
  // after a failed look no chat has a figure; the times of the one before still count for the next
  return (seen === null ? null : lookFrom(seen, was)) ?? (was === null ? null : { ...was, chats: {} })
}

const NONE: CpuView = { pct: null, mb: null, n: null, heat: null }
async function show($: any, view: CpuView | null): Promise<void> {
  if (JSON.stringify(await read($, cpu)) !== JSON.stringify(view)) await update($, cpu, () => view)
}
function viewOf(l: Look | null, sid: string, now: number): CpuView {
  const f = l !== null && Math.abs(now - l.at) <= STALE_MS && Object.hasOwn(l.chats, sid) ? l.chats[sid] : undefined
  return f === undefined ? NONE : { pct: f.pct, mb: f.mb, n: f.n, heat: f.hot >= ROW_OF ? 'hot' : f.warm >= ROW_OF ? 'warm' : null }
}

let stop: (() => void) | null = null
let ticking = false
export function stopCpu(): void {
  stop?.()
  stop = null
}
async function tick($: any): Promise<void> {
  if (ticking) return
  ticking = true
  try {
    const held: any = await $.store.get(KEY, { isVersioned: true })
    const kept = saneKept(held?.value)
    if (!kept.on) {
      stopCpu()
      return await show($, null)
    }
    const now: number = await $.clock.now()
    let last = kept.look
    if (now - kept.at >= GAP_MS || kept.at > now) {
      const mine = await $.store.set(KEY, { ...kept, at: now }, { ifVersion: held?.version })
      if (mine?.isSet === true) {
        last = await look($, kept.look, now)
        // refused when the switch was pressed meanwhile: off stays off
        await $.store.set(KEY, { on: true, at: now, look: last }, { ifVersion: mine.version })
      }
    }
    const view = viewOf(last, await $.session.id(), await $.clock.now())
    if (stop !== null) await show($, view)
  } catch {
    // the store or the clock gave nothing: no figure
    if (stop !== null) await show($, NONE).catch(() => {})
  } finally {
    ticking = false
  }
}

// at a chat's start and at its turn ends: another chat may have pressed the switch. The timer runs only while it is on
export async function loadCpu($: any): Promise<void> {
  if (stop !== null || (await notWindows($)) !== null) return
  if (!saneKept(await $.store.get(KEY)).on || stop !== null) return
  const timer = $.clock.every(EVERY_MS, () => void tick($))
  stop = () => timer.cancel()
  await show($, NONE)
  await tick($)
}

// the word of the person; what it answers is the toast
export async function setCpu($: any, on: boolean): Promise<string> {
  const where = await notWindows($)
  if (where !== null) return `the CPU figure works on Windows only, and this is ${where}`
  try {
    if (!on) await $.store.set(KEY, { on: false })
    else if (!saneKept(await $.store.get(KEY)).on) await $.store.set(KEY, { on: true, at: 0, look: null })
  } catch {
    return 'the switch of the CPU figure could not be stored, try again'
  }
  if (on) {
    void loadCpu($).catch(() => {})
    return 'cpu is on for every open chat, the first figure comes in 30 seconds'
  }
  stopCpu()
  await show($, null)
  return 'cpu is off'
}

// a dash where there is no figure; a chat that did next to nothing is not 0 either
export const cpuText = (v: CpuView): string => `cpu ${v.pct === null ? '-' : v.pct < 0.1 ? '<0.1%' : v.pct < 9.95 ? `${v.pct.toFixed(1)}%` : `${Math.round(v.pct)}%`}`
export const cpuColor = (v: CpuView): 'error' | 'warning' | undefined => (v.heat === 'hot' ? 'error' : v.heat === 'warm' ? 'warning' : undefined)
