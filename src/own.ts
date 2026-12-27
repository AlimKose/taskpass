// The files this chat changed and has not committed, told apart from other chats' changes by git status around each call.
import type { FullWhy, Touched } from '../types'
import { bindEdited, bindWritten, inherit, planAt, watchFar } from './bind.ts'
import { HANDOVER_LABEL } from './block.ts'
import { numbered } from './number.ts'
import { boundFile, measure, planRoot } from './place.ts'
import { wholeIn } from './running.ts'
import { autoOn } from './settings.ts'
import { MAX_OWN, MAX_OWN_CHARS, touchedKey } from './store.ts'
import { NL, normPath } from './text.ts'

const SHARED_MS = 2 * 60 * 60_000
const MAX_PEERS = 500

// while Auto is on, the status entries a command added are this chat's paths
export async function bashTouched($: any, e: any, next: any): Promise<any> {
  if (!(await autoOn($).catch(() => false))) return next(e)
  const before = await readTree($, 'bash')
  try {
    return await next(e)
  } finally {
    const after = await readTree($, 'bash')
    if (!('why' in before) && !('why' in after)) await addTouched($, added(after.paths, before.paths))
  }
}
// a block written by the model's own handoff-write call gets the same label as the turn-end line, as a toast: a tool row is
// folded away. Written = the bound block's header moved during the call
export async function handedOver($: any, e: any, next: any, file: string): Promise<any> {
  await bindWritten($, e.command)
  const before = (await measure($).catch(() => null))?.blockAt ?? null
  try {
    return await bashTouched($, e, next)
  } finally {
    const r = await measure($).catch(() => null)
    if (r !== null && r.blockFile === file && r.blockAt !== null && r.blockAt !== before) await Promise.resolve($.ui.toast(HANDOVER_LABEL(file))).catch(() => {})
  }
}

// the paths this chat changed, for Auto's clean-tree check: parallel chats keep the tree dirty, so the whole tree almost never
// is clean. Edit and Write name theirs; a Bash or PowerShell call's are the status entries it added, read only while Auto is on, two git
// calls a command. Gaps: a file already dirty that a command changes again, and a background command's later writes. Past the
// cap of paths still dirty, or when a diff cannot be read, the whole tree is checked as before. In $.store for the same reason as the bond.
export const MAX_TOUCHED = 200
// at = the last write, so a parallel chat's list counts only while it is recent
export const saneTouched = (v: any): Touched => {
  const at = v !== null && typeof v === 'object' && Number.isFinite(v.at) ? (v.at as number) : 0
  const why = v !== null && typeof v === 'object' ? saneWhy(v.why) : null
  return v !== null && typeof v === 'object' && v.full === true
    ? { paths: [], full: true, at, ...(why !== null ? { why } : {}) }
    : { paths: Array.isArray(v?.paths) ? v.paths.filter((x: unknown) => typeof x === 'string' && x.length <= 1024).slice(0, MAX_TOUCHED) : [], full: false, at }
}
// parallel tool calls of one chat: one read-modify-write at a time, or a path is lost
let touchQueue: Promise<void> = Promise.resolve()

// the first cause stays: it is the one that made the list unknown
export function addTouched($: any, paths: string[] | { why: FullWhy }, recipient?: string): Promise<void> {
  touchQueue = touchQueue.then(async () => {
    if (Array.isArray(paths) && paths.length === 0) return
    const sid = await $.session.id()
    if (recipient !== undefined && sid !== recipient) return
    const key = touchedKey(sid)
    const t = saneTouched(await $.store.get(key).catch(() => null))
    const at: number = await $.clock.now().catch(() => t.at)
    if (t.full) return void (await $.store.set(key, { ...t, at }))
    if (!Array.isArray(paths)) return void (await $.store.set(key, { paths: [], full: true, at, why: paths.why }))
    const all = [...new Set([...t.paths, ...paths])]
    if (all.length <= MAX_TOUCHED) return void (await $.store.set(key, { paths: all, full: false, at }))
    const left = await stillDirty($, all)
    await $.store.set(
      key,
      left !== null && left.length <= MAX_TOUCHED ? { paths: left, full: false, at } : { paths: [], full: true, at, why: { cause: 'cap', where: 'bash', n: Math.min((left ?? all).length, MAX_WHY_N) } },
    )
  }).catch(() => {})
  return touchQueue
}

// Past the cap the list first drops what is no longer dirty: a file this chat committed is no part of what it leaves behind,
// and a chat of many steps passed 200 paths with a few dirty (217 on 2026-12-24) and could never renew again. Only paths
// still dirty past the cap make the list full, and so does a tree that cannot be read then. One git status and one rev-parse,
// on the call that passes the cap alone. A path under a folder git prints whole (`?? dir/`) stays; one outside the repo was
// never in its tree and goes. null = cannot tell
async function stillDirty($: any, paths: string[]): Promise<string[] | null> {
  const now = await dirtyPaths($, 'bash')
  if ('why' in now) return null
  const top = await $.process.run(['git', 'rev-parse', '--show-toplevel'], { cwd: await planRoot($), timeoutMs: 5_000 }).catch(() => null)
  const root = top !== null && top.exitCode === 0 && String(top.stdout ?? '').trim() !== '' ? normPath(String(top.stdout).trim()) : null
  if (root === null) return null
  const files = new Set<string>()
  const dirs: string[] = []
  for (const p of now.paths) {
    if (p.endsWith('/')) dirs.push(`${normPath(p, root)}/`)
    else files.add(normPath(p, root))
  }
  const dirty = (rel: string) => files.has(rel) || dirs.some(d => rel.startsWith(d))
  return paths.filter(p => {
    if (p.startsWith(':(top)')) return dirty(normPath(p.slice(6), root))
    const abs = normPath(p)
    return abs.startsWith(`${root}/`) && dirty(abs.slice(root.length + 1))
  })
}

// the paths of `git status --porcelain=v1 -z`, repo-relative; a rename's second field is its old name
function porcelainPaths(stdout: string): string[] {
  const out: string[] = []
  const parts = stdout.split('\0')
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i] ?? ''
    if (p.length < 4) continue
    out.push(p.slice(3))
    if (p[0] === 'R' || p[0] === 'C') i++
  }
  return out
}

// a git status that cannot be read says why, so a hold on unknown changes is measured, not guessed
const MAX_WHY_N = 1_000_000_000
const WHY_CAUSES = new Set(['error', 'exit', 'truncated', 'cap'])
const WHY_WHERE = new Set(['bash', 'hold'])
export function saneWhy(v: any): FullWhy | null {
  if (v === null || typeof v !== 'object' || !WHY_CAUSES.has(v.cause) || !WHY_WHERE.has(v.where)) return null
  const out: FullWhy = { cause: v.cause, where: v.where }
  // exit codes: Windows NTSTATUS values pass 2^31
  const bounds: [keyof FullWhy, number, number][] = [['chars', 0, MAX_WHY_N], ['exit', -(2 ** 32), 2 ** 32], ['ms', 0, 86_400_000], ['n', 0, MAX_WHY_N]]
  for (const [k, min, max] of bounds) {
    if (v[k] === undefined) continue
    if (!wholeIn(v[k], min, max)) return null
    ;(out as any)[k] = v[k]
  }
  return out
}
async function gitStatus($: any, argv: string[], where: FullWhy['where']): Promise<{ stdout: string } | { why: FullWhy }> {
  const t0: number = await $.clock.now().catch(() => 0)
  const r = await $.process.run(argv, { cwd: await planRoot($), timeoutMs: 5_000 }).catch(() => null)
  const t1: number = await $.clock.now().catch(() => t0)
  const ms = Math.min(Math.max(Math.round(t1 - t0), 0), 86_400_000)
  if (r === null || typeof r !== 'object') return { why: { cause: 'error', where, ms } }
  if (r.exitCode !== 0) return { why: { cause: 'exit', where, exit: wholeIn(r.exitCode, -(2 ** 32), 2 ** 32) ? r.exitCode : -1, ms } }
  if (r.isStdoutTruncated === true) return { why: { cause: 'truncated', where, chars: Math.min(String(r.stdout ?? '').length, MAX_WHY_N), ms } }
  return { stdout: String(r.stdout ?? '') }
}

async function dirtyPaths($: any, where: FullWhy['where']): Promise<{ paths: Set<string> } | { why: FullWhy }> {
  const r = await gitStatus($, ['git', 'status', '--porcelain=v1', '-z'], where)
  return 'why' in r ? r : { paths: new Set(porcelainPaths(r.stdout)) }
}

// a git status that fails costs its own command, not the chat. Up to the next good one the last good tree stands; what that one
// adds to it is this chat's, by the rule of a Bash call's own two reads, over a longer window (a file a parallel chat touched
// meanwhile is named shared, see sharedOf). With no good read before it, nothing says what was dirty already: the list goes
// full, as before. Module state: a hot reload starts it over
let tree: { sid: string; last: Set<string> | null; gap: Set<string> | null } = { sid: '', last: null, gap: null }
const added = (now: Set<string>, was: Set<string>): string[] => [...now].filter(p => !was.has(p)).map(p => `:(top)${p}`)
async function readTree($: any, where: FullWhy['where']): Promise<{ paths: Set<string> } | { why: FullWhy }> {
  const sid: string = await $.session.id()
  if (tree.sid !== sid) tree = { sid, last: null, gap: null }
  const r = await dirtyPaths($, where)
  if ('why' in r) {
    if (tree.gap === null && tree.last === null) await addTouched($, r)
    else tree.gap ??= tree.last
    return r
  }
  const gap = tree.gap
  tree.last = r.paths
  tree.gap = null
  if (gap !== null) await addTouched($, added(r.paths, gap))
  return r
}

// files = this chat's uncommitted files outside .task, repo-relative, named to the next chat; shared = those another chat
// changed in the last 2 h too. null = the tree is dirty and this chat's part cannot be told apart (its list passed the cap or a
// diff could not be read), or git failed: such a renewal holds (a named file passes on, an unknown one holds)
type Own = { files: string[]; shared: string[] }
export async function ownDirty($: any): Promise<Own | null> {
  const own = await ownDirtyWhy($)
  return 'why' in own ? null : own
}
// why = what made the part unknown: this chat's list went full (its stored cause, none when kept before the cause was), or
// the turn end's own git status failed
export async function ownDirtyWhy($: any): Promise<Own | { why: FullWhy | null }> {
  if (tree.gap !== null && tree.sid === (await $.session.id())) {
    const now = await readTree($, 'hold')
    if ('why' in now) return now
  }
  const spec = await ownSpec($)
  if (spec !== null && spec.length === 0) return { files: [], shared: [] }
  const now = await gitStatus($, ['git', 'status', '--porcelain=v1', '-z', '--', ...(spec ?? ['.']), ':(exclude).task'], 'hold')
  if ('why' in now) return now
  const files = porcelainPaths(now.stdout).map(f => f.replace(/[\u0000-\u001f\u007f]+/g, ' ').slice(0, MAX_OWN_CHARS))
  if (files.length === 0) return { files: [], shared: [] }
  if (spec === null) return { why: saneTouched(await $.store.get(touchedKey(await $.session.id())).catch(() => null)).why ?? null }
  const shown = files.slice(0, MAX_OWN)
  return { files: shown, shared: await sharedOf($, shown) }
}

// the files of the list another chat of this machine wrote in the last 2 h; any doubt names none, the note still says to check
async function sharedOf($: any, files: string[]): Promise<string[]> {
  try {
    const me = touchedKey(await $.session.id())
    const now: number = await $.clock.now()
    const folder = await planRoot($)
    const top = await $.process.run(['git', 'rev-parse', '--show-toplevel'], { cwd: folder, timeoutMs: 5_000 }).catch(() => null)
    const root = top !== null && top.exitCode === 0 && top.stdout.trim() !== '' ? normPath(top.stdout.trim()) : null
    // a path inside the repo
    const rel = (p: string) => normPath(p, root ?? folder)
    const keys: string[] = (await $.store.keys()).filter((key: string) => key.startsWith('touched:') && key !== me).slice(-MAX_PEERS)
    const theirs = new Set<string>()
    for (const key of keys) {
      const t = saneTouched(await $.store.get(key).catch(() => null))
      if (t.full || now - t.at > SHARED_MS) continue
      for (const p of t.paths) {
        if (p.startsWith(':(top)')) theirs.add(rel(p.slice(6)))
        else if (root !== null && normPath(p).startsWith(`${root}/`)) theirs.add(normPath(p).slice(root.length + 1))
      }
    }
    return files.filter(f => theirs.has(rel(f)))
  } catch {
    return []
  }
}

export const UNKNOWN_OWN_NOTE = "The previous chat left uncommitted files taskpass cannot tell from other chats': check git status before you commit."
// the seed's lines for the files the last chat left: its own pass on as the next chat's, a shared one is checked hunk by hunk
export function ownNote(own: Own): string {
  const mine = own.files.filter(f => !own.shared.includes(f))
  return [
    mine.length > 0 ? `Uncommitted from the previous chat, yours: ${mine.join(', ')}. Check git diff and commit them as your own.` : null,
    own.shared.length > 0 ? `Uncommitted and also changed by another chat in the last 2 h: ${own.shared.join(', ')}. Check git diff and take only your own hunks.` : null,
  ]
    .filter(x => x !== null)
    .join(NL)
}

export async function editTouched($: any, e: any, next: (e: any) => Promise<any>, write = false): Promise<any> {
  const { e: named, note } = write ? await numbered($, e) : { e, note: null }
  const ran = await watchFar($, write ? await inherit($, named) : named, next)
  const p = named.file_path ?? named.notebook_path
  if (typeof p === 'string') {
    await addTouched($, [p])
    const held = await boundFile($).catch(() => null)
    if (e.agentId === undefined) await bindEdited($, p)
    // the row shows the boxes of the edit before the turn ends; a bind read them already
    if (held !== null && (await planAt($, p))?.file === held) await measure($).catch(() => null)
  }
  return note === null || ran?.deny !== undefined || ran?.isError === true ? ran : { ...ran, context: [...(ran?.context ?? []), note] }
}

// a path as git takes it word for word: a [ or a * in a file name is no pattern that names other files
const literal = (p: string) => (p.startsWith(':(top)') ? `:(top,literal)${p.slice(6)}` : `:(literal)${p.split(String.fromCharCode(92)).join('/')}`)

// the pathspecs of this chat's own changes under the plan's folder; null = check the whole tree
async function ownSpec($: any): Promise<string[] | null> {
  const t = saneTouched(await $.store.get(touchedKey(await $.session.id())).catch(() => null))
  if (t.full) return null
  const base = normPath(await planRoot($)) + '/'
  return t.paths.filter(p => p.startsWith(':(top)') || normPath(p).startsWith(base)).map(literal)
}
