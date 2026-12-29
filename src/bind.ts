// Which chat drives which plan file: the bond, the lease and the title that follows them.
import { atom, read, update } from 'claude-code'
import type { Atom } from 'claude-code'

import type { Bond, FarPlan, TitleDue } from '../types'
import { TAG } from './legacy.mjs'
import { autoHome, boundFile, findTaskDir, freeFor, homeDir, isTaskDir, MAX_BYTES, measure, nearestTaskDir, planText } from './place.ts'
import { atOf, bondKey, HANDOVER_TTL_MS, handoverKey, KEEP_BONDS, MAX_BONDS, MAX_FAR, prune, saneBond, saneCount, saneFar, saneHandover, thrice, wroteKey } from './store.ts'
import { ARCHIVE_NAME, isNewName, isUint, MAX_TITLE_CHARS, NAME_CHARS, normPath, SAFE_FILE, samePath, SANE_TITLE, TASK_REF, taskRefs, unescapeDots, utcDay } from './text.ts'
import { CODE_COUNT, codeAt, codeIndex, inheritedCode, MAX_CHATS, planCode, stemOf, titleOf, withCode } from './title.ts'

const titled = atom({ plugin: 'taskpass', key: 'titled' } as const, null)
// the title a bind made where no command may run (a tool call, a turn end): written from the next event that holds no turn
const titleDue: Atom<TitleDue | null> = atom({ plugin: 'taskpass', key: 'titleDue' } as const, null)
// the title taskpass itself put on the chat started at `at`: only that one follows the chat's own handoff-write move
const ownTitle: Atom<TitleDue | null> = atom({ plugin: 'taskpass', key: 'ownTitle' } as const, null)
// one `.task/<file>.md` in a text is the chat's file; two or more name no single piece of work. taskpass's own label for a line
// saved to another file also names the file the old chat stays on: that one is the old chat's, so a pasted label names one
// An archive is no plan, so one named beside the plan does not count
const STAYS_ON = new RegExp(`this chat stays on \\.task[\\\\/][${NAME_CHARS}]{1,80}\\.md(?![${NAME_CHARS}])`, 'g')
export function namedFile(text: string): string | null {
  const names = taskRefs(unescapeDots(text).replace(STAYS_ON, '')).filter((n: string) => !ARCHIVE_NAME.test(n))
  const [one] = names
  return names.length === 1 && one !== undefined && SAFE_FILE.test(one) ? one : null
}
// the person's other name for a chat: the title taskpass gave it (w7-login-page-95, s36·local·2), typed as the tab or the prompt line shows it. It
// names a plan only where the store counted that many chats of the plan, the stem is the file's and the code is the one in the
// file; two plans name none, and a text that names a .task file goes by that file. The first TITLE_SCAN characters {1..4000} of
// the prompt are read, one listing of the store's keys only when a title-shaped word stands there, at most MAX_TITLE_FILES reads
const TITLE_SCAN = 4_000
const MAX_TITLE_FILES = 5
const TITLE_WORD = /(?<![A-Za-z0-9_.\u00b7/\\-])(?:[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*-|[A-Za-z][A-Za-z0-9._-]*(?:\u00b7[A-Za-z0-9._-]+)*\u00b7)([1-9][0-9]{0,3})(?![A-Za-z0-9_\u00b7-]|[./\\][A-Za-z0-9])/g
export async function titledFile($: any, text: string): Promise<string | null> {
  try {
    if (text.search(TASK_REF) !== -1) return null
    const words = new Map([...text.slice(0, TITLE_SCAN).matchAll(TITLE_WORD)].filter(m => m[0].length <= MAX_TITLE_CHARS).map(m => [m[0].toLowerCase(), Number(m[1])] as const))
    const dir = words.size > 0 ? await findTaskDir($) : null
    if (dir === null) return null
    const head = `chatCount:${normPath(dir)}#`
    const files = ((await $.store.keys()) as string[]).filter(key => key.startsWith(head)).map(key => key.slice(head.length)).filter(f => SAFE_FILE.test(f) && !ARCHIVE_NAME.test(f))
    const near = files.flatMap(file => [...words].filter(([w, n]) => w.endsWith(`${stemOf(file)}-${n}`) || w === titleOf(null, file, n)?.toLowerCase()).map(([word, n]) => ({ file, word, n })))
    const hit = new Set<string>()
    for (const { file, word, n } of near.slice(0, MAX_TITLE_FILES)) {
      if (n > saneCount(await $.store.get(`${head}${file}`), MAX_CHATS)) continue
      const st = await $.fs.stat(`${dir}/${file}`).catch(() => null)
      if (st === null || st.isLink === true || st.size >= MAX_BYTES) continue
      const has = planCode(await $.fs.read(`${dir}/${file}`))
      if (word === titleOf(has !== null && 'code' in has ? has.code : null, file, n)?.toLowerCase()) hit.add(file)
    }
    const [one] = hit
    return hit.size === 1 && one !== undefined ? one : null
  } catch {
    return null
  }
}
// what a prompt names: one .task file, else one chat title
export async function namedPlan($: any, text: string): Promise<string | null> {
  return namedFile(text) ?? (await titledFile($, text))
}
// one driver chat per plan file (I1), fenced by a token that only grows (I4). lease:<folder>#<file> = { session, token, at,
// title? }, written by store CAS alone (ifVersion, measured atomic across processes on 2.1.353), never by a plain set. A grant
// to another session takes token + 1; the holder's renewal keeps its token, so a reload or a free lease taken back by its own
// session keeps it too: no other chat held it. at 0 = freed (a hand-over, a session end); idle past LEASE_TTL_MS = free. A
// rejected store call (its lock not got in time, ~0.2% under load) counts as not held: no send, no save, tried again at the
// next event, never in a loop.
// Pattern: Kubernetes Leases (https://kubernetes.io/docs/concepts/architecture/leases/); fencing tokens, Kleppmann 2016
// (https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html). The acts cannot check a token themselves (a
// prompt, a file write): each act's own CAS or read just before it is the check, a few ms ahead of the act. The idle TTL is a
// constant {5..120} min, 30 by default; a setting for it would hold the same bounds
const LEASE_TTL_MS = 30 * 60_000
const MAX_LEASE_TOKEN = Number.MAX_SAFE_INTEGER
const MAX_SESSION_CHARS = 200
// lease keys past MAX_BONDS: the ones idle longest go first, and only those idle a week or more
const LEASE_PRUNE_IDLE_MS = 7 * 24 * 60 * 60_000
type Lease = { session: string; token: number; at: number; title?: string }
// a store read with no version: this engine has no compare-and-set (the 2.1.296 test kit drops isVersioned; 2.1.353 has it),
// so no lease can be held and taskpass says that, not "another chat"
export let noCas = false
const leaseKey = (dir: string, file: string) => `lease:${normPath(dir.replace(/[\\/]\.task$/, ''))}#${file}`
function saneLease(v: unknown): Lease | null {
  const l = v !== null && typeof v === 'object' ? (v as Partial<Lease>) : null
  if (l === null || typeof l.session !== 'string' || l.session === '' || l.session.length > MAX_SESSION_CHARS) return null
  if (!isUint(l.token, MAX_LEASE_TOKEN) || !(typeof l.at === 'number' && Number.isFinite(l.at) && l.at >= 0)) return null
  const title = typeof l.title === 'string' && l.title.length <= MAX_TITLE_CHARS && SANE_TITLE.test(l.title) ? l.title : undefined
  return { session: l.session, token: l.token as number, at: l.at, ...(title !== undefined ? { title } : {}) }
}
const liveLease = (l: Lease, now: number) => l.at > 0 && now - l.at <= LEASE_TTL_MS
// taskpass's own title on this chat, for the other chats' hover row; a person's title is not known to taskpass
async function ownTitleNow($: any): Promise<string | null> {
  const own = await read($, ownTitle)
  const at: number = (await $.session.usage()).startedAt
  return own?.at === at && own.title.length <= MAX_TITLE_CHARS && SANE_TITLE.test(own.title) ? own.title : null
}
// takes the file's lease when free or expired, renews it when this chat holds it; null = another chat drives, or the store
// refused. Returns the lease as written
export async function claimLease($: any, file: string, recipient?: string): Promise<Lease | null> {
  try {
    const dir = await findTaskDir($)
    if (dir === null) return null
    const key = leaseKey(dir, file)
    const sid: string = await $.session.id()
    if (recipient !== undefined && recipient !== sid) return null
    const now: number = await $.clock.now()
    const held: any = await thrice(() => $.store.get(key, { isVersioned: true }))
    noCas = !Number.isInteger(held?.version)
    if (noCas) return null
    const l = saneLease(held?.value)
    const mine = l !== null && l.session === sid
    if (l !== null && !mine && liveLease(l, now)) return null
    // a lease this chat freed for its hand-over stays free for the chat that takes it, while the record is young
    if (mine && l.at === 0) {
      const h = saneHandover(await $.store.get(handoverKey(await autoHome($), file, sid)).catch(() => null))
      if (h !== null && now - h.at <= HANDOVER_TTL_MS) return null
    }
    // a value taskpass cannot read is taken over above its token, if it has one: the token never goes back
    const raw = (held?.value as { token?: unknown } | undefined)?.token
    const old = l?.token ?? (isUint(raw, MAX_LEASE_TOKEN) ? (raw as number) : 0)
    const title = await ownTitleNow($).catch(() => null)
    const next: Lease = { session: sid, token: mine ? old : Math.min(old + 1, MAX_LEASE_TOKEN), at: now, ...(title !== null ? { title } : {}) }
    const r: any = await thrice(async () => {
      if (recipient !== undefined && recipient !== await $.session.id()) return null
      return $.store.set(key, next, { ifVersion: held.version })
    })
    if (r?.isSet !== true) return null
    if (l === null) await pruneLeases($, now).catch(() => {})
    if (recipient !== undefined && recipient !== await $.session.id()) {
      // Undo only the exact grant, never a successor's or a renewed lease.
      const latest = await $.store.get(key, { isVersioned: true })
      const grant = saneLease(latest?.value)
      if (Number.isSafeInteger(latest?.version) && latest.version > 0 &&
          grant?.session === sid && grant.token === next.token && grant.at === now)
        await $.store.set(key, { session: sid, token: next.token, at: 0 }, { ifVersion: latest.version })
      return null
    }
    return next
  } catch {
    return null
  }
}
// this chat still holds the token it was granted: read just before an act
export async function holdsLease($: any, file: string, token: number): Promise<boolean> {
  try {
    const dir = await findTaskDir($)
    if (dir === null) return false
    const l = saneLease(await $.store.get(leaseKey(dir, file)))
    return l !== null && l.session === (await $.session.id()) && l.token === token && liveLease(l, await $.clock.now())
  } catch {
    return false
  }
}
// frees this chat's lease for the next grant (at 0), its token kept so the next one is above it; false = not this chat's
export async function releaseLease($: any, file: string, token: number | null = null): Promise<boolean> {
  try {
    const dir = await findTaskDir($)
    if (dir === null) return false
    const key = leaseKey(dir, file)
    const held = await $.store.get(key, { isVersioned: true })
    const l = saneLease(held?.value)
    if (l === null || l.session !== (await $.session.id()) || (token !== null && l.token !== token)) return false
    const r = await $.store.set(key, { session: l.session, token: l.token, at: 0 }, { ifVersion: held.version })
    return r?.isSet === true
  } catch {
    return false
  }
}
// who drives the file, for the hover row: taskpass's title on that chat, else the start of its session id
export async function leaseHolder($: any, file: string): Promise<string | null> {
  try {
    const dir = await findTaskDir($)
    const l = dir === null ? null : saneLease(await $.store.get(leaseKey(dir, file)))
    if (l === null) return null
    return l.title ?? `chat ${l.session.replace(/[^A-Za-z0-9-]/g, '').slice(0, 8)}`
  } catch {
    return null
  }
}
// who holds each of these plans, for the Open plans window: the same name as leaseHolder gives, and whether the lease is live. One
// store read per file, {0..MAX_HOLDER_FILES} files, on a press only; a read that fails or a lease out of its bounds names nobody
const MAX_HOLDER_FILES = 40
export async function planHolders($: any, dir: string, files: readonly string[]): Promise<Map<string, { chat: string; live: boolean }>> {
  const out = new Map<string, { chat: string; live: boolean }>()
  const now: number = await $.clock.now()
  await Promise.all(
    files.slice(0, MAX_HOLDER_FILES).map(async file => {
      const l = saneLease(await $.store.get(leaseKey(dir, file)).catch(() => null))
      if (l !== null) out.set(file, { chat: l.title ?? `chat ${l.session.replace(/[^A-Za-z0-9-]/g, '').slice(0, 8)}`, live: liveLease(l, now) })
    }),
  )
  return out
}
// another chat holds the file's lease and it is live; a read that fails counts as driven, so nothing is saved on it
export async function drivenByOther($: any, file: string, at: string | null = null): Promise<boolean> {
  try {
    const dir = at ?? (await findTaskDir($))
    if (dir === null) return true
    const l = saneLease(await $.store.get(leaseKey(dir, file)))
    return l !== null && l.session !== (await $.session.id()) && liveLease(l, await $.clock.now())
  } catch {
    return true
  }
}
// one key per plan file a chat ever bound: past MAX_BONDS the longest idle go, a week idle or more, each by its own CAS
async function pruneLeases($: any, now: number): Promise<void> {
  const keys: string[] = (await $.store.keys()).filter((key: string) => key.startsWith('lease:'))
  if (keys.length <= MAX_BONDS) return
  const aged = await Promise.all(keys.map(async key => ({ key, held: await $.store.get(key, { isVersioned: true }) })))
  const old = aged
    .map(x => ({ ...x, at: saneLease(x.held?.value)?.at ?? 0 }))
    .filter(x => now - x.at >= LEASE_PRUNE_IDLE_MS)
    .sort((a, b) => a.at - b.at)
  for (const x of old.slice(0, keys.length - KEEP_BONDS)) await $.store.delete(x.key, { ifVersion: x.held.version }).catch(() => {})
}

// binds this chat to a file: its Auto switch and count come from that file's key. The chat takes its title here, unless the
// caller titles it another way (a typed prompt's UserPromptSubmit returns it). Off keeps the bond too. The file's lease is
// taken when free; held by another chat, the bond stands and the chat drives nothing. A move frees the old one. other = the .task
// folder of another project the plan is in: a press of Auto took it there, or a hand-over of such a chat carries it
export async function bind($: any, file: string, title = true, other: string | null = null, recipient?: string): Promise<void> {
  const was = await boundFile($).catch(() => null)
  const dir = other ?? (await nearestTaskDir($))
  const b: Bond = { file, at: await $.clock.now(), ...(dir !== null ? { dir } : {}), home: await homeDir($), ...(other !== null ? { other: true as const } : {}) }
  // before the bond moves: the lease is found by the folder the old one names
  if (recipient !== undefined && (await $.session.id() !== recipient || (was !== null && was !== file))) return
  if (was !== null && was !== file) await releaseLease($, was)
  const sid = await $.session.id()
  if (recipient !== undefined && (recipient !== sid || (was !== null && was !== file))) return
  await $.store.set(bondKey(sid), b)
  if (recipient !== undefined && await $.session.id() !== recipient) return
  await prune($, 'bond:', v => saneBond(v)?.at ?? 0)
  if (recipient !== undefined && await $.session.id() !== recipient) return
  await claimLease($, file, recipient)
  if (recipient !== undefined && await $.session.id() !== recipient) return
  await measure($)
  if (title) await retitle($, file, recipient).catch(() => {})
}
// a bind with no prompt after it still gets its title: made here, written by putTitle at this turn's end, or by the next prompt
// if no turn end came
async function retitle($: any, file: string, recipient?: string): Promise<void> {
  if (recipient !== undefined && await $.session.id() !== recipient) return
  const title = await chatTitle($, file)
  if (title === null) return
  const at: number = (await $.session.usage()).startedAt
  if (recipient !== undefined && await $.session.id() !== recipient) return
  await update($, titleDue, () => ({ at, title }))
}
// this chat's due title, taken once; another chat's stays for it. A read first: a prompt with nothing due writes nothing
export async function takeDue($: any): Promise<string | null> {
  const at: number = (await $.session.usage()).startedAt
  if ((await read($, titleDue))?.at !== at) return null
  let due: TitleDue | null = null
  await update($, titleDue, (v: TitleDue | null) => {
    due = v?.at === at ? v : null
    return due !== null ? null : v
  })
  const title = (due as TitleDue | null)?.title
  return typeof title === 'string' && title.length <= MAX_TITLE_CHARS && SANE_TITLE.test(title) ? title : null
}
// only from an event that holds no turn: session start, a command's hook, turn.complete
export async function putTitle($: any, recipient?: string): Promise<void> {
  const title = await takeDue($)
  if (title === null) return
  if (recipient !== undefined && await $.session.id() !== recipient) return
  await markOwn($, title)
  if (recipient !== undefined && await $.session.id() !== recipient) return
  void $.command.run({ command: 'rename', args: title }).catch(() => {})
}
export async function markOwn($: any, title: string): Promise<void> {
  const at: number = (await $.session.usage()).startedAt
  await update($, ownTitle, () => ({ at, title }))
}
// taskpass's own title follows the chat's own handoff-write move to another file: made now, written by putTitle at the turn
// end. Only while the title on the chat is taskpass's, or one of its is still due; a person's title stays
async function moveTitle($: any, file: string): Promise<void> {
  const at: number = (await $.session.usage()).startedAt
  if ((await read($, ownTitle))?.at !== at && (await read($, titleDue))?.at !== at) return
  const title = await newTitle($, file)
  if (title !== null) await update($, titleDue, () => ({ at, title }))
}
// the .task folders a text gives this plan by a full path: a path as it stands, in quotes, as a file:/// link or after an @. null =
// one of them leads to another machine, which is never asked: that would sign in there. A path relative to a folder gives none.
// taskpass's own words for a plan of another project (inFolder) give the folder after the name, brackets one deep in it allowed
const SPOT = /(["'`])((?:[A-Za-z]:[\\/]|\/(?!\/))[^"'`\n]{0,1000})\1|[^\s"'`<>|(),;=]+/g
const IN_FOLDER = new RegExp(`(?<![\\w./\\\\-])\\.task[\\\\/]([${NAME_CHARS}]{1,80}\\.md) \\(in ((?:[^()\\n]|\\([^()\\n]{0,1000}\\)){1,1000})\\)`, 'g')
export function foldersNamed(text: string, file: string, drive: boolean): string[] | null {
  const dirs: string[] = []
  const spots = [...text.matchAll(SPOT)].map(m => m[2] ?? m[0]).filter(said => said.includes('.task'))
  const after = [...text.matchAll(IN_FOLDER)].map(m => `${m[2]}/.task/${m[1]}`)
  for (const said of [...spots, ...after]) {
    const p = said.replace(/^@/, '').replace(/^file:\/\/\/(?=[A-Za-z]:)/i, '').replace(/^file:\/\/(?=\/)/i, '')
    const at = [...p.matchAll(TASK_REF)].find(x => x[1] === file)?.index
    if (at === undefined) continue
    if (/^(?:[\\/]{2}|file:)/i.test(p)) return null
    if (!/^(?:[A-Za-z]:)?[\\/]/.test(p)) continue
    const dir = fullPath(`${p.slice(0, at)}.task`, drive)
    if (dir === null) return null
    if (!dirs.some(d => samePath(d, dir))) dirs.push(dir)
  }
  return dirs
}
// an unbound chat takes the one file a prompt or a goal names; a bound one keeps its file. A full path says which folder's plan it is:
// the chat works there as after a press on a plan it wrote (pressFree), and a plan that is not there, a link or two folders bind nothing
export async function bindNamed($: any, text: string, title = true): Promise<void> {
  try {
    const file = await namedPlan($, text)
    if (file === null || !(await freeFor($, file))) return
    const dirs = foldersNamed(text, file, /^[A-Za-z]:/.test(await $.session.cwd()))
    const [dir] = dirs ?? []
    if (dirs === null || dirs.length > 1) return
    const own = dir !== undefined ? await nearestTaskDir($) : null
    if (dir === undefined || (own !== null && samePath(own, dir))) return void (await bind($, file, title))
    if ((await isTaskDir($, dir)) && (await planText($, dir, file)) !== null) await bind($, file, title, dir)
  } catch {}
}
// the file this chat's own handoff-write call writes is its file, a move included
export const HANDOFF_WRITE = new RegExp(`(?:${TAG})-write\\.mjs["']?\\s+(?:[^\\s"']*[\\\\/])?\\.task[\\\\/]([${NAME_CHARS}]{1,80}\\.md)(?![${NAME_CHARS}])`)
export async function bindWritten($: any, command: string): Promise<void> {
  try {
    const file = HANDOFF_WRITE.exec(command)?.[1] ?? null
    if (file === null || !SAFE_FILE.test(file) || ARCHIVE_NAME.test(file)) return
    const held = await boundFile($)
    if (file === held) return
    // the call ran in the chat's current folder: a file of another .task folder is not a plan of this chat's project
    const dir = await nearestTaskDir($)
    if (dir === null || (await $.fs.stat(`${dir}/${file}`).catch(() => null)) === null) return
    if (held === null) return void (await bind($, file))
    // a move: the chat was titled for the file it held, so the claim is spent; taskpass's own title follows the move
    await bind($, file, false)
    await moveTitle($, file)
  } catch {}
}

// the plan a chat writes is its file: an unbound chat takes the first .task file its own Edit or Write names, in this
// folder's .task and nowhere else. No token is spent: the bond is taskpass's, the model is told nothing
export const TASK_PATH = /^(.*[\\/]\.task)[\\/]([^\\/]+\.md)$/
// the plan file of this project a path names, or null: no archive, no other folder
export async function planAt($: any, p: unknown): Promise<{ dir: string; file: string } | null> {
  const m = typeof p === 'string' ? TASK_PATH.exec(p) : null
  const file = m?.[2]
  if (!m || file === undefined || !SAFE_FILE.test(file) || ARCHIVE_NAME.test(file)) return null
  const dir = await findTaskDir($)
  return dir !== null && samePath(dir, m[1] ?? '') ? { dir, file } : null
}
export async function bindEdited($: any, p: string): Promise<void> {
  try {
    const m = TASK_PATH.exec(p)
    const file = m?.[2]
    if (!m || file === undefined || !SAFE_FILE.test(file) || ARCHIVE_NAME.test(file)) return
    if (!(await freeFor($, file))) return
    const dir = await findTaskDir($)
    if (dir === null || !samePath(dir, m[1] ?? '')) return
    if ((await $.fs.stat(`${dir}/${file}`).catch(() => null)) === null) return
    await bind($, file)
  } catch {}
}

// a plan written through a shell (a script, a here-document, sed) is as much the chat's own as one written by Write: an unbound chat
// whose command names .task plans takes the one that changed on disk while it ran. None or several changed, or another chat drives
// it: no bind. Two stats a name, {1..20} names, and nothing at all for a command that names no plan
const MAX_SHELL_PLANS = 20
type Stamp = { at: number; size: number }
async function stampOf($: any, dir: string | null, n: string): Promise<Stamp | null> {
  const st = dir !== null ? await $.fs.stat(`${dir}/${n}`).catch(() => null) : null
  return st !== null && st.kind === 'file' && st.isLink !== true ? { at: st.mtimeMs, size: st.size } : null
}
const moved = (a: Stamp | null, b: Stamp | null) => a !== null && (b === null || a.at !== b.at || a.size !== b.size)
export async function bindShell($: any, e: any, next: (e: any) => Promise<any>): Promise<any> {
  const command = typeof e.command === 'string' ? e.command : ''
  const names: string[] = e.agentId === undefined && command.includes('.task') ? taskRefs(command).filter((n: string) => SAFE_FILE.test(n) && !ARCHIVE_NAME.test(n)) : []
  if (names.length === 0 || names.length > MAX_SHELL_PLANS) return next(e)
  const held = await boundFile($).catch(() => null)
  if (held !== null) {
    const ran = await next(e)
    // the row shows the boxes the command wrote before the turn ends
    if (names.includes(held)) await measure($).catch(() => null)
    return ran
  }
  const dir = await findTaskDir($).catch(() => null)
  const since: number = await $.clock.now()
  const before = await Promise.all(names.map(n => stampOf($, dir, n)))
  const ran = await next(e)
  try {
    // the first plan of a project: its command makes the .task folder too, maybe below one of a folder above. A folder a cd brought
    // into sight has older plans
    const now = await findTaskDir($)
    const after = await Promise.all(names.map(n => stampOf($, now, n)))
    const wrote = names.filter((_, i) => {
      const [a, b] = [after[i] ?? null, before[i] ?? null]
      return now !== dir ? a !== null && a.at >= since : moved(a, b)
    })
    const [one] = wrote
    if (wrote.length === 1 && one !== undefined && (await freeFor($, one)) && !(await drivenByOther($, one))) await bind($, one)
  } catch {}
  return ran
}

// a chat started in one folder may work on a plan of another project: no write binds it there, but what it wrote is kept, so a press
// of Auto can (pressFree). A command names such a plan in many ways, mostly by a variable (R=C:/x; $R/.task/w.md), so each absolute
// folder in it is tried with each plan it names, and the disk says which one changed while it ran: two stats a pair, {1..MAX_PAIRS}
// pairs, nothing for a command that names no plan or a bound chat. A script that names the plan only inside itself is not seen
const MAX_PAIRS = 40
const MAX_ROOTS = 8
const MAX_COMMAND_SCAN = 100_000
const MAX_FAR_KEYS = 100
// a path to another machine is no root: asking for it would sign in there
const FOLDER = /(?<![\w./\\:$%~}-])(?:[A-Za-z]:[\\/]|\/(?!\/))[^\s"'`;|&<>()$*?,=]*/g
const QUOTED = /(["'])((?:[A-Za-z]:[\\/]|\/(?!\/))[^"'\n]{0,1000})\1/g
const BESIDE = /(?<![\w./\\:$%~}-])((?:(?:\.\.?[\\/])*[\w-][^\s"'`;|&<>()$*?,=:]*|\.\.(?:[\\/]\.\.)*))[\\/]\.task[\\/]/g
// the person's own folder, from where Claude Code keeps the transcript; none under another config folder
const HOME_VAR = /(?<![\w/\\])(?:~|\$HOME|\$\{HOME\}|\$env:USERPROFILE)(?=[\\/])/gi
// a/./b/../c is a/c; null = not a full path of this machine
function fullPath(p: string, drive: boolean): string | null {
  let s = p.replace(/\\+/g, '/')
  if (s.startsWith('//')) return null
  // Git Bash writes C:/x as /c/x
  if (drive) s = s.replace(/^\/([a-z])(?=\/|$)/i, (_, d: string) => `${d.toUpperCase()}:`)
  const head = /^(?:[A-Za-z]:)?\//.exec(s)?.[0]
  if (head === undefined || (drive && head === '/')) return null
  const out: string[] = []
  for (const part of s.slice(head.length).split('/')) {
    if (part === '..') out.pop()
    else if (part !== '' && part !== '.') out.push(part)
  }
  return `${head}${out.join('/')}`
}
function rootsIn(command: string, cwd: string, home: string | null): string[] {
  const drive = /^[A-Za-z]:/.test(cwd)
  const text = home === null ? command : command.replace(HOME_VAR, () => home.split('\\').join('/'))
  const said = [...[...text.matchAll(QUOTED)].map(m => m[2] ?? ''), ...[...text.matchAll(FOLDER)].map(m => m[0]), ...[...text.matchAll(BESIDE)].map(m => `${cwd}/${m[1]}/.task`)]
  // a path that spells .task out goes first, then the folders a variable or an option names, the current one last
  const plain = said.map(p => p.replace(/\\+/g, '/'))
  const [near, rest] = [plain.filter(p => /\/\.task(?:\/|$)/.test(p)), plain.filter(p => !/\/\.task(?:\/|$)/.test(p))]
  const roots = new Map<string, string>()
  for (const p of [...near, ...rest, cwd]) {
    const full = fullPath(p.replace(/\/\.task(?:\/.*)?$/, '/'), drive)?.replace(/\/$/, '')
    if (full !== undefined && full !== '' && full.length <= 1_000 && !roots.has(normPath(full))) roots.set(normPath(full), full)
    if (roots.size >= MAX_ROOTS) break
  }
  return [...roots.values()]
}
async function farPairs($: any, e: any): Promise<FarPlan[]> {
  const cwd: string = await $.session.cwd()
  const good = (n: string) => SAFE_FILE.test(n) && !ARCHIVE_NAME.test(n)
  let pairs: FarPlan[] = []
  if (typeof e.file_path === 'string') {
    const m = TASK_PATH.exec(e.file_path)
    const dir = m !== null ? fullPath(m[1] ?? '', /^[A-Za-z]:/.test(cwd)) : null
    if (dir !== null && good(m?.[2] ?? '')) pairs = [{ dir, file: m![2]! }]
  } else if (typeof e.command === 'string' && e.command.includes('.task')) {
    const command: string = e.command.slice(0, MAX_COMMAND_SCAN)
    const names = taskRefs(command).filter(good)
    if (names.length === 0 || names.length > MAX_SHELL_PLANS) return []
    const log: unknown = (await $.session.info()).transcriptPath
    const home = typeof log === 'string' ? (/^(.+)[\\/]\.claude[\\/]projects[\\/]/.exec(log)?.[1] ?? null) : null
    pairs = rootsIn(command, cwd, home).flatMap(root => names.map(file => ({ dir: `${root}/.task`, file })))
  }
  if (pairs.length === 0) return []
  const own = await findTaskDir($)
  return pairs.filter(p => own === null || !samePath(own, p.dir)).slice(0, MAX_PAIRS)
}
export async function watchFar($: any, e: any, next: (e: any) => Promise<any>): Promise<any> {
  const free = e.agentId === undefined && (await boundFile($).catch(() => '')) === null
  const pairs = free ? await farPairs($, e).catch(() => []) : []
  if (pairs.length === 0) return next(e)
  const before = await Promise.all(pairs.map(p => stampOf($, p.dir, p.file)))
  const ran = await next(e)
  try {
    const after = await Promise.all(pairs.map(p => stampOf($, p.dir, p.file)))
    const wrote = pairs.filter((_, i) => moved(after[i] ?? null, before[i] ?? null))
    // the call itself may have bound the chat to a plan of its own project
    if (wrote.length === 0 || (await boundFile($)) !== null) return ran
    const plans: FarPlan[] = []
    for (const p of wrote) if (await isTaskDir($, p.dir)) plans.push(p)
    if (plans.length === 0) return ran
    const key = wroteKey(await $.session.id())
    const same = (a: FarPlan, b: FarPlan) => a.file === b.file && samePath(a.dir, b.dir)
    const kept = saneFar(await $.store.get(key)).filter(k => !plans.some(p => same(p, k)))
    await $.store.set(key, { at: await $.clock.now(), plans: [...kept, ...plans].slice(-MAX_FAR) })
    await prune($, 'wrote:', atOf, MAX_FAR_KEYS, MAX_FAR_KEYS - 20)
  } catch {}
  return ran
}

// a .task file a bound chat's Write creates takes the bound plan's code, in the content the Write writes: the line is there
// before the model's next Edit, and no write behind the tool's back makes that Edit read the file again. Only a new file
// in this folder's .task; content bounded in UTF-16 units by MAX_BYTES, as a read is
export async function inherit($: any, e: any): Promise<any> {
  try {
    const m = typeof e.file_path === 'string' ? TASK_PATH.exec(e.file_path) : null
    const file = m?.[2]
    if (!m || file === undefined || !SAFE_FILE.test(file) || ARCHIVE_NAME.test(file)) return e
    if (typeof e.content !== 'string' || e.content.length >= MAX_BYTES) return e
    const held = await boundFile($)
    // a plan named the new way has its name alone, no code of the plan it was split off
    if (held === null || held === file || isNewName(file)) return e
    const dir = await findTaskDir($)
    if (dir === null || !samePath(dir, m[1] ?? '')) return e
    if ((await $.fs.stat(`${dir}/${file}`).catch(() => null)) !== null) return e
    const c = await fileCode($, dir, held)
    const content = c === null || c.code === null ? null : inheritedCode(e.content, c.code)
    return content === null ? e : { ...e, content }
  } catch {
    return e
  }
}
// the project's last code index, {0..961}: one store read; only when the store has none (the project's first plan, a lost store) the
// codes of the whole folder, read by a program of its own: every plan is asked, not the 20 changed last, and no listing by $.fs is
// waited for (7 to 26 s for 1,857 entries on a machine at 100 % CPU). null = not known now: a guess could give one code to two plans
const CODES_TIMEOUT_MS = 10_000
// 961 codes of 5 characters each
const MAX_CODES_CHARS = 10_000
async function codeTop($: any, dir: string): Promise<number | null> {
  const held = await $.store.get(`codeSeq:${normPath(dir)}`)
  if (Number.isInteger(held) && held >= 0 && held <= CODE_COUNT) return held
  try {
    const r = await $.process.run(['node', `${$.plugin.root}/scripts/top-code.mjs`, '--dir', dir], { timeoutMs: CODES_TIMEOUT_MS })
    if (r.exitCode !== 0 || typeof r.stdout !== 'string' || r.stdout.length > MAX_CODES_CHARS) return null
    const codes: unknown = JSON.parse(r.stdout)
    if (!Array.isArray(codes)) return null
    let top = 0
    for (const c of codes) {
      const n = typeof c === 'string' ? codeIndex(c) : null
      if (n === null) return null
      top = Math.max(top, n)
    }
    return top
  } catch {
    return null
  }
}
// the file's code, its Code: line written once; a line out of its bounds is the person's to fix: nothing of it is read into the
// title and nothing is written over it, the title goes on with the stem alone and the chat's start says so (a chat with no title
// took the app's name after a clear, and the person could not tell it from the others);
// past the 961st code there is none: the title goes on with the stem alone and the person hears so once a day
async function fileCode($: any, dir: string, file: string): Promise<{ code: string | null } | null> {
  const p = `${dir}/${file}`
  const st = await $.fs.stat(p).catch(() => null)
  if (st === null || st.isLink === true || st.size >= MAX_BYTES) return null
  const text: string = await $.fs.read(p)
  const has = planCode(text)
  if (has !== null && 'bad' in has) {
    await Promise.resolve($.ui.toast(`taskpass: the Code: or ID: line of ${SAFE_FILE.test(file) ? file : 'the bound file'} is out of bounds, so the title carries the file name alone. Delete the line and taskpass writes a code`)).catch(() => {})
    return { code: null }
  }
  if (has !== null) return has
  const top = await codeTop($, dir)
  // the title goes on with the stem alone, the next chat of the file asks again
  if (top === null) return { code: null }
  const n = top + 1
  const code = codeAt(n)
  if (code === null) {
    const key = `codeOut:${normPath(dir)}`
    const day = utcDay(await $.clock.now())
    if ((await $.store.get(key)) !== day) {
      await $.store.set(key, day)
      await Promise.resolve($.ui.toast(`taskpass: all ${CODE_COUNT} plan codes of this project are used, titles carry the file name alone`)).catch(() => {})
    }
    return { code: null }
  }
  const out = withCode(text, code)
  if (out === null) return null
  await $.store.set(`codeSeq:${normPath(dir)}`, n)
  await $.fs.write(p, out)
  return { code }
}
// the title of this chat, once per chat: a second prompt or a failed attempt counts nothing again. The claim is one
// compare-and-set, so two binds of one turn (a typed prompt and its goal) count one chat
export async function chatTitle($: any, file: string): Promise<string | null> {
  const startedAt: number = (await $.session.usage()).startedAt
  let mine = false
  await update($, titled, (v: unknown) => {
    mine = v !== startedAt
    return startedAt
  })
  if (!mine) return null
  // the title carried over a /clear names this plan already
  const own = await read($, ownTitle)
  if (own?.at === startedAt && (await titledFile($, own.title)) === file) return null
  return newTitle($, file)
}
// a title for this chat on the file: a new plan's own name, an old one's code and stem, and the chat counted as the file's next one
async function newTitle($: any, file: string): Promise<string | null> {
  const dir = await findTaskDir($)
  if (dir === null) return null
  const c = isNewName(file) ? { code: null } : await fileCode($, dir, file)
  if (c === null) return null
  const key = `chatCount:${normPath(dir)}#${file}`
  const n = Math.min(saneCount(await $.store.get(key), MAX_CHATS) + 1, MAX_CHATS)
  const title = titleOf(c.code, file, n)
  if (title === null) return null
  await $.store.set(key, n)
  return title
}

// a title the chat already carries, a person's above all, is the chat's: the claim chatTitle makes is taken for it
// taskpass's own title, back on a prompt or a resume, is no person's: it keeps what is due. A /clear leaves the title on the chat
// and drops these atoms (2.1.358), so in a chat with no claim yet a title the store knows as given by taskpass is its own too.
// true = taskpass's own
export async function keepTitle($: any, title?: string): Promise<boolean> {
  const startedAt: number = (await $.session.usage()).startedAt
  const own = await read($, ownTitle)
  if (title !== undefined && own?.at === startedAt && own.title === title) return true
  const claimed = (await read($, titled)) === startedAt
  if (!claimed && title !== undefined && title.length <= MAX_TITLE_CHARS && SANE_TITLE.test(title) && (await titledFile($, title)) !== null) {
    await markOwn($, title)
    return true
  }
  if (!claimed) await update($, titled, () => startedAt)
  await takeDue($)
  if (own !== null) await update($, ownTitle, () => null)
  return false
}
