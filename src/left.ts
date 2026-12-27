// What a command left behind: when each detaching command of this chat ran, and whether a process it started still lives. Only a
// terminal asks: it has no tab to turn to, so a clear waits there. Measured 2026-12-24 over 7 days: of 16 clears held this way 8
// waited for a one-shot server that ends within 3 min.
import { notWindows } from './platform.ts'
import { backgroundId } from './running.ts'
import { atOf, detachedKey } from './store.ts'

// from a command's start on: a mark this old no longer holds a terminal chat
export const DETACHED_MS = 30 * 60_000
// [start, end] of one command in ms; end null = not known: it still runs, went to the background or broke off. It counts as "until now"
type Left = [number, number | null]
// the commands kept for a chat {0..20}; past that the oldest are one entry with no end, so nothing is forgotten
const MAX_LEFT = 20
const time = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0
// null = a mark with no list, as an older version stored it, or a list that cannot be read: nothing is known of what it left
function saneLeft(v: any): Left[] | null {
  if (!Array.isArray(v?.runs) || v.runs.length === 0 || v.runs.length > MAX_LEFT) return null
  return v.runs.every((x: unknown) => Array.isArray(x) && x.length === 2 && time(x[0]) && (x[1] === null || time(x[1]))) ? v.runs : null
}
// calls run side by side and the store has no append: one write at a time
let writing: Promise<unknown> = Promise.resolve()
function edit($: any, key: string, fn: (was: unknown) => unknown): Promise<void> {
  const mine = writing.then(async () => {
    const next = fn(await $.store.get(key))
    if (next !== undefined) await $.store.set(key, next)
  })
  writing = mine.catch(() => {})
  return mine
}
// runs a command that leaves a process behind, with its mark set before it starts: a chat that breaks off in between is marked too
export async function leaving($: any, run: () => Promise<any>): Promise<any> {
  const key = detachedKey(await $.session.id())
  const from: number = await $.clock.now().catch(() => 0)
  await edit($, key, was => {
    const old: Left[] = saneLeft(was) ?? (was === null || was === undefined || was === false ? [] : [[atOf(was) || from, null]])
    const runs: Left[] = [...old.filter(x => from - x[0] < DETACHED_MS), [from, null]]
    const over = runs.length - MAX_LEFT
    return { at: from, runs: over > 0 ? [[runs[0]![0], null], ...runs.slice(over + 1)] : runs }
  }).catch(() => $.store.set(key, { at: from }).catch(() => {}))
  const ran = await run()
  // one that went to the background goes on after its call: its end stays unknown
  if (backgroundId(ran?.result) !== null) return ran
  const to: number = await $.clock.now().catch(() => 0)
  await edit($, key, was => {
    const runs = saneLeft(was)
    const i = runs?.findIndex(x => x[0] === from && x[1] === null) ?? -1
    return runs === null || i === -1 || !time(to) ? undefined : { at: atOf(was), runs: runs.map((x, n) => (n === i ? [from, to] : x)) }
  }).catch(() => {})
  return ran
}

// The start times of the processes a command may have left, of those that run now. What a command left started while it ran, and
// what that starts later has it, alive, above it. On Windows (CIM, 0.5 to 1.1 s with 450 to 490 processes) a process with a line of
// living parents to one older than the command belongs to another program: the shell of an ended command is gone, so what it left
// has no such line. Without that rule the other chats of a busy machine held the clear (4 to 8 processes at a look, 2026-12-24).
// Elsewhere such a process gets a new parent, so there each one counts: ps's POSIX etime, whole seconds. null = no list
const LIST_TIMEOUT_MS = 10_000
// constant, no input of any kind reaches it
const WINDOWS_LIST = `$ErrorActionPreference = 'Stop'; Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,CreationDate | ForEach-Object { if ($_.CreationDate) { '{0} {1} {2}' -f $_.ProcessId, $_.ParentProcessId, ([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds() } }; 'listed'`
type Proc = { parent: string; at: number }
// {0..100} parents are followed; a longer line counts as left behind
function orphan(all: Map<string, Proc>, p: Proc, before: number): boolean {
  for (let i = 0; i < 100; i++) {
    const up = all.get(p.parent)
    // a "parent" younger than its child has the number of one that is gone
    if (up === undefined || up === p || up.at > p.at) return true
    if (up.at < before) return false
    p = up
  }
  return true
}
async function leftStarts($: any, since: number): Promise<number[] | null> {
  const other = (await notWindows($)) !== null
  const argv = other ? ['ps', '-A', '-o', 'etime='] : ['powershell', '-NoProfile', '-NonInteractive', '-Command', WINDOWS_LIST]
  const r = await $.process.run(argv, { timeoutMs: LIST_TIMEOUT_MS }).catch(() => null)
  if (r === null || r.exitCode !== 0 || r.isStdoutTruncated === true) return null
  const lines = String(r.stdout).split(/\r?\n/).map(x => x.trim()).filter(x => x !== '')
  if (!other) {
    if (lines.pop() !== 'listed' || lines.length === 0 || !lines.every(x => /^\d{1,10} \d{1,10} \d{1,16}$/.test(x))) return null
    const all = new Map(lines.map(x => x.split(' ') as [string, string, string]).map(([id, parent, at]) => [id, { parent, at: Number(at) }]))
    return [...all.values()].filter(p => p.at >= since && orphan(all, p, since)).map(p => p.at)
  }
  const now: number = await $.clock.now()
  const starts = lines.map(x => {
    const m = /^(?:(?:(\d+)-)?(\d+):)?(\d+):(\d+)$/.exec(x)
    return m === null ? null : now - (((Number(m[1] ?? 0) * 24 + Number(m[2] ?? 0)) * 60 + Number(m[3])) * 60 + Number(m[4])) * 1_000
  })
  // ps lists itself at least
  return starts.length > 0 && starts.every(x => x !== null) ? (starts as number[]) : null
}
const PAD_MS = 2_000
// the commands of the last DETACHED_MS. A mark of older code names the last command alone: all of that time counts. null = a mark with no time
async function known($: any, now: number): Promise<[number, number][] | null> {
  const mark: unknown = await $.store.get(detachedKey(await $.session.id())).catch(() => null)
  const runs = saneLeft(mark) ?? (atOf(mark) > 0 ? [[now - DETACHED_MS + 1, now]] as Left[] : null)
  return runs?.filter(x => now - x[0] < DETACHED_MS).map(([from, to]): [number, number] => [from, to ?? now]) ?? null
}
export async function canLook($: any, now: number): Promise<boolean> {
  return (await known($, now)) !== null
}
// false only when no process that started while one of the commands ran is alive. Another program's process of that
// time can count too: that errs to the wait
export async function leftAlive($: any, now: number): Promise<boolean> {
  const runs = await known($, now)
  if (runs === null) return true
  if (runs.length === 0) return false
  const starts = await leftStarts($, Math.min(...runs.map(x => x[0])) - PAD_MS)
  return starts === null || starts.some(t => runs.some(([from, to]) => t >= from - PAD_MS && t <= to + PAD_MS))
}
