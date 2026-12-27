// What a press of Auto shows until the plan is checked: which step the check is at, and what makes a plan one Auto can run.
import { atom, read, update } from 'claude-code'
import type { Atom } from 'claude-code'

import type { Check, CheckStep, FarPlan, Reading, Steps } from '../types'
import { bind, drivenByOther, namedFile } from './bind.ts'
import { turnBlock } from './block.ts'
import { transcriptAnswer } from './handoff.ts'
import { boundFile, findTaskDir, isTaskDir, planText } from './place.ts'
import { readSteps } from './plan.ts'
import { autoOn, setAuto } from './settings.ts'
import { saneFar, wroteKey } from './store.ts'

const check: Atom<Check | null> = atom({ plugin: 'taskpass', key: 'check' } as const, null)
// the plan this unbound chat's last handoff line named: it was not saved there, a press of Auto may take it
const offered: Atom<{ id: string; file: string } | null> = atom({ plugin: 'taskpass', key: 'offered' } as const, null)

// the session whose plan is checked, with no prompt of the person since (auto.ts)
const checkDone: Atom<string | null> = atom({ plugin: 'taskpass', key: 'checkDone' } as const, null)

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
// a check that was pressed for and has not gone out: what it waits for, in a few words for the row and in a sentence for the hint.
// null = it is out, "checking" is true then. held = the words of what holds Auto (holdText), which has its own sign in a terminal
export function checkWait(c: Check | null, held: string | null, isWorking: boolean, busy: number, crons: number): { short: string; text: string } | null {
  if (c?.step !== 'pressed') return null
  if (held !== null) return { short: 'check waits', text: `the plan check has not gone out: ${held}` }
  if (isWorking || (busy === 0 && crons === 0)) return { short: 'check after turn', text: CHECK_TEXT.pressed }
  if (busy === 0) return { short: 'check after loop', text: 'the plan check waits: a /loop or wake-up of this chat is scheduled' }
  const what = busy === 1 ? '1 command or subagent of this chat still runs' : `${busy} commands or subagents of this chat still run`
  return { short: 'check after work', text: `the plan check waits: ${what}. It goes out at the end of the next turn after that` }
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
// the plan needs no check: the last turn wrote it or checked it, the person has said nothing since (checkDone, auto.ts), and the code
// reads a next step in it. The row says so before the press, and the press sends that step at once
export async function planReady($: any, steps: Steps | null): Promise<boolean> {
  return steps !== null && steps.next !== null && planFault(steps, true) === null && (await read($, checkDone)) === (await $.session.id())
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
// the plans this unbound chat wrote in other projects (watchFar) that are still there and hold boxes: a report is no plan. Read on a
// press alone, {0..MAX_FAR} files
export async function farPlans($: any): Promise<FarPlan[]> {
  const out: FarPlan[] = []
  for (const p of saneFar(await $.store.get(wroteKey(await $.session.id())).catch(() => null))) {
    const text = (await isTaskDir($, p.dir)) ? await planText($, p.dir, p.file) : null
    const steps = text !== null ? readSteps(p.file, text) : null
    if (steps !== null && steps.open + steps.done + (steps.findings?.total ?? 0) > 0) out.push(p)
  }
  return out
}
// the answer to askPlan names the file it wrote; the disk says it was written after the press. Covers a script whose command never
// spells the path out
export async function bindAsked($: any, answer: unknown): Promise<void> {
  const c = await read($, check)
  if (c === null || c.file !== null || typeof answer !== 'string' || (await boundFile($)) !== null) return
  const file = turnBlock(answer)?.file ?? namedFile(answer)
  if (((await fileTime($, file)) ?? -1) >= c.at && file !== null && (await freePlan($, file))) return bind($, file)
  // the press asked for a plan and the chat wrote it where it works, in another project
  const far: FarPlan[] = []
  for (const p of await farPlans($)) if (((await $.fs.stat(`${p.dir}/${p.file}`).catch(() => null))?.mtimeMs ?? -1) >= c.at) far.push(p)
  const one = far[0]
  if (far.length === 1 && one !== undefined && !(await drivenByOther($, one.file, one.dir))) await bind($, one.file, true, one.dir)
}
