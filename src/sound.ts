// The turn-end sound: its setting, its tones and when it plays.
import { atom, read, update } from 'claude-code'
import type { Atom } from 'claude-code'

import type { SoundCfg, Tone } from '../types'
import { notWindows } from './platform.ts'

// the turn-end sound: one global value, not per chat or project, and not tied to the mode. Default: off, Soft glass picked. A
// value out of bounds counts as none
const SOUND_KEY = 'sound'
export const SOUND_DEFAULTS: SoundCfg = { on: false, tone: 'glass' }
const soundCfg: Atom<SoundCfg> = atom({ plugin: 'taskpass', key: 'sound' } as const, SOUND_DEFAULTS)
// the last turn was started by taskpass itself (Auto's continue or accept, a hand-over's seed): its end plays no sound, the
// person is not waiting for it, unless it ends on a question for them. Set before taskpass's $.prompt.submit (that call skips the prompt.submit hook), cleared by a
// person's prompt and taken at the turn end. lastBeep: when a sound last started, so a Stop and a Notification that land
// together play once
const botTurn: Atom<boolean> = atom({ plugin: 'taskpass', key: 'botTurn' } as const, false)
// the alarm clock on the row: it rings from a turn end or a wait the person is needed for until a press on its ×, the person's next
// prompt or a tool that runs after that wait; taskpass's own turns raise none, but for one that ends on a question for the person
const ringing: Atom<boolean> = atom({ plugin: 'taskpass', key: 'ringing' } as const, false)
// a prompt came since the last turn end that is no report of a background task: someone waits for this turn's answer. True until the
// first turn end, so a restart in mid-turn costs no sound
const owed: Atom<boolean> = atom({ plugin: 'taskpass', key: 'owed' } as const, true)
export async function owe($: any): Promise<void> {
  await update($, owed, () => true)
}
// the task types of a Stop's background_tasks that report back when they end and always do end; a shell can be a server
const REPORTING = new Set(['subagent', 'workflow'])
const lastBeep: Atom<number> = atom({ plugin: 'taskpass', key: 'lastBeep' } as const, 0)
const BEEP_GAP_MS = 1_500
// the last tone could not be played: the Sound pane says so until one plays
const soundFail: Atom<boolean> = atom({ plugin: 'taskpass', key: 'soundFail' } as const, false)
async function noteFail($: any, failed: boolean): Promise<void> {
  if ((await read($, soundFail)) !== failed) await update($, soundFail, () => failed)
}
// the wav a tone plays (PowerShell is the only player, so it plays on Windows alone; the Sound pane says so elsewhere); a `file`
// is the plugin's own sounds/<file>, made by tools/make-tones.mjs. beep is what the global Stop hook plays today
export const TONES: { id: Tone; name: string; file?: string; wav?: string }[] = [
  { id: 'glass', name: 'Soft glass', file: 'soft-glass.wav' },
  { id: 'ping', name: 'Glass', file: 'glass.wav' },
  { id: 'drop', name: 'Water drop', file: 'drop.wav' },
  { id: 'harp', name: 'Harp', file: 'harp.wav' },
  { id: 'musicbox', name: 'Music box', file: 'music-box.wav' },
  { id: 'hum', name: 'Soft hum', file: 'hum.wav' },
  { id: 'crystal', name: 'Crystal', file: 'crystal.wav' },
  { id: 'three', name: 'Three notes', file: 'three-notes.wav' },
  { id: 'pop', name: 'Bubble pop', file: 'bubble-pop.wav' },
  { id: 'marimba', name: 'Marimba', file: 'marimba.wav' },
  { id: 'bell', name: 'Soft bell', file: 'soft-bell.wav' },
  { id: 'messaging', name: 'Windows Messaging', wav: 'C:\\Windows\\Media\\Windows Notify Messaging.wav' },
  { id: 'email', name: 'Windows Email', wav: 'C:\\Windows\\Media\\Windows Notify Email.wav' },
  { id: 'notify', name: 'Windows Notify', wav: 'C:\\Windows\\Media\\Windows Notify System Generic.wav' },
  { id: 'ding', name: 'Ding', wav: 'C:\\Windows\\Media\\Windows Ding.wav' },
  { id: 'chimes', name: 'Chimes', wav: 'C:\\Windows\\Media\\chimes.wav' },
  { id: 'beep', name: 'Beep' },
  { id: 'silent', name: 'Silent' },
]

// the tone's share of the system volume (at 50 % it plays at half of what Windows is set to), in %
const VOL_MIN = 10
const VOL_MAX = 100
export const VOL_STEP = 10
const saneVol = (v: unknown): number | null =>
  Number.isInteger(v) && (v as number) >= VOL_MIN && (v as number) <= VOL_MAX && (v as number) % VOL_STEP === 0 ? (v as number) : null
export const volOf = (c: SoundCfg) => saneVol(c.vol) ?? VOL_MAX

function saneSound(v: unknown): SoundCfg | null {
  const c = v as Partial<SoundCfg> | null
  if (!c || typeof c !== 'object' || typeof c.on !== 'boolean' || !TONES.some(t => t.id === c.tone)) return null
  // a volume out of its bounds is none, so 100 %: the switch and the tone stay
  const vol = saneVol(c.vol)
  return { on: c.on, tone: c.tone as Tone, ...(vol !== null ? { vol } : {}) }
}

export async function loadSound($: any): Promise<SoundCfg> {
  let c: SoundCfg | null = null
  try {
    c = saneSound(await $.store.get(SOUND_KEY))
  } catch {}
  const v = c ?? SOUND_DEFAULTS
  await update($, soundCfg, () => v)
  return v
}

// − / + in the Sound pane: one step within the bounds, stored and played once at the new share; a press at a bound does nothing
export async function stepVol($: any, by: number): Promise<void> {
  const c = await read($, soundCfg)
  const vol = Math.min(VOL_MAX, Math.max(VOL_MIN, volOf(c) + by))
  if (vol === volOf(c)) return
  await setSound($, x => ({ ...x, vol }))
  playTone($, c.tone, vol)
}

export async function setSound($: any, fn: (c: SoundCfg) => SoundCfg): Promise<void> {
  const c = fn(await read($, soundCfg))
  await update($, soundCfg, () => c)
  try {
    await $.store.set(SOUND_KEY, c)
  } catch {}
}

// one PowerShell process, started and not awaited by the caller (it takes 1 to 2.5 s to play); 5 s ceiling. The script is
// fixed text and the file's path goes in the environment: PowerShell ends a quoted string at a curly quote too, so a path in
// the script could run as code. At 100 % the SoundPlayer of before; under it a WPF
// MediaPlayer, whose Volume {0..1} scales this process's audio session, so the share is of the system volume (Windows mixes a
// session under the master; MediaPlayer's own default is 0.5, so the share is always set). It waits up to 1 s for the file's
// length, then sleeps that length plus 100 ms, capped at 3.5 s, so the 5 s ceiling holds (measured: soft-glass.wav 0.4 s, 1.7 s
// for the whole call)
export function playTone($: any, tone: Tone, vol: number = VOL_MAX): void {
  const t = TONES.find(x => x.id === tone)
  if (t === undefined || tone === 'silent') return
  const wav = t.file !== undefined ? `${$.plugin.root}/sounds/${t.file}` : t.wav
  const share = saneVol(vol) ?? VOL_MAX
  const media = [
    'Add-Type -AssemblyName PresentationCore',
    '$p = New-Object System.Windows.Media.MediaPlayer',
    `$p.Volume = ${(share / 100).toFixed(2)}`,
    '$p.Open([uri]$env:TASKPASS_WAV)',
    '$i = 0; while (-not $p.NaturalDuration.HasTimeSpan -and $i -lt 40) { Start-Sleep -Milliseconds 25; $i++ }',
    '$ms = 1500; if ($p.NaturalDuration.HasTimeSpan) { $ms = [Math]::Min(3500, [int]$p.NaturalDuration.TimeSpan.TotalMilliseconds + 100) }',
    '$p.Play(); Start-Sleep -Milliseconds $ms; $p.Close()',
  ].join('; ')
  const script = wav === undefined ? '[console]::beep(1400,200)' : share < VOL_MAX ? media : '(New-Object Media.SoundPlayer $env:TASKPASS_WAV).PlaySync()'
  void Promise.resolve($.process.run(['powershell', '-NoProfile', '-NonInteractive', '-Command', script], { timeoutMs: 5_000, ...(wav !== undefined ? { env: { TASKPASS_WAV: wav } } : {}) }))
    .then((r: { exitCode: number }) => noteFail($, r.exitCode !== 0), () => noteFail($, true))
    .catch(() => {})
}

// the turn-end sound, where the global Stop and Notification beeps play today; every failure is silent, never a stopped hook
// A turn that only took in a subagent's report, while others still work and nothing is asked, is no end the person waits for: it
// plays nothing and leaves the ring as it was. The last report plays
export async function turnSound($: any, why: 'stop' | 'notify', tasks: unknown = null, asks = false, waits = false): Promise<void> {
  try {
    // a turn taskpass sent goes on by itself, unless it ends on a question for the person (waits)
    const bot = (await read($, botTurn)) && !waits
    if (why === 'stop') {
      await update($, botTurn, () => false)
      const waited = await read($, owed)
      await update($, owed, () => false)
      if (!waited && !asks && Array.isArray(tasks) && tasks.some(t => REPORTING.has(t?.type))) return
    }
    await update($, ringing, () => why === 'notify' || !bot)
    if ((await notWindows($)) !== null) return
    const c = await loadSound($)
    if (!c.on || (why === 'stop' && bot)) return
    const now: number = await $.clock.now()
    if (now - (await read($, lastBeep)) < BEEP_GAP_MS) return
    await update($, lastBeep, () => now)
    playTone($, c.tone, volOf(c))
  } catch {}
}
