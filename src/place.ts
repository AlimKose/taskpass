// Where the chat works: its home folder, the .task folder, the bound file, and one reading of all of it.
import { atom, read, update } from 'claude-code'
import type { Atom } from 'claude-code'

import type { AutoChat, Bond, Home, Reading, Run, Steps } from '../types'
import { handoffNext, newestBlock, withItems } from './block.ts'
import type { Block } from './block.ts'
import { aheadOf, readSteps, sigOf } from './plan.ts'
import { AUTO_DEFAULTS, autoKey, bondKey, runKey, saneAuto, saneBond, saneRun, touchedKey } from './store.ts'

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
export async function setHome($: any, cwd: string, how: 'start' | 'clear'): Promise<void> {
  const sid: string = await $.session.id()
  await update($, home, (h: Home | null) => (h !== null && (h.sid === sid || how === 'clear') ? { sid, cwd: h.cwd } : { sid, cwd }))
}
async function bondNow($: any): Promise<Bond | null> {
  return saneBond(await $.store.get(bondKey(await $.session.id())).catch(() => null))
}
export async function homeDir($: any): Promise<string> {
  return (await bondNow($))?.home ?? (await read($, home))?.cwd ?? (await $.session.cwd())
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
  return dir !== null ? dir.replace(/[\\/]\.task$/, '') : homeDir($)
}
// a cloned repo may carry links: a .task folder or a plan that is one leads out of the project, so neither is followed
async function isTaskDir($: any, dir: string): Promise<boolean> {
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

// a plan's text; null when it is gone, a link, unreadable or too big
export async function planText($: any, dir: string, file: string): Promise<string | null> {
  const p = `${dir}/${file}`
  const st = await $.fs.stat(p).catch(() => null)
  if (st === null || st.kind !== 'file' || st.isLink === true || st.size >= MAX_BYTES) return null
  return $.fs.read(p).catch(() => null)
}

// the bound file alone, whatever the others hold; null when it is gone, unreadable or too big
export async function boundBlock($: any, dir: string, file: string): Promise<(Block & { steps: Steps | null; sig: number }) | null> {
  const text = await planText($, dir, file)
  if (text === null) return null
  try {
    const block = newestBlock(text, file) ?? withItems(text, { ts: null, clear: false, file, goal: null, items: [], done: 0, total: 0, next: null, anyOpen: false })
    return { ...block, steps: readSteps(file, text), sig: sigOf(text) }
  } catch {
    return null
  }
}

// what goes out as the next step: the answer's own Next (said), which may be work left before the plan's next step (step); never a
// jump past it, so a Next that starts with a later or held step gives the plan's own. One read of the plan, only when both are there
export async function inOrder($: any, file: string | null, said: string | null, step: string | null): Promise<string | null> {
  if (said === null || step === null || file === null) return said ?? step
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
  let agents = 0
  try {
    agents = (await $.agent.list()).filter((a: { status: string }) => LIVE_AGENT.has(a.status)).length
  } catch {}
  let blockAt: number | null = null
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
      // the file left: the bond goes with it
      if (left) await $.store.delete(bondKey(await $.session.id()))
      if ((block !== null || left) && (await read($, planAway)) !== null) await update($, planAway, () => null)
      blockAt = block?.ts ?? null
      blockClear = block?.clear ?? false
      blockFile = block?.file ?? (left ? null : file)
      blockTitle = block?.title ?? null
      blockGoal = block?.goal ?? null
      tasks = block && (block.items.length > 0 || (block.findingRows?.length ?? 0) > 0)
        ? { file: block.file, items: block.items, done: block.done, total: block.total, handoffNext: handoffNext(block), findings: block.findingRows ?? [], hidden: block.hidden ?? 0 }
        : null
      steps = block?.steps ?? null
      sig = block?.sig ?? null
      run = file !== null && steps !== null ? saneRun(await $.store.get(runKey(dir, file)).catch(() => null)) : null
      headAt = (await headTime($, dir)) ?? (await lastChange($))
    }
  } catch {}
  // read each time: a /clear, a restart or another chat of the file moves it and no event says so
  const moves = autoMoves
  const auto = blockFile !== null ? saneAuto(await $.store.get(autoKey(await homeDir($), blockFile)).catch(() => null)) : null
  await update($, autoChat, (v: AutoChat) => (moves === autoMoves ? (auto ?? AUTO_DEFAULTS) : v))
  const at = await $.clock.now()
  const next: Reading = { percent, tokens, msg, agents, blockAt, blockClear, blockFile, blockTitle, blockGoal, tasks, steps, run, headAt, sig, at, startedAt }
  await update($, reading, () => next)
  return next
}

// the chat can take this file: it holds none, or the one it holds is away
export async function freeFor($: any, file: string): Promise<boolean> {
  const held = await boundFile($)
  return held === null || (held !== file && (await read($, planAway))?.file === held)
}
export async function boundFile($: any): Promise<string | null> {
  return saneBond(await $.store.get(bondKey(await $.session.id())).catch(() => null))?.file ?? null
}
