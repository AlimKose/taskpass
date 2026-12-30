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
// nothing when its rules are in place. It runs at a chat's start and at a turn end once each 10 min: an extension update lands
// beside the old one while VS Code is open, and is patched before the restart that loads it. Never awaited
const FONT_EVERY_MS = 600_000
// at session.start the surface is not attached yet (2.1.357: an empty list, vscode within 0.5 s), so an empty list is asked again
const SURFACE_WAITS_MS = [500, 1_500, 4_000, 10_000]
const fontRun: Atom<{ at: number; told: string | null }> = atom({ plugin: 'taskpass', key: 'fontRun' } as const, { at: 0, told: null })
export async function patchFont($: any, tries = 0): Promise<void> {
  const on: string[] = await $.session.surfaces().catch(() => [])
  const wait = SURFACE_WAITS_MS[tries]
  if (on.length === 0 && wait !== undefined) {
    $.clock.after(wait, () => void patchFont($, tries + 1).catch(() => {}))
    return
  }
  if (!on.includes('vscode')) return
  const now: number = await $.clock.now()
  const last = await read($, fontRun)
  if (now - last.at < FONT_EVERY_MS) return
  await update($, fontRun, v => ({ ...v, at: now }))
  const r = await $.process.run(['node', `${String($.plugin.root).split('\\').join('/')}/patch-font.mjs`], { timeoutMs: 10_000 }).catch(() => null)
  const said =
    r === null || r.exitCode !== 0
      ? `taskpass: the font patch did not run: ${r === null ? 'node could not start it' : oneLine(r.stderr)}`
      : /: patched$/m.test(r.stdout)
        ? 'taskpass: the font patch is written; Developer: Reload Window shows it'
        : null
  // a failure that stays is told once, not each 10 min
  if (said !== null && said !== last.told) await $.ui.toast(said)
  await update($, fontRun, v => ({ ...v, told: said }))
}

// The board's address is a bookmark, so a session brings its helper back after a restart of Windows. The launcher starts nothing for a
// person who never opened the board. Never awaited, and a failure is not told: who opens the board next sees it, and board.cmd says why
export async function wakeBoard($: any): Promise<void> {
  if ((await notWindows($)) !== null) return
  await $.process.run(['node', `${String($.plugin.root).split('\\').join('/')}/board/board.mjs`, '--again'], { timeoutMs: 20_000 })
}

// /taskpass board, typed by the person: what board.cmd does. A tab that has no key yet gets it this way. What went wrong is told in the
// launcher's own words, the line of its stack that names the error. A first start and an older helper to end take seconds
const OPEN_MS = 60_000
export async function openBoard($: any): Promise<void> {
  const where = await notWindows($)
  if (where !== null) return void $.ui.toast(`taskpass: the board works on Windows only, and this is ${where}`)
  const r = await $.process.run(['node', `${String($.plugin.root).split('\\').join('/')}/board/board.mjs`, '--open'], { timeoutMs: OPEN_MS }).catch(() => null)
  if (r !== null && r.exitCode === 0) return void $.ui.toast('taskpass: the board opens in your browser, http://localhost:4747/')
  const why = r === null ? 'node could not start it' : oneLine(/^\w*Error(?: \[\w+\])?: (.+)$/m.exec(r.stderr)?.[1] ?? r.stderr)
  $.ui.toast(`taskpass: the board did not open: ${why || 'it gave no reason'}`)
}

const CHAT_URL = 'vscode://anthropic.claude-code/open'

// argv with no shell string, and cmd gets one of three URL forms: a bare one, a prompt of {1..200} characters of a plan name's
// alphabet, a window number {1..9999}. Anything else is no URL and opens nothing. The middle dot goes as it is: as
// %C2%B7 it would hand cmd % signs, which cmd reads as a variable
const PROMPT_RE = /^[A-Za-z0-9._\u00b7/ -]{1,200}$/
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
