// What a script lets in, checked in one place: hook input, folders, session ids, plan files, the plugin store, the state folder.
// Everything here answers with a checked value or with nothing; no function throws on bad input.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { storeDir } from './store-dir.mjs'

// Windows looks for a program in the working folder before PATH, and that folder is a project someone may have cloned: a git.exe
// in it would run. With this set it does not (NeedCurrentDirectoryForExePathW; Node goes by it, measured on 24.24.0)
process.env.NoDefaultCurrentDirectoryInExePath = '1'

// one hook's JSON {1..16 MB}: a prompt or an answer is far under it
const MAX_INPUT_BYTES = 16 * 1024 * 1024
const MAX_PATH_CHARS = 1024
export const MAX_PLAN_BYTES = 2_000_000
const STORE_MAX_BYTES = 20_000_000
const MAX_STORES = 3
const STORE_FILE = /^taskpass_[A-Za-z0-9._-]{1,120}\.json$/
const SAFE_SESSION = /^[A-Za-z0-9_-]{1,64}$/
const CONTROL = /[\u0000-\u001f\u007f]/

// stdin up to max bytes, null past it
function readStdin(max) {
  const parts = []
  let n = 0
  for (;;) {
    const buf = Buffer.allocUnsafe(65_536)
    let got = 0
    try {
      got = fs.readSync(0, buf, 0, buf.length, null)
    } catch (e) {
      // a closed pipe reads as an error on Windows
      if (e.code === 'EOF') break
      if (e.code === 'EAGAIN') {
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5)
        continue
      }
      throw e
    }
    if (got === 0) break
    n += got
    if (n > max) return null
    parts.push(buf.subarray(0, got))
  }
  return Buffer.concat(parts)
}

// the hook's input as an object, {} for anything else
export function readInput() {
  try {
    const raw = readStdin(MAX_INPUT_BYTES)
    const j = raw === null ? null : JSON.parse(raw.toString('utf8'))
    return j !== null && typeof j === 'object' && !Array.isArray(j) ? j : {}
  } catch {
    return {}
  }
}

export const folderOf = (v) => (typeof v === 'string' && v.length <= MAX_PATH_CHARS && !CONTROL.test(v) && path.isAbsolute(v) ? v : process.cwd())
export const sessionOf = (v) => (typeof v === 'string' && SAFE_SESSION.test(v) ? v : '')

// a git call that only reads: the repo's own config can name programs (a file monitor, a signature check), none of them starts
export function readGit(cwd, args, timeout = 3000) {
  return execFileSync('git', ['-c', 'core.fsmonitor=false', '-c', 'log.showSignature=false', ...args], {
    cwd,
    encoding: 'utf8',
    timeout,
    stdio: ['ignore', 'pipe', 'ignore'],
    windowsHide: true,
  }).trim()
}

// A `cd` inside the session moves the hook's cwd into a subfolder, which may hold a stray .task/ with an older block. The
// work's .task lives at the repo root: resolve it first.
export function repoRoot(dir) {
  try {
    return readGit(dir, ['rev-parse', '--show-toplevel']) || dir
  } catch {
    return dir
  }
}

// a cloned repo may carry links: a .task folder or a plan that is one leads out of the project, so neither is followed
export const isLink = (p) => fs.lstatSync(p, { throwIfNoEntry: false })?.isSymbolicLink() === true
export function taskDir(root) {
  try {
    const dir = path.join(root, '.task')
    return fs.lstatSync(dir).isDirectory() ? dir : null
  } catch {
    return null
  }
}
// the stat of a plan that is a plain file of MAX_PLAN_BYTES at most, else null
export function planStat(p) {
  try {
    const st = fs.lstatSync(p)
    return st.isFile() && st.size <= MAX_PLAN_BYTES ? st : null
  } catch {
    return null
  }
}

// the project of the plan `file` that a press of Auto bound this chat to in another project than the one it started in (Bond.other,
// types/index.d.ts), or null
export function otherRoot(all, sid, file) {
  if (sid === '') return null
  for (const s of all) {
    const b = s[`bond:${sid}`]
    if (b === null || typeof b !== 'object' || b.other !== true || b.file !== file) continue
    if (typeof b.dir === 'string' && b.dir.length <= MAX_PATH_CHARS && !CONTROL.test(b.dir) && path.isAbsolute(b.dir) && path.basename(b.dir) === '.task') return path.dirname(b.dir)
  }
  return null
}

// the plugin store's files as objects, {0..3} of them; an unreadable one is left out
export function stores() {
  const out = []
  try {
    const dir = storeDir()
    for (const f of fs.readdirSync(dir).filter((x) => STORE_FILE.test(x)).slice(0, MAX_STORES)) {
      try {
        const p = path.join(dir, f)
        if (fs.statSync(p).size > STORE_MAX_BYTES) continue
        const s = JSON.parse(fs.readFileSync(p, 'utf8'))
        if (s !== null && typeof s === 'object') out.push(s)
      } catch {}
    }
  } catch {}
  return out
}

// where the scripts keep their small per-session files. The temp folder is shared by every user on Linux: the name carries the
// user, the folder is theirs alone, and one that is a link, someone else's or open to others is not used (null)
export function stateDir(make = false) {
  try {
    const uid = process.getuid?.()
    const dir = path.join(os.tmpdir(), uid === undefined ? 'taskpass-state' : `taskpass-state-${uid}`)
    if (make) fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
    const st = fs.lstatSync(dir)
    if (!st.isDirectory() || (uid !== undefined && (st.uid !== uid || (st.mode & 0o077) !== 0))) return null
    return dir
  } catch {
    return null
  }
}
