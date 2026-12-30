// /taskpass, typed by the person: the press that works at any width, also where a terminal gives a plugin no click. Each word does what
// its button does. The result is a toast, never text: what a command answers goes into Claude's context.
import { atom, read, update } from 'claude-code'
import type { Atom } from 'claude-code'

import type { Above, BandSettings, Check } from '../types'
import { liftFindings, setLimit } from './auto.ts'
import { setCpu } from './cpu.ts'
import { boundFile } from './place.ts'
import { openBoard } from './platform.ts'
import { loadPlans } from './plans-pane.tsx'
import { boundAuto, setSettings } from './settings.ts'
import { DEFAULTS, MAX_PICKS, RUN_MAX_FOUND, STEPS } from './store.ts'
import { ABOVE_TITLE, flipAccept, flipMode, pressAuto, USAGE } from './ui.tsx'

// one value under one key: the plugin scan wants each file that reads or writes a state value to name it in a const of its own
const settings: Atom<BandSettings> = atom({ plugin: 'taskpass', key: 'settings' } as const, DEFAULTS)
const movedOn: Atom<boolean> = atom({ plugin: 'taskpass', key: 'movedOn' } as const, false)
const check: Atom<Check | null> = atom({ plugin: 'taskpass', key: 'check' } as const, null)
const above: Atom<Above | null> = atom({ plugin: 'taskpass', key: 'above' } as const, null)

// outside fullscreen a terminal cuts a toast at the window's edge, after two cells and the plugin's name
const TOAST_EDGE = 14
const NO_PLAN = 'taskpass: this chat has no plan file, and the limit and Accept belong to one'
// Auto acts once the command's own hook is over: Claude Code refuses a prompt or a /clear sent from inside it (2.1.357). In ms
const AFTER_MS = 20
// the longest line that can be one of the words, spaces between them included: {0..40} characters
const MAX_ARGS = 40
const WINDOWS: Record<string, Above> = { plan: 'plans', sound: 'sound', help: 'help' }

// whether a turn of the chat runs, by its own events: the drawing says at work while a typed command runs too (measured on 2.1.357)
let inTurn = false
export function noteTurn(runs: boolean): void {
  inTurn = runs
}

// a chat with no plan yet counts as on while it writes the one a press asked for
async function isAutoOn($: any): Promise<boolean> {
  const a = await boundAuto($)
  return a !== null ? a.on : (await read($, check)) !== null
}

async function wantAuto($: any, on: boolean): Promise<void> {
  if (on && (await read($, settings)).mode === 'off') return void $.ui.toast('taskpass: type /taskpass on first, taskpass is off in this chat')
  const moved = await read($, movedOn)
  const pressed = moved || (await isAutoOn($)) !== on
  if (pressed) await pressAuto($, !inTurn)
  // a press that did not bring it has said why
  if (moved || (await isAutoOn($)) !== on) return
  // the plan check that went out has its own message
  const step = (await read($, check))?.step
  if (pressed && on && step !== undefined && step !== 'pressed') return
  const file = await boundFile($)
  if (!on) $.ui.toast('taskpass: Auto is off')
  else if (file !== null) $.ui.toast(`taskpass: Auto is on for .task/${file}`)
  else if (!pressed) $.ui.toast('taskpass: Auto starts once the plan is ready')
}

async function setPlan($: any, fn: Parameters<typeof setLimit>[1], said: (file: string) => string): Promise<void> {
  const file = await boundFile($)
  if (file === null) return void $.ui.toast(NO_PLAN)
  // Accept comes through here too: the look it brings finds the number as it was and waits on
  await setLimit($, fn)
  $.ui.toast(`taskpass: ${said(file)}`)
}

// a typed command counts as asked for, so Claude Code places the window at any width; one a click left above the prompt goes
async function openWindow($: any, id: Above): Promise<void> {
  await update($, above, () => null)
  void Promise.resolve($.ui.open({ id, title: ABOVE_TITLE[id] })).catch(() => {})
  if (id === 'plans') await loadPlans($)
}

export async function runWords($: any, args: string, shown?: { isFullscreen: boolean; columns: number }): Promise<void> {
  const words = args.length > MAX_ARGS ? [] : args.trim().toLowerCase().split(/\s+/)
  const [word = '', value] = words
  const is = value === undefined ? word : value
  const on = is === 'on' ? true : is === 'off' ? false : null
  if (words.length === 1 && Object.hasOwn(WINDOWS, word)) return openWindow($, WINDOWS[word]!)
  // not awaited: a first start takes seconds, and its toast says how it went
  if (words.length === 1 && word === 'board') return void openBoard($).catch(() => {})
  if (words.length === 1 && on !== null) {
    await setSettings($, s => ((s.mode !== 'off') === on ? s : flipMode(s)))
    return void $.ui.toast(`taskpass is ${is} in this chat`)
  }
  if (words.length === 2 && word === 'auto' && on !== null) return void $.clock.after(AFTER_MS, () => void wantAuto($, on).catch(() => {}))
  if (words.length === 2 && word === 'accept' && on !== null) return setPlan($, a => ((a.accept === true) === on ? a : flipAccept(a)), file => `Accept is ${is} for .task/${file}`)
  if (words.length === 2 && word === 'findings' && on !== null) {
    await setPlan($, ({ findings: _was, ...a }) => (on ? { ...a, findings: true } : a), file => (on ? `Auto works all findings of .task/${file}` : `Auto waits after ${RUN_MAX_FOUND} findings in a row of .task/${file}`))
    return void (on && $.clock.after(AFTER_MS, () => void liftFindings($, !inTurn).catch(() => {})))
  }
  if (words.length === 2 && word === 'cpu' && on !== null) return void $.ui.toast(`taskpass: ${await setCpu($, on)}`)
  const max = words.length === 2 && word === 'limit' ? MAX_PICKS.find(n => String(n) === value) : undefined
  if (max !== undefined) return setPlan($, a => ({ ...a, max }), file => `limit ${max} for .task/${file}`)
  // in thousands, with or without the k the row shows
  const size = words.length === 2 && word === 'threshold' ? STEPS.find(n => value === `${n / 1000}` || value === `${n / 1000}k`) : undefined
  if (size !== undefined) {
    await setSettings($, s => ({ ...s, threshold: size }))
    return void $.ui.toast(`taskpass: threshold ${size / 1000}k in this chat`)
  }
  const fits = shown === undefined || shown.isFullscreen || shown.columns >= USAGE.length + TOAST_EDGE
  $.ui.toast(fits ? USAGE : 'taskpass: see /taskpass help')
}
