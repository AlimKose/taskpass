// Which chat drives which plan file: the bond, the lease and the title that follows them.
import { atom, read, update } from 'claude-code'
import type { Atom } from 'claude-code'

import type { Bond, TitleDue } from '../types'
import { TAG } from './legacy.mjs'
import { boundFile, findTaskDir, homeDir, MAX_BYTES, measure, nearestTaskDir } from './place.ts'
import { bondKey, HANDOVER_TTL_MS, handoverKey, KEEP_BONDS, MAX_BONDS, prune, saneBond, saneCount, saneHandover, thrice } from './store.ts'
import { ARCHIVE_NAME, isUint, normPath, SAFE_FILE, samePath, utcDay } from './text.ts'
import { CODE_COUNT, codeAt, codeIndex, inheritedCode, MAX_CHATS, MAX_TITLE_CHARS, planCode, SANE_TITLE, titleOf, withCode } from './title.ts'

const titled = atom({ plugin: 'taskpass', key: 'titled' } as const, null)
// the title a bind made where no command may run (a tool call, a turn end): written from the next event that holds no turn
const titleDue: Atom<TitleDue | null> = atom({ plugin: 'taskpass', key: 'titleDue' } as const, null)
// the title taskpass itself put on the chat started at `at`: only that one follows the chat's own handoff-write move
const ownTitle: Atom<TitleDue | null> = atom({ plugin: 'taskpass', key: 'ownTitle' } as const, null)
// one `.task/<file>.md` in a text is the chat's file; two or more name no single piece of work. taskpass's own label for a line
// saved to another file also names the file the old chat stays on: that one is the old chat's, so a pasted label names one
// a dot that ends the sentence is no part of the name; .md.bak still is one
const TASK_REF = /\.task[\\/]([A-Za-z0-9._-]{1,80}\.md)(?![A-Za-z0-9_-]|\.[A-Za-z0-9._-])/g
const STAYS_ON = /this chat stays on \.task[\\/][A-Za-z0-9._-]{1,80}\.md(?![A-Za-z0-9._-])/g
export function namedFile(text: string): string | null {
  const names = new Set([...text.replace(STAYS_ON, '').matchAll(TASK_REF)].map(m => m[1] ?? ''))
  const [one] = names
  return names.size === 1 && one !== undefined && SAFE_FILE.test(one) && !ARCHIVE_NAME.test(one) ? one : null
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
export async function claimLease($: any, file: string): Promise<Lease | null> {
  try {
    const dir = await findTaskDir($)
    if (dir === null) return null
    const key = leaseKey(dir, file)
    const sid: string = await $.session.id()
    const now: number = await $.clock.now()
    const held: any = await thrice(() => $.store.get(key, { isVersioned: true }))
    noCas = !Number.isInteger(held?.version)
    if (noCas) return null
    const l = saneLease(held?.value)
    const mine = l !== null && l.session === sid
    if (l !== null && !mine && liveLease(l, now)) return null
    // a lease this chat freed for its hand-over stays free for the chat that takes it, while the record is young
    if (mine && l.at === 0) {
      const h = saneHandover(await $.store.get(handoverKey(await homeDir($), file)).catch(() => null))
      if (h !== null && now - h.at <= HANDOVER_TTL_MS) return null
    }
    // a value taskpass cannot read is taken over above its token, if it has one: the token never goes back
    const raw = (held?.value as { token?: unknown } | undefined)?.token
    const old = l?.token ?? (isUint(raw, MAX_LEASE_TOKEN) ? (raw as number) : 0)
    const title = await ownTitleNow($).catch(() => null)
    const next: Lease = { session: sid, token: mine ? old : Math.min(old + 1, MAX_LEASE_TOKEN), at: now, ...(title !== null ? { title } : {}) }
    const r: any = await thrice(() => $.store.set(key, next, { ifVersion: held.version }))
    if (r?.isSet !== true) return null
    if (l === null) await pruneLeases($, now).catch(() => {})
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
// another chat holds the file's lease and it is live; a read that fails counts as driven, so nothing is saved on it
export async function drivenByOther($: any, file: string): Promise<boolean> {
  try {
    const dir = await findTaskDir($)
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
// taken when free; held by another chat, the bond stands and the chat drives nothing. A move frees the old one
export async function bind($: any, file: string, title = true): Promise<void> {
  const was = await boundFile($).catch(() => null)
  const dir = await nearestTaskDir($)
  const b: Bond = { file, at: await $.clock.now(), ...(dir !== null ? { dir } : {}), home: await homeDir($) }
  await $.store.set(bondKey(await $.session.id()), b)
  await prune($, 'bond:', v => saneBond(v)?.at ?? 0)
  if (was !== null && was !== file) await releaseLease($, was)
  await claimLease($, file)
  await measure($)
  if (title) await retitle($, file).catch(() => {})
}
// a bind with no prompt after it still gets its title: made here, written by putTitle at this turn's end, or by the next prompt
// if no turn end came
async function retitle($: any, file: string): Promise<void> {
  const title = await chatTitle($, file)
  if (title === null) return
  const at: number = (await $.session.usage()).startedAt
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
export async function putTitle($: any): Promise<void> {
  const title = await takeDue($)
  if (title === null) return
  await markOwn($, title)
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
// an unbound chat takes the one file a prompt or a goal names; a bound one keeps its file
export async function bindNamed($: any, text: string, title = true): Promise<void> {
  try {
    const file = namedFile(text)
    if (file !== null && (await boundFile($)) === null) await bind($, file, title)
  } catch {}
}
// the file this chat's own handoff-write call writes is its file, a move included
export const HANDOFF_WRITE = new RegExp(`(?:${TAG})-write\\.mjs["']?\\s+(?:[^\\s"']*[\\\\/])?\\.task[\\\\/]([A-Za-z0-9._-]{1,80}\\.md)(?![A-Za-z0-9._-])`)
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
const TASK_PATH = /^(.*[\\/]\.task)[\\/]([^\\/]+\.md)$/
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
    if ((await boundFile($)) !== null) return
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
export async function bindShell($: any, e: any, next: (e: any) => Promise<any>): Promise<any> {
  const command = typeof e.command === 'string' ? e.command : ''
  const names = e.agentId === undefined && command.includes('.task') ? [...new Set<string>([...command.matchAll(TASK_REF)].map(m => m[1] ?? ''))].filter(n => SAFE_FILE.test(n) && !ARCHIVE_NAME.test(n)) : []
  if (names.length === 0 || names.length > MAX_SHELL_PLANS) return next(e)
  const held = await boundFile($).catch(() => null)
  if (held !== null) {
    const ran = await next(e)
    // the row shows the boxes the command wrote before the turn ends
    if (names.includes(held)) await measure($).catch(() => null)
    return ran
  }
  const stamp = async (dir: string | null, n: string): Promise<{ at: number; size: number } | null> => {
    const st = dir !== null ? await $.fs.stat(`${dir}/${n}`).catch(() => null) : null
    return st !== null && st.kind === 'file' && st.isLink !== true ? { at: st.mtimeMs, size: st.size } : null
  }
  const dir = await findTaskDir($).catch(() => null)
  const since: number = await $.clock.now()
  const before = await Promise.all(names.map(n => stamp(dir, n)))
  const ran = await next(e)
  try {
    // the first plan of a project: its command makes the .task folder too, maybe below one of a folder above. A folder a cd brought
    // into sight has older plans
    const now = await findTaskDir($)
    const after = await Promise.all(names.map(n => stamp(now, n)))
    const wrote = names.filter((_, i) => {
      const [a, b] = [after[i] ?? null, before[i] ?? null]
      return a !== null && (now !== dir ? a.at >= since : b === null || a.at !== b.at || a.size !== b.size)
    })
    const [one] = wrote
    if (wrote.length === 1 && one !== undefined && (await boundFile($)) === null && !(await drivenByOther($, one))) await bind($, one)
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
    if (held === null || held === file) return e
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
// the file's code, its Code: line written once; a line out of its bounds is the person's to fix and names no chat;
// past the 961st code there is none: the title goes on with the stem alone and the person hears so once a day
async function fileCode($: any, dir: string, file: string): Promise<{ code: string | null } | null> {
  const p = `${dir}/${file}`
  const st = await $.fs.stat(p).catch(() => null)
  if (st === null || st.isLink === true || st.size >= MAX_BYTES) return null
  const text: string = await $.fs.read(p)
  const has = planCode(text)
  if (has !== null && 'bad' in has) {
    await Promise.resolve($.ui.toast(`taskpass: the Code: or ID: line of ${SAFE_FILE.test(file) ? file : 'the bound file'} is out of bounds, no title`)).catch(() => {})
    return null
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
  return newTitle($, file)
}
// a title for this chat on the file: its code, and the chat counted as the file's next one
async function newTitle($: any, file: string): Promise<string | null> {
  const dir = await findTaskDir($)
  if (dir === null) return null
  const c = await fileCode($, dir, file)
  if (c === null) return null
  const key = `chatCount:${normPath(dir)}#${file}`
  const n = Math.min(saneCount(await $.store.get(key), MAX_CHATS) + 1, MAX_CHATS)
  const title = titleOf(c.code, file, n)
  if (title === null) return null
  await $.store.set(key, n)
  return title
}

// a title the chat already carries, a person's above all, is the chat's: the claim chatTitle makes is taken for it
// taskpass's own title, back on a prompt or a resume, is no person's: it keeps what is due
export async function keepTitle($: any, title?: string): Promise<void> {
  const startedAt: number = (await $.session.usage()).startedAt
  const own = await read($, ownTitle)
  if (title !== undefined && own?.at === startedAt && own.title === title) return
  if ((await read($, titled)) !== startedAt) await update($, titled, () => startedAt)
  await takeDue($)
  if (own !== null) await update($, ownTitle, () => null)
}
