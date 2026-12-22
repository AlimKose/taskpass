// What needs Windows or VS Code: which window this chat sits in, opening a chat tab in it, and the optional font patch.
import { atom, read, update } from 'claude-code'
import type { Atom } from 'claude-code'

import { oneLine } from './text.ts'

// the system the engine runs on, as $.session.info() names it; null = it did not say, and nothing is turned off for that. The
// sound and a new tab go through PowerShell and cmd, so any system but Windows has neither, and says so
const os: Atom<string | null> = atom({ plugin: 'taskpass', key: 'os' } as const, null)
const OS_NAME: Record<string, string> = { macos: 'macOS', linux: 'Linux', wsl: 'WSL' }
export async function loadPlatform($: any): Promise<void> {
  let name: string | null = null
  try {
    const p = (await $.session.info()).platform
    name = typeof p === 'string' ? p : null
  } catch {}
  await update($, os, () => name)
}
// null on Windows, else the name of the system that has no PowerShell to play or open with
export async function notWindows($: any): Promise<string | null> {
  const name = await read($, os)
  return name === null || name === 'windows' ? null : (OS_NAME[name] ?? 'this system')
}

// the font_patch option: it edits the VS Code extension's own files, so it is off until the person turns it on. The script writes
// nothing when its rules are in place; one node start a session, not awaited
export async function patchFont($: any): Promise<void> {
  if (!(await $.session.surfaces().catch(() => [])).includes('vscode')) return
  const r = await $.process.run(['node', `${String($.plugin.root).split('\\').join('/')}/patch-font.mjs`], { timeoutMs: 10_000 }).catch(() => null)
  if (r === null || r.exitCode !== 0) await $.ui.toast(`taskpass: the font patch did not run: ${r === null ? 'node could not start it' : oneLine(r.stderr)}`)
}

const CHAT_URL = 'vscode://anthropic.claude-code/open'

// argv with no shell string, and cmd gets one of three URL forms: a bare one, a prompt of {1..200} characters of a plan name's
// alphabet, a window number {1..9999}. Anything else is no URL and opens nothing.
const PROMPT_RE = /^[A-Za-z0-9._/ -]{1,200}$/
export function chatUrl(prefill: string | null, windowId: number | null): string | null {
  if (prefill !== null) return PROMPT_RE.test(prefill) ? `${CHAT_URL}?prompt=${prefill.split(' ').join('+')}` : null
  if (windowId !== null) return WINDOW_RE.test(String(windowId)) ? `${CHAT_URL}?windowId=${windowId}` : null
  return CHAT_URL
}
// This process inherits ELECTRON_RUN_AS_NODE=1 from the extension host, under which the Code.exe that `start` launches
// runs as plain Node and exits 0 with no tab: cmd clears it first. `=&` is one argument so no space lands in its value.
export async function openChat($: any, prefill: string | null, windowId: number | null = null): Promise<boolean> {
  if ((await notWindows($)) !== null) return false
  const url = chatUrl(prefill, windowId)
  if (url === null) return false
  try {
    return (await $.process.run(['cmd', '/c', 'set', 'ELECTRON_RUN_AS_NODE=&', 'start', '', url], { timeoutMs: 5_000 })).exitCode === 0
  } catch {
    return false
  }
}

// A vscode:// URL lands in the focused window, for Auto that is any repo. ?windowId=N routes it to one window
// (URLHandlerRouter, VS Code 1.144). N is read, not guessed: the engine's parent is its extension host and windowN/renderer.log
// records that pid. The script is constant, no input of any kind reaches it. Line 2 lists the open windows of the same VS Code
// run: a window whose last extension host pid is a live Code.exe. The router matches new RegExp('window:' + id) unanchored and
// takes the first connection (VS Code 1.150.0 and 1.151.1 mainImpl.js URLHandlerRouter), so windowId=1 also matches window:16
const WINDOW_ID_SCRIPT = `
$p = Get-CimInstance Win32_Process -Filter "ProcessId=$PID"
for ($i = 0; $i -lt 6 -and $p -and $p.Name -ne 'Code.exe'; $i++) { $p = Get-CimInstance Win32_Process -Filter "ProcessId=$($p.ParentProcessId)" }
if (-not $p -or $p.Name -ne 'Code.exe') { exit 1 }
$hit = Get-ChildItem "$env:APPDATA/Code/logs/*/window*/renderer.log" | Sort-Object LastWriteTime -Descending | Select-String -SimpleMatch "Started local extension host with pid $($p.ProcessId)." -List | Select-Object -First 1
if (-not $hit) { exit 1 }
$dir = Split-Path $hit.Path
(Split-Path $dir -Leaf).Substring(6)
$alive = @(Get-CimInstance Win32_Process -Filter "Name='Code.exe'" | ForEach-Object { $_.ProcessId })
$live = foreach ($f in Get-ChildItem "$(Split-Path $dir)/window*/renderer.log") {
  $m = Select-String -LiteralPath $f.FullName -SimpleMatch 'Started local extension host with pid' | Select-Object -Last 1
  if ($m -and $m.Line -match 'pid ([0-9]+)[.]' -and $alive -contains [int]$Matches[1]) { $f.Directory.Name.Substring(6) }
}
$live -join ' '
`
// bounds {1..9999}: a window number, nothing else reaches the URL; the open windows {0..100} of the same bounds, others dropped.
// clash: an open window whose number starts with this one's, the router may send this window's URL there
type ThisWindow = { id: number; clash: number | null }
const WINDOW_RE = /^[1-9][0-9]{0,3}$/
export async function thisWindow($: any): Promise<ThisWindow | null> {
  if ((await notWindows($)) !== null) return null
  const r = await $.process.run(['powershell', '-NoProfile', '-NonInteractive', '-Command', WINDOW_ID_SCRIPT], { timeoutMs: 10_000 }).catch(() => null)
  if (r === null || r.exitCode !== 0) return null
  const [first = '', second = ''] = String(r.stdout).split(/\r?\n/).map((x: string) => x.trim())
  if (!WINDOW_RE.test(first)) return null
  const other = second.split(' ').slice(0, 100).find(x => WINDOW_RE.test(x) && x !== first && x.startsWith(first))
  return { id: Number(first), clash: other === undefined ? null : Number(other) }
}
