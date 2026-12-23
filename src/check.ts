// What a press of Auto shows until the plan is checked: which step the check is at, and what makes a plan one Auto can run.
import { atom, read, update } from 'claude-code'
import type { Atom } from 'claude-code'

import type { Check, CheckStep, Reading, Steps } from '../types'
import { bind, drivenByOther, namedFile } from './bind.ts'
import { turnBlock } from './block.ts'
import { transcriptAnswer } from './handoff.ts'
import { boundFile, findTaskDir, planText } from './place.ts'
import { autoOn, setAuto } from './settings.ts'

const check: Atom<Check | null> = atom({ plugin: 'taskpass', key: 'check' } as const, null)
// the plan this unbound chat's last handoff line named: it was not saved there, a press of Auto may take it
const offered: Atom<{ id: string; file: string } | null> = atom({ plugin: 'taskpass', key: 'offered' } as const, null)

// percent = events that happened, never a guess of time. A fault has none: the check is over and the plan is not ready
export const CHECK_PCT: Record<Exclude<CheckStep, 'fault'>, number> = { pressed: 10, asked: 25, working: 50, changed: 75, question: 90, done: 100 }
export const CHECK_TEXT: Record<CheckStep, string> = {
  pressed: 'the plan check goes out when this turn ends',
  asked: 'Claude was asked to bring the plan in line with this chat',
  working: 'Claude is comparing the plan with this chat',
  changed: 'Claude changed the plan file',
  question: 'Claude asks something first: answer it',
  done: 'the plan is ready',
  fault: 'Auto cannot read the plan yet and sends nothing: ask Claude to write its steps as `- [ ]` boxes in run order',
}
// three flashes of the drawing (icons.ts), 4.8 s, then the button is back
const DONE_MS = 5_000

// why Auto cannot run a plan: a list of work with no box, or an Order line against its boxes. A file with neither box nor list may
// be a note, which is a fault only where a plan was asked for (asked)
export function planFault(steps: Steps | null, asked = false): 'noplan' | 'order' | null {
  if (steps === null) return asked ? 'noplan' : null
  if (steps.loose === true || (asked && steps.open + steps.done + (steps.findings?.total ?? 0) === 0)) return 'noplan'
  return steps.orderDrift !== undefined ? 'order' : null
}

async function fileTime($: any, file: string | null): Promise<number | null> {
  const dir = file !== null ? await findTaskDir($) : null
  const at = dir !== null ? (await $.fs.stat(`${dir}/${file}`).catch(() => null))?.mtimeMs : null
  return typeof at === 'number' && Number.isFinite(at) ? at : null
}

export async function showCheck($: any, step: 'pressed' | 'asked', file: string | null): Promise<void> {
  const next: Check = { id: await $.session.id(), file, step, at: await $.clock.now(), was: await fileTime($, file) }
  await update($, check, () => next)
}
export async function dropCheck($: any): Promise<void> {
  if ((await read($, check)) !== null) await update($, check, () => null)
}
// a press meanwhile started another check or took this one back: that one stands
async function move($: any, from: Check, step: CheckStep): Promise<void> {
  await update($, check, (v: Check | null) => (v !== null && v.id === from.id && v.at === from.at ? { ...v, step } : v))
}

// after each tool of the main loop: one state read, and one stat while a check is at work
export async function checkTool($: any): Promise<void> {
  const c = await read($, check)
  if (c === null || (c.step !== 'asked' && c.step !== 'working')) return
  const changed = c.file === null ? (await boundFile($)) !== null : (await fileTime($, c.file)) !== c.was
  if (changed || c.step === 'asked') await move($, c, changed ? 'changed' : 'working')
}

// a turn's end, before Auto acts on it. The approval is a turn that ended with no question and a file the code reads as a plan; the
// model's words are none. A fault or a question is judged again at each later turn end. over = past the threshold, where a renewal
// goes without the check
export async function judgeCheck($: any, r: Reading, asks: boolean, over: boolean): Promise<void> {
  const c = await read($, check)
  if (c === null) return
  if (c.id !== (await $.session.id()) || c.step === 'done') return dropCheck($)
  if (c.file === null) {
    if (r.blockFile === null) {
      if (asks) return void (await move($, c, 'question'))
      await dropCheck($)
      return void $.ui.toast('taskpass: this chat wrote no plan file, Auto stays off')
    }
    // the person's press asked for this plan: it runs once it is one
    if (!asks) await setAuto($, x => ({ ...x, on: true }))
  } else if (!(await autoOn($))) return dropCheck($)
  if (c.step === 'pressed') return over ? dropCheck($) : undefined
  if (asks) return void (await move($, c, 'question'))
  if (planFault(r.steps, true) !== null) return void (await move($, c, 'fault'))
  await move($, c, 'done')
  $.clock.after(DONE_MS, () => void update($, check, (v: Check | null) => (v !== null && v.at === c.at ? null : v)).catch(() => {}))
}

// a plan file that is there and that no other chat drives
async function freePlan($: any, file: string | null): Promise<boolean> {
  const dir = file !== null ? await findTaskDir($) : null
  return dir !== null && file !== null && (await planText($, dir, file)) !== null && !(await drivenByOther($, file))
}
// the plan an unbound chat already has: its last handoff line's, or the one its last answer names, if that file changed since the
// chat started (a plan the chat only read is not its own). Read on a press alone
export async function knownPlan($: any, startedAt: number): Promise<string | null> {
  const id: string = await $.session.id()
  const o = await read($, offered)
  if (o !== null && o.id === id && (await freePlan($, o.file))) return o.file
  const last = await transcriptAnswer($, id).catch(() => null)
  if (last === null) return null
  const line = turnBlock(last)?.file ?? null
  if (await freePlan($, line)) return line
  const named = namedFile(last)
  return ((await fileTime($, named)) ?? -1) >= startedAt && (await freePlan($, named)) ? named : null
}
// the answer to askPlan names the file it wrote; the disk says it was written after the press. Covers a script whose command never
// spells the path out
export async function bindAsked($: any, answer: unknown): Promise<void> {
  const c = await read($, check)
  if (c === null || c.file !== null || typeof answer !== 'string' || (await boundFile($)) !== null) return
  const file = turnBlock(answer)?.file ?? namedFile(answer)
  if (((await fileTime($, file)) ?? -1) >= c.at && file !== null && (await freePlan($, file))) await bind($, file)
}
