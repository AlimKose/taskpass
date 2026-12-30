// The right corner of the status row under the prompt of a terminal: taskpass in one line. In fullscreen a cell beside the prompt that
// takes no width floats the line over that row and hears its clicks; it takes no Button, so a small module (corner-view.tsx) draws it
// and says which part a click fell on. Where Claude Code raises no such cell, not in fullscreen, the line is part of the status line.
import { runningCount } from './running.ts'
import { atom, read, update } from 'claude-code'
import type { Atom } from 'claude-code'

import type { Above, AutoChat, AutoLog, BandSettings, Check, CpuView, Hold, Reading, Running } from '../types'
import { setLimit } from './auto.ts'
import { checkWait, planFault, planReady } from './check.ts'
import { cpuColor, cpuText } from './cpu.ts'
import { holdWord } from './log.ts'
import { loadPlans } from './plans-pane.tsx'
import { setSettings } from './settings.ts'
import { AUTO_DEFAULTS, autoCount, DEFAULTS } from './store.ts'
import { cellsOf, cutCells, k } from './text.ts'
import { ABOVE_TITLE, flipMode, nextMax, nextStep, pressAuto, stepCount } from './ui.tsx'

// one value under one key: the plugin scan wants each file that reads or writes a state value to name it in a const of its own
const reading = atom({ plugin: 'taskpass', key: 'reading' } as const, null)
const settings: Atom<BandSettings> = atom({ plugin: 'taskpass', key: 'settings' } as const, DEFAULTS)
const autoChat: Atom<AutoChat> = atom({ plugin: 'taskpass', key: 'autoChat' } as const, AUTO_DEFAULTS)
const cpu: Atom<CpuView | null> = atom({ plugin: 'taskpass', key: 'cpu' } as const, null)
const running: Atom<Running[]> = atom({ plugin: 'taskpass', key: 'running' } as const, [])
// what runs: its number and a block cursor right after it, which blinks where the line is drawn. A full block, in every terminal font looked at
const CURSOR = '█'
const sign = (n: number) => `${n > BUSY_MAX ? `${BUSY_MAX}+` : n}${CURSOR}`
const holding: Atom<Hold | null> = atom({ plugin: 'taskpass', key: 'holding' } as const, null)
const autoLast: Atom<AutoLog | null> = atom({ plugin: 'taskpass', key: 'autoLast' } as const, null)
const crons: Atom<number> = atom({ plugin: 'taskpass', key: 'crons' } as const, 0)
const movedOn: Atom<boolean> = atom({ plugin: 'taskpass', key: 'movedOn' } as const, false)
const check: Atom<Check | null> = atom({ plugin: 'taskpass', key: 'check' } as const, null)
const boxesGone: Atom<{ file: string; n: number } | null> = atom({ plugin: 'taskpass', key: 'boxesGone' } as const, null)
const above: Atom<Above | null> = atom({ plugin: 'taskpass', key: 'above' } as const, null)

// what a click may ask for; a message with any other word does nothing
const PRESSES = ['plans', 'auto', 'max', 'step', 'mode'] as const
type Press = (typeof PRESSES)[number]
type Color = 'error' | 'warning' | 'success'
// busy is no press: the module that draws finds the cursor that blinks by it
type Span = { t: string; id?: Press | 'busy'; color?: Color; bold?: true }
// each sign of the line takes one cell of a terminal
const widthOf = (line: Span[]) => line.reduce((n, s) => n + s.t.length, 0)
const GAP: Span = { t: ' ' }
const BUSY_MAX = 99
// the holds that end by themselves; at every other one Auto waits for something the person does
const PASSES: Hold[] = ['cooldown', 'daylimit']
// cells of the window's width the line never takes: the free one at its end and the two the row starts with
const EDGE = 3
// the row Claude Code gives the status line is narrower than the window by this much, two at each side (measured on 2.1.357)
const ROW_INSET = 4

let working = false
// true once the floating line was drawn. In the module: a reload draws all anew
let floats = false

// the whole line, else as much of it as the room holds: the CPU goes first, then what runs, then the numbers, the limit, the count
function fitted(count: Span, auto: Span[], context: Span[], cpuPart: Span[][], busyPart: Span[][], room: number): Span[] {
  const rest = [context, ...busyPart]
  const join = (parts: Span[][]) => parts.flatMap((p, i) => (i === 0 ? p : [GAP, ...p]))
  const all = [[count], auto, ...rest]
  const tries = [[[count], auto, context, ...cpuPart, ...busyPart], ...rest.map((_, i) => all.slice(0, all.length - i)), [[count], auto], [[count], auto.slice(0, 1)], [auto.slice(0, 1)]]
  return tries.map(join).find(line => widthOf(line) <= room) ?? []
}

async function lineOf($: any, r: Reading, room: number): Promise<Span[]> {
  const s = await read($, settings)
  if (s.mode === 'off') {
    const off: Span[] = [{ t: 'taskpass off', id: 'mode' }]
    return widthOf(off) <= room ? off : []
  }
  const a = await read($, autoChat)
  const c = await read($, check)
  const hold = await read($, holding)
  const gone = await read($, boxesGone)
  const bound = r.blockFile !== null
  // red as Tasks is in VS Code: Auto cannot read the steps, the file cannot be read, or open boxes left it
  const bad = bound && (planFault(r.steps, c?.step === 'fault') !== null || r.steps === null || (gone !== null && gone.file === r.blockFile && gone.n > 0))
  // a check that was pressed for and is held (a question is open) does not run yet
  const checking = c !== null && !(c.step === 'pressed' && hold !== null)
  const rows = await read($, running)
  const busy = runningCount(rows, r.agents)
  // "checking" is said only while Claude compares
  const wait = checkWait(c, null, working, busy, await read($, crons))
  const moved = bound && (await read($, movedOn))
  const isOn = bound && a.on
  const waits = isOn && !working && hold !== null && !PASSES.includes(hold)
  const lit = { color: waits ? 'warning' : 'success', bold: true } as const
  // the word turns Auto on and off, the number beside it picks the limit
  const auto: Span[] = moved
    ? [{ t: 'next chat', id: 'auto' }]
    : checking
      ? [{ t: wait?.short ?? 'checking', id: 'auto', ...lit }]
      : isOn && hold === 'detached' && !working
        ? [{ t: 'clear waits 30m', id: 'auto', ...lit }]
      : isOn && hold !== null && !working
        ? [{ t: 'HOLD', id: 'auto', ...lit }, { t: `: ${holdWord(hold, await read($, autoLast), r.steps, r.at)}`, id: 'auto', ...lit }, { t: ` ${autoCount(a, r.at)}`, id: 'max', ...lit }]
      : isOn
        ? [{ t: 'AUTO', id: 'auto', ...lit }, { t: ` ${autoCount(a, r.at)}`, id: 'max', ...lit }]
        : bound && (await planReady($, r.steps))
          ? [{ t: 'auto ready', id: 'auto', color: 'success' }]
          : [{ t: 'auto off', id: 'auto', color: 'error' }]
  const load = await read($, cpu)
  const hue = load !== null ? cpuColor(load) : undefined
  const heat: { color?: Color } = r.msg === null || r.msg < s.threshold ? {} : { color: r.msg >= 2 * s.threshold ? 'error' : 'warning' }
  return fitted(
    { t: bound ? stepCount(r.tasks, r.steps) : 'no plan', id: 'plans', ...(bad ? { color: 'error' as const } : {}) },
    auto,
    [{ t: `${r.msg !== null ? k(r.msg) : '-'}/${k(s.threshold)}`, id: 'step', ...heat }],
    load !== null ? [[{ t: cpuText(load), ...(hue !== undefined ? { color: hue } : {}) }]] : [],
    busy > 0 ? [[{ t: sign(busy), id: 'busy' as const, color: 'error' as const, bold: true as const }]] : [],
    room,
  )
}

export async function drawCorner($: any, e: any, next: any): Promise<any> {
  if (e.surface !== 'terminal') return next(e)
  working = e.props.isWorking === true
  const r = (await read($, reading)) as Reading | null
  const line = r !== null ? await lineOf($, r, e.props.floatColumns - EDGE) : []
  if (line.length === 0) return next(e)
  if (!floats) {
    floats = true
    // the status line gives up its own copy of the line
    $.ui.invalidate('ui.render')
  }
  const { Box, Client } = $.ui.resolve(e)
  const width = widthOf(line)
  // Claude Code keeps what runs under a key through /reload-plugins, with the code it had: other props then make it fail and an error
  // stands in its place (measured on 2.1.357). So a change of the props takes a new key, here and at ui.message in register.tsx
  // one row up from the foot of what is under the prompt: over the hint line. No click comes to a Client with no height of its own
  return (
    <Box width={0} height={1}>
      <Box position="absolute" left={-width - 1} bottom={1} width={width}>
        <Client key="status-cursor" module="./corner-view.tsx" width={width} height={1} props={{ line }} />
      </Box>
    </Box>
  )
}

const SGR: Record<Color, string> = { error: '31', warning: '33', success: '32' }
const ESC = String.fromCharCode(27)
const painted = (s: Span) => (s.color === undefined ? s.t : `${ESC}[${s.bold ? '1;' : ''}${SGR[s.color]}m${s.t}${ESC}[0m`)

// There is no Client outside fullscreen. Drive only the visible status row,
// no store writes or additional process queries.
const BLINK_MS = 500
let stopBlink: (() => void) | null = null
let blinkStart = 0
export function stopStatusBlink(): void {
  stopBlink?.()
  stopBlink = null
}
async function statusBlink($: any, line: Span[]): Promise<void> {
  const busy = line.find(s => s.id === 'busy')
  if (!busy) return stopStatusBlink()
  const now = await $.clock.now()
  if (!stopBlink) {
    blinkStart = now
    const timer = $.clock.every(BLINK_MS, () => $.ui.invalidate('ui.render'))
    stopBlink = () => timer.cancel()
  }
  if (Math.floor(Math.max(now - blinkStart, 0) / BLINK_MS) % 2 === 1) busy.t = busy.t.replace(CURSOR, ' ')
}

// what the person's own status line prints wins over the float, so its last row, the one the corner is on, ends before it. A row with
// nothing of the person's still has to be there to float over
export async function drawStatus($: any, e: any, next: any): Promise<any> {
  const r = (await read($, reading)) as Reading | null
  if (r === null) return next(e)
  working = e.props.isWorking === true
  const own = String(e.props.text ?? '').split('\n')
  const last = own.pop() ?? ''
  const columns: number = e.props.columns
  const answer = (row: string) => next({ ...e, props: { ...e.props, text: [...own, row].join('\n') } })
  if (floats && e.viewport?.isFullscreen !== false) {
    stopStatusBlink()
    const width = widthOf(await lineOf($, r, columns + ROW_INSET - EDGE))
    return width === 0 ? next(e) : answer(cutCells(last, columns - width - 1) || ' ')
  }
  const line = await lineOf($, r, columns)
  if (e.surface === 'terminal') await statusBlink($, line)
  if (line.length === 0) return next(e)
  const left = cutCells(last, columns - widthOf(line) - 2)
  return answer(`${left}${' '.repeat(columns - widthOf(line) - cellsOf(left))}${line.map(painted).join('')}`)
}

// a click that comes from the corner's module does not count as the person's for Claude Code: below 144 columns it opens the window but
// does not draw it (measured on 2.1.357). Then the window is taken back and its content stands above the prompt; a second click closes it
async function openAbove($: any, id: Above): Promise<void> {
  if ((await read($, above)) === id) return void (await update($, above, () => null))
  const got = await $.ui.open({ id, title: ABOVE_TITLE[id] }).catch(() => ({ isPlaced: false }))
  const isOut = got?.isPlaced === false
  await update($, above, () => (isOut ? id : null))
  // left open it would come up by itself once the terminal is wide enough
  if (isOut) await $.ui.close({ id }).catch(() => {})
}

export async function pressCorner($: any, data: unknown): Promise<void> {
  const id = data !== null && typeof data === 'object' ? (data as { press?: unknown }).press : undefined
  const press = PRESSES.find(p => p === id)
  if (press === 'plans') return void (await Promise.all([openAbove($, 'plans'), loadPlans($)]))
  if (press === 'auto') return pressAuto($, !working)
  if (press === 'max') return setLimit($, nextMax)
  if (press === 'step') return setSettings($, nextStep)
  if (press === 'mode') return setSettings($, flipMode)
}
