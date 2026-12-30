// Where the chat works: its home folder, the .task folder, the bound file, and one reading of all of it.
import { atom, read, update } from 'claude-code'
import type { Atom } from 'claude-code'

import type { AutoChat, Bond, Home, Reading, Run, Steps } from '../types'
import { allHeld, boxRenewal, handoffNext, newestBlock, nextDone, saidOf, withItems } from './block.ts'
import type { Block } from './block.ts'
import { aheadOf, modeOf, readSteps, sigOf, withoutHeld } from './plan.ts'
import { planLinks, whyBlocked } from './plans.ts'
import { rootOf } from './text.ts'
import { AUTO_DEFAULTS, autoKey, bondKey, freeLease, runKey, saneAuto, saneBond, saneRun, touchedKey } from './store.ts'

// one value under one key: the plugin scan wants each file that reads or writes a state value to name it in a const of its own
const reading = atom({ plugin: 'taskpass', key: 'reading' } as const, null)
const autoChat: Atom<AutoChat> = atom({ plugin: 'taskpass', key: 'autoChat' } as const, AUTO_DEFAULTS)

export const MAX_BYTES = 2_000_000
// the bound file was not there at a reading: since when. A script that writes it anew or a checkout takes it away for a moment, so the bond
// goes only after this long; until then Tasks is red
const planAway: Atom<{ file: string; since: number } | null> = atom({ plugin: 'taskpass', key: 'planAway' } as const, null)
const AWAY_MS = 60_000
// true = away for good
async function awayFor($: any, dir: string, file: string): Promise<boolean> {
  // there and not readable (held, a link, too big): the bond stays, Tasks says so
  if ((await $.fs.stat(`${dir}/${file}`).catch(() => null)) !== null) return false
  // a file this chat never read here is no plan on its way back
  if ((await read($, reading) as Reading | null)?.blockFile !== file) return true
  const now: number = await $.clock.now()
  const v = await read($, planAway)
  if (v !== null && v.file === file) return now - v.since > AWAY_MS
  await update($, planAway, () => ({ file, since: now }))
  return false
}

// $.session.cwd() follows the chat's own cd, so it names no project. home = the folder the chat started in, kept over a reload
// and a /clear; a bond keeps it and its plan's .task folder, so an engine restart does too. Every key and every git call of
// taskpass goes by these two, never by the current folder
const home: Atom<Home | null> = atom({ plugin: 'taskpass', key: 'home' } as const, null)
// On 2.1.358 /clear resets the atom before classic.SessionStart, but keeps this worker.
// Keep just the last home here. A new worker with no predecessor cannot claim a clear.
let workerHome: Home | null = null
export async function priorSession($: any): Promise<string | null> {
  const current = await read($, home)
  if (workerHome === null || (current !== null && current.sid !== workerHome.sid)) return null
  return workerHome.sid !== await $.session.id() ? workerHome.sid : null
}
export async function setHome($: any, cwd: string, how: 'start' | 'clear', sourceHome?: string, active = () => true): Promise<void> {
  const sid: string = await $.session.id()
  await update($, home, (h: Home | null) => {
    if (!active()) throw new Error('session changed')
    const previous = how === 'clear' ? workerHome ?? h : h
    workerHome = { sid, cwd: sourceHome ?? (previous !== null && (previous.sid === sid || how === 'clear') ? previous.cwd : cwd) }
    return workerHome
  })
}
// a start of this plugin in a chat it was at work in before: a reload that brought new code, or a lost worker. An atom lives as long as
// the process and the chat (a reload keeps it, measured on 2.1.358), so a chat opened anew has none. Read before setHome writes it.
// headAt = the last commit as the reading before the reload saw it
export async function reloaded($: any): Promise<{ headAt: number | null } | null> {
  if ((await read($, home))?.sid !== (await $.session.id())) return null
  return { headAt: (await read($, reading) as Reading | null)?.headAt ?? null }
}
async function bondNow($: any): Promise<Bond | null> {
  return saneBond(await $.store.get(bondKey(await $.session.id())).catch(() => null))
}
export async function homeDir($: any): Promise<string> {
  return (await bondNow($))?.home ?? (await read($, home))?.cwd ?? (await $.session.cwd())
}
// the .task folder of a bound plan that is another project's, else null
export async function otherDir($: any): Promise<string | null> {
  const b = await bondNow($)
  return b?.other === true ? (b.dir ?? null) : null
}
// whose Auto switch and hand-over key: the bound plan's project, or a plan of the same name in the start folder would share them
export async function autoHome($: any): Promise<string> {
  const dir = await otherDir($)
  return dir !== null ? rootOf(dir) : homeDir($)
}
// .task/<file> alone is a file of the folder the chat stands in: for a plan of another project the first mention names that folder
export const inFolder = (file: string, dir: string) => `.task/${file} (in ${rootOf(dir).split('\\').join('/')})`
export async function inPlace($: any, text: string): Promise<string> {
  const b = await bondNow($)
  if (b?.other !== true || b.dir === undefined) return text
  const at = text.search(new RegExp(`(?<![\\w./\\\\-])\\.task/${b.file.replace(/[.]/g, '\\.')}(?![\\w-]|\\.\\w)`))
  const end = at + `.task/${b.file}`.length
  return at === -1 ? text : `${text.slice(0, at)}${inFolder(b.file, b.dir)}${text.slice(end)}`
}
// the bound plan's own .task folder, else the nearest one up from home; a chat started above every project (no .task up from
// home) takes the nearest one up from where it stands
export async function findTaskDir($: any): Promise<string | null> {
  const kept = (await bondNow($))?.dir
  if (kept !== undefined && (await isTaskDir($, kept))) return kept
  return nearestTaskDir($)
}
export async function nearestTaskDir($: any): Promise<string | null> {
  return (await taskDirUp($, await homeDir($))) ?? (await taskDirUp($, await $.session.cwd()))
}
// where taskpass runs git for the chat: the folder that holds its plan
export async function planRoot($: any): Promise<string> {
  const dir = await findTaskDir($)
  return dir !== null ? rootOf(dir) : homeDir($)
}
// a cloned repo may carry links: a .task folder or a plan that is one leads out of the project, so neither is followed
export async function isTaskDir($: any, dir: string): Promise<boolean> {
  return (await $.fs.exists(dir)) && !(await isLink($, dir))
}
export async function isLink($: any, path: string): Promise<boolean> {
  return (await $.fs.stat(path).catch(() => null))?.isLink === true
}
async function taskDirUp($: any, from: string): Promise<string | null> {
  let dir = from
  for (let i = 0; i < 12; i++) {
    const cand = `${dir}/.task`
    if (await isTaskDir($, cand)) return cand
    const up = dir.replace(/[\\/][^\\/]+$/, '')
    if (up === dir || up === '') break
    dir = up
  }
  return null
}

// the Next without the clauses that name a step on hold (withoutHeld in plan.ts); null when no clause does or the plan cannot be
// read. One more read of the plan, only for a Next that is held while the plan's own box is free
export async function pastHeld($: any, file: string, said: string): Promise<string | null> {
  try {
    const dir = await findTaskDir($)
    const text = dir === null ? null : await planText($, dir, file)
    return text === null ? null : withoutHeld(text, said)
  } catch {
    return null
  }
}

// a plan's text; null when it is gone, a link, unreadable or too big
export async function planText($: any, dir: string, file: string): Promise<string | null> {
  const p = `${dir}/${file}`
  const st = await $.fs.stat(p).catch(() => null)
  if (st === null || st.kind !== 'file' || st.isLink === true || st.size >= MAX_BYTES) return null
  return $.fs.read(p).catch(() => null)
}

// why a plan waits for other plans by its Blocked-by line, null when it does not. A program and not $.fs, for the reason in scripts/open-plans.mjs; only a plan with
// the line pays for it. It reads for 10 s at most
const BLOCKERS_TIMEOUT_MS = 12_000
const MAX_BLOCKERS_CHARS = 2_000
async function blockedBy($: any, dir: string, text: string): Promise<string | null> {
  const links = planLinks(text)
  const { waits, bad } = links
  if (waits.length === 0 || bad.includes('Blocked-by')) return whyBlocked(links, [])
  try {
    const r = await $.process.run(['node', `${$.plugin.root}/scripts/blocked-by.mjs`, '--dir', dir, ...waits], { timeoutMs: BLOCKERS_TIMEOUT_MS })
    const left: unknown = r.exitCode === 0 && typeof r.stdout === 'string' && r.stdout.length <= MAX_BLOCKERS_CHARS ? JSON.parse(r.stdout) : null
    if (Array.isArray(left) && left.every(x => waits.some(id => x === id || x === `${id} (not found)`))) return whyBlocked(links, left)
  } catch {}
  return whyBlocked(links, null)
}
// a plan that waits has no step to send: every open step and finding is on hold, in the count and in the pane's rows
async function stepsNow($: any, dir: string, file: string, text: string, read: Block): Promise<{ steps: Steps | null; block: Block }> {
  const steps = readSteps(file, text)
  const hold = steps === null || steps.next === null ? null : await blockedBy($, dir, text)
  if (steps === null || hold === null) return { steps, block: read }
  const { finding: _finding, ...all } = steps
  return { steps: { ...all, next: null, held: steps.open + (steps.findings?.open ?? 0), hold }, block: allHeld(read, hold) }
}

// the bound file, whatever the others hold but for the plans it waits for; null when it is gone, unreadable or too big
export async function boundBlock($: any, dir: string, file: string): Promise<(Block & { steps: Steps | null; sig: number; boxOnly?: Reading['boxOnly'] }) | null> {
  const text = await planText($, dir, file)
  if (text === null) return null
  try {
    const all = newestBlock(text, file) ?? withItems(text, { ts: null, clear: false, file, goal: null, items: [], done: 0, total: 0, next: null, anyOpen: false })
    const { steps, block } = await stepsNow($, dir, file, text, all)
    const boxOnly = boxRenewal(text, block, steps)
    return { ...block, steps, sig: sigOf(text), ...(boxOnly ? { boxOnly } : {}) }
  } catch {
    return null
  }
}

// what goes out as the next step: the answer's own Next (said), which may be work left before the plan's next step (step); never a
// jump past it, so a Next that starts with a later or held step, or is marked [ask] itself, gives the plan's own. One read of the plan, only when both are there
export async function inOrder($: any, file: string | null, said: string | null, step: string | null): Promise<string | null> {
  if (said === null || step === null || file === null) return said ?? step
  if (modeOf(said) === 'ask') return step
  try {
    const dir = await findTaskDir($)
    return dir !== null && aheadOf(await $.fs.read(`${dir}/${file}`), said) !== null ? step : said
  } catch {
    return step
  }
}

// logs/HEAD in the repo's git folder moves on every commit, checkout or reset. null = no repo, or one that keeps no such log.
// One stat where the plan stands at the top of a plain clone; else the first .git up from it is asked, as git does
export async function headTime($: any, dir: string): Promise<number | null> {
  const root = dir.replace(/[\\/]\.task$/, '')
  const logOf = async (git: string): Promise<number | null> => (await $.fs.stat(`${git}/logs/HEAD`).catch(() => null))?.mtimeMs ?? null
  const here = await logOf(`${root}/.git`)
  if (here !== null) return here
  let at = root
  for (let i = 0; i < 12; i++) {
    const st = await $.fs.stat(`${at}/.git`).catch(() => null)
    if (st !== null) {
      const git = st.kind === 'file' ? await gitDirOf($, at, st.size) : `${at}/.git`
      return git === null ? null : logOf(git)
    }
    const up = at.replace(/[\\/][^\\/]+$/, '')
    if (up === at || up === '') break
    at = up
  }
  return null
}
// the .git of a worktree or a submodule is a file, "gitdir: <path>", absolute or relative to its own folder. A path to another
// machine is not followed: asking for it would sign in there
const MAX_GITFILE = 4_096
async function gitDirOf($: any, dir: string, size: number): Promise<string | null> {
  if (!(size <= MAX_GITFILE)) return null
  const to = /^gitdir: ([^\u0000-\u001f]+)\r?\n?$/.exec(await $.fs.read(`${dir}/.git`).catch(() => ''))?.[1]?.trim()
  if (to === undefined || to === '' || /^[\\/]{2}/.test(to)) return null
  return /^([A-Za-z]:)?[\\/]/.test(to) ? to : `${dir}/${to}`
}
// with no commit to go by, a block is as old as the work after it: this chat's last file change, 0 = none
async function lastChange($: any): Promise<number> {
  const at: unknown = (await $.store.get(touchedKey(await $.session.id())).catch(() => null))?.at
  return typeof at === 'number' && Number.isFinite(at) ? at : 0
}

// a reading takes time, and a press or a renewal can move the Auto switch meanwhile: the value read before that is not shown. The
// mover stores first and counts then, so a reading that starts in between finds the new value. Kept in the module: a reload ends both
let autoMoves = 0
export function autoMoved(): void {
  autoMoves++
}

export const LIVE_AGENT = new Set(['running', 'pending', 'waiting'])
// The chat Claude Code compacted by itself, by its session id: a clear gives the chat a new id, so the mark ends with the chat it
// was set for. A compaction takes the chat back under the threshold in the middle of a turn, so its turn ends never read as past
// it (20 compactions and no renewal in one chat on 2026-12-24); with the mark the next turn end renews, every other hold kept.
// An atom, not the store: after a restart of the engine the chat falls back to the threshold alone
const compactedIn: Atom<string | null> = atom({ plugin: 'taskpass', key: 'compactedIn' } as const, null)
export async function noteCompacted($: any): Promise<void> {
  const sid: string = await $.session.id()
  await update($, compactedIn, () => sid)
}
// past = the turn end is due for a renewal: by the Messages count, or because the chat was compacted
export const past = (r: Reading, s: { threshold: number }): boolean => r.msg !== null && (r.msg >= s.threshold || r.compacted === true)
export async function measure($: any): Promise<Reading> {
  let percent: number | null = null
  let tokens: number | null = null
  let msg: number | null = null
  let startedAt = 0
  try {
    // 'summary' estimates the breakdown locally and sends no request
    const u = await $.session.usage({ breakdown: 'summary' })
    startedAt = u.startedAt
    percent = typeof u.context?.percent === 'number' ? u.context.percent : null
    tokens = typeof u.context?.tokens === 'number' ? u.context.tokens : null
    const row = u.context?.breakdown?.categories?.find((c: { name: string; kind: string }) => c.kind === 'used' && c.name === 'Messages')
    msg = typeof row?.tokens === 'number' ? row.tokens : null
  } catch {}
  let compacted = false
  try {
    const was = await read($, compactedIn)
    compacted = was !== null && was === (await $.session.id())
  } catch {}
  let agents = 0
  try {
    agents = (await $.agent.list()).filter((a: { status: string }) => LIVE_AGENT.has(a.status)).length
  } catch {}
  let blockAt: number | null = null
  let boxOnly: Reading['boxOnly']
  let blockClear = false
  let blockFile: string | null = null
  let blockTitle: string | null = null
  let blockGoal: string | null = null
  let tasks: Reading['tasks'] = null
  let steps: Steps | null = null
  let run: Run | null = null
  let headAt: number | null = null
  let sig: number | null = null
  try {
    const dir = await findTaskDir($)
    if (dir !== null) {
      const file = await boundFile($)
      const block = file !== null ? await boundBlock($, dir, file) : null
      const left = file !== null && block === null && (await awayFor($, dir, file))
      // the file left: the bond goes with it, and the lease first, which nothing finds without the bond
      if (left) {
        const sid: string = await $.session.id()
        await freeLease($, dir, file, sid).catch(() => {})
        await $.store.delete(bondKey(sid))
      }
      if ((block !== null || left) && (await read($, planAway)) !== null) await update($, planAway, () => null)
      blockAt = block?.ts ?? null
      blockClear = block?.clear ?? false
      boxOnly = block?.boxOnly
      blockFile = block?.file ?? (left ? null : file)
      blockTitle = block?.title ?? null
      blockGoal = block?.goal ?? null
      tasks = block && (block.items.length > 0 || (block.findingRows?.length ?? 0) > 0)
        ? { file: block.file, items: block.items, done: block.done, total: block.total, handoffNext: nextDone(block, await read($, reading)) ? null : handoffNext(block), said: saidOf(block), findings: block.findingRows ?? [], hidden: block.hidden ?? 0 }
        : null
      steps = block?.steps ?? null
      sig = block?.sig ?? null
      run = file !== null && steps !== null ? saneRun(await $.store.get(runKey(dir, file)).catch(() => null)) : null
      headAt = (await headTime($, dir)) ?? (await lastChange($))
    }
  } catch {}
  // read each time: a /clear, a restart or another chat of the file moves it and no event says so
  const moves = autoMoves
  const auto = blockFile !== null ? saneAuto(await $.store.get(autoKey(await autoHome($), blockFile)).catch(() => null)) : null
  await update($, autoChat, (v: AutoChat) => (moves === autoMoves ? (auto ?? AUTO_DEFAULTS) : v))
  const at = await $.clock.now()
  const next: Reading = { percent, tokens, msg, ...(compacted ? { compacted: true } : {}), agents, blockAt, blockClear, ...(boxOnly ? { boxOnly } : {}), blockFile, blockTitle, blockGoal, tasks, steps, run, headAt, sig, at, startedAt }
  await update($, reading, () => next)
  return next
}

// a step was sent after the turn end was read: the rows count it at once, not a turn later
export async function showRun($: any, run: Run): Promise<void> {
  await update($, reading, (r: Reading | null) => (r === null ? r : { ...r, run }))
}

// a subagent ended in the middle of a turn: the rows count it at once, not at the turn's end
export async function showAgents($: any, agents: number): Promise<void> {
  await update($, reading, (r: Reading | null) => (r === null ? r : { ...r, agents }))
}

// the chat can take this file: it holds none, or the one it holds is away
export async function freeFor($: any, file: string): Promise<boolean> {
  const held = await boundFile($)
  return held === null || (held !== file && (await read($, planAway))?.file === held)
}
export async function boundFile($: any): Promise<string | null> {
  return saneBond(await $.store.get(bondKey(await $.session.id())).catch(() => null))?.file ?? null
}
