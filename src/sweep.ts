// Which files of a .task folder may leave it, and the line each leaves behind. Pure: scripts/sweep-plans.mjs reads, asks git and deletes.
import { GOAL_FIELD } from './block.ts'
import { MAX_TASK_CHARS } from './plan.ts'
import { cutWords, plain } from './text.ts'
import { idMap, inTree, isClosed } from './tree.ts'
import type { CheckedPlan } from './tree-check.ts'

// a plan leaves {30} days after the last commit that touched it, as long as the board shows it
export const SWEEP_DAYS = 30

// closed = plans with every box closed; notes = files with no box and no place in the tree. isOld = its last text is in git and that old;
// told = files the project names outside .task. A main plan and all open work stay, and so does what they need. kept = closed plans that
// could go but for a file of the project that names them or a question their newest block leaves open, with that reason
export function sweepable(plans: CheckedPlan[], isOld: (file: string) => boolean, told: ReadonlySet<string>): { closed: CheckedPlan[]; notes: CheckedPlan[]; kept: { file: string; why: string }[] } {
  const named = new Set(plans.filter(p => p.open > 0 || p.found > 0).flatMap(p => [...p.facts.names]))
  const free = plans.filter(p => p.aim === undefined && !named.has(p.file) && isOld(p.file))
  const isNote = (p: CheckedPlan) => !p.facts.boxes && p.open === 0 && p.done === 0 && !inTree(p)
  const going = new Set(free.filter(isClosed))
  const byId = idMap(plans)
  // a plan that stays keeps the plan it hangs under and those it waits for: again until nothing changes
  const settle = () => {
    for (let size = -1; size !== going.size; ) {
      size = going.size
      for (const p of plans) if (!going.has(p)) for (const id of [p.parent, ...p.waits]) if (id !== undefined) for (const up of byId.get(id) ?? []) going.delete(up)
    }
  }
  settle()
  const kept = [...going].map(p => ({ p, why: whyKept(p, told) })).filter(k => k.why !== '')
  for (const { p } of kept) going.delete(p)
  settle()
  return { closed: free.filter(p => going.has(p)), notes: free.filter(p => isNote(p) && whyKept(p, told) === ''), kept: kept.map(({ p, why }) => ({ file: p.file, why })) }
}
// '' = nothing holds it
const whyKept = (p: CheckedPlan, told: ReadonlySet<string>) =>
  [...(told.has(p.file) ? ['named by a file of the project'] : []), ...(p.ask !== null ? [`open question: ${cutWords(plain(p.ask), MAX_TASK_CHARS)}`] : [])].join('; ')

const HEADING = /^# (.+)$/m
// commit = one that holds the file's last text; at = when it was last touched, ms
export function closedLine(file: string, text: string, at: number, commit: string): string {
  const what = cutWords(plain(GOAL_FIELD.exec(text)?.[1] ?? HEADING.exec(text)?.[1] ?? ''), MAX_TASK_CHARS)
  return `- \`${file}\` ${new Date(at).toISOString().slice(0, 10)} ${commit}${what === '' ? '' : ` ${what}`}`
}
