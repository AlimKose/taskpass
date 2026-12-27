// Which VS Code window has which project open, from VS Code's own logs. Read only.
// A vscode:// link goes to the window used last, and a chat opens only in its own project's window; `windowId=N` picks the window.
// N is the number of the log folder windowN. VS Code matches it as the start of a number (URLHandlerRouter, 1.150.0), so 1 also
// reaches 16: a window with such a neighbour gets no number.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { keyOf } from './chats.mjs'

// Each link pressed leaves a run folder with no window in it, so many of those may come before the live run.
// bounds: the newest {1..2,000} run folders, {1..100} windows, a log {1 B..16 MB}
const MAX_LOG = 16 * 1024 * 1024
const read = p => { if (fs.statSync(p).size > MAX_LOG) throw new Error('too big'); return fs.readFileSync(p, 'utf8') }
const lives = pid => { try { process.kill(pid, 0); return true } catch (e) { return e.code === 'EPERM' } }

// code: VS Code's data folder. Gives project folder -> window number
export function readWindows(code, alive = lives) {
  const out = new Map()
  if (typeof code !== 'string') return out
  const logs = path.join(code, 'logs')
  let runs = []
  try { runs = fs.readdirSync(logs).filter(d => /^\d{8}T\d{6}$/.test(d)).sort().reverse().slice(0, 2_000) } catch { return out }
  for (const run of runs) {
    const open = []
    for (const d of fs.readdirSync(path.join(logs, run)).filter(x => /^window[1-9]\d{0,3}$/.test(x)).slice(0, 100)) {
      try {
        const dir = path.join(logs, run, d)
        const pid = [...read(path.join(dir, 'renderer.log')).matchAll(/Started local extension host with pid (\d{1,10})\./g)].at(-1)?.[1]
        if (pid === undefined || !alive(Number(pid))) continue
        const w = { n: Number(d.slice(6)), key: null }
        open.push(w)
        const hash = [...read(path.join(dir, 'exthost', 'exthost.log')).matchAll(/workspaceStorage[\\/]([0-9a-f]{32})/g)].at(-1)?.[1]
        const { folder } = JSON.parse(read(path.join(code, 'User', 'workspaceStorage', hash, 'workspace.json')))
        w.key = keyOf(fileURLToPath(folder))
      } catch {}
    }
    if (open.length === 0) continue
    for (const w of open) if (w.key !== null && !open.some(o => o !== w && String(o.n).startsWith(String(w.n)))) out.set(w.key, w.n)
    return out
  }
  return out
}
