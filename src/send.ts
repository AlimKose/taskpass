// The prompts taskpass sends or puts in the box: a continue, an accept, a goal, a new chat's first prompt.
import { atom, read, update } from 'claude-code'
import type { Atom } from 'claude-code'

import type { Reading } from '../types'
import { askKind } from './block.ts'
import { DOC_READ, DOC_RUN, LIVE } from './legacy.mjs'
import { boundFile, inOrder, inPlace } from './place.ts'
import { headOf } from './plan.ts'
import { openChat } from './platform.ts'
import { plain, SAFE_FILE } from './text.ts'

// one value under one key: the plugin scan wants each file that reads or writes a state value to name it in a const of its own
const ringing: Atom<boolean> = atom({ plugin: 'taskpass', key: 'ringing' } as const, false)

const goalNote = atom({ plugin: 'taskpass', key: 'goal' } as const, null)
const asked: Atom<boolean> = atom({ plugin: 'taskpass', key: 'asked' } as const, false)
const asks: Atom<string[]> = atom({ plugin: 'taskpass', key: 'asks' } as const, [])
const CONTINUE_TEXT = 'continue'
// a step that names prod waits for the person: word-bounded, so "product" passes
const RUN_PROD = new RegExp(`\\bprod(?:uction)?\\b|\\b${LIVE}|\\bdeploy`, 'i')
// the name of a document a step only reads or edits is no prod step: "read docs/prod-x.md" goes. Only a local .md path is left out,
// and only when a reading word governs it and nothing says to carry it out: a step in doubt waits. A script, a remote path
// (prod:/x.md, a URL) and every other word of the step still count
const DOC = /(?<![^\s"'`()[\],;|])(?:[a-z]:)?[^\s"'`()[\],;|:]*\.md(?![\w-]|[./\\]\w)/gi
const READS = 'read|reread|reading|grep|rg|cat|head|tail|sed|view|see|look|check|review|compare|search|summari[sz]e|update|edit|write|rewrite|fix|correct|add|create|draft|commit|rename|link|translate'
const DOES = 'run|running|follow|following|execute|apply|perform|carry|do|go|work|walk|step|complete|finish|start|begin|use|using|per'
const READ_BEFORE = new RegExp(`\\b(?:${READS})\\b`, 'i')
const DO_BEFORE = new RegExp(`\\b(?:${DOES})\\b`, 'i')
// "run grep -n x docs/prod-x.md" reads
const RUN_READ = new RegExp(`\\brun\\s+(?=(?:${READS})\\b)`, 'gi')
const READ_AFTER = new RegExp(`^[^.;,]{0,40}?[^\\p{L}\\p{N}](?:${DOC_READ})`, 'iu')
// "then run the tests" is other work; "carry it out" is not
const DO_AFTER = new RegExp(`\\b(?:${DOES})\\s+(?:out\\s+|through\\s+)?(?:it|them|each|every|all|its|those|these|that|this|what|the\\s+(?:steps?|runbook|checklist|commands?|procedure))\\b|(?:${DOC_RUN})`, 'iu')
const GOES_LIVE = /\b(?:ship|releas|launch|publish|migrat|roll(?:ing)?[ -]?out|cut[ -]?over|go(?:es|ing)?[ -]live)/i
const CLAUSE = /[.;,]\s|\b(?:then|and)\b/i
function onlyRead(before: string, after: string): boolean {
  const clause = (before.replace(/"[^"]*"/g, ' ').split(CLAUSE).pop() ?? '').replace(RUN_READ, ' ')
  if (DO_BEFORE.test(clause) || DO_AFTER.test(after)) return false
  return READ_BEFORE.test(clause) || READ_AFTER.test(after)
}
// the plan's own name, bare or under .task/, never counts, whatever stands before it: the plan is what Auto runs
export const namesProd = (step: string, file: string | null): boolean => {
  const name = file === null ? null : file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const rest = name === null ? step : step.replace(new RegExp(`(?:(?<![\\w.-])\\.task[\\\\/]|(?<![\\w.\u00b7/\\\\-]))${name}(?![\\w\u00b7-]|[./\\\\]\\w)`, 'g'), ' ')
  if (!RUN_PROD.test(rest)) return false
  if (GOES_LIVE.test(rest.replace(DOC, ' '))) return true
  return RUN_PROD.test(rest.replace(DOC, (doc: string, at: number) => (onlyRead(rest.slice(0, at), rest.slice(at + doc.length)) ? ' ' : doc)))
}
// prod as the first part of a longer name, "tools/prod-pending/x.mjs" or "--by prod-ops": what a thing is called, not where the step acts
const IN_NAME = /(?<![\w-])prod(?:uction)?(?=[-_][a-z])/gi
// with one of these in the Next the name may well be the target
const ACTS = /\b(?:deploy|ship|releas|launch|publish|migrat|roll|cut|restart|reload|stop|start|push|apply|restore|drop|delet|truncat|updat|insert|ssh|scp|rsync|psql|docker|kubectl|systemctl|curl)|--?(?:env|environment|target|host|stage|context|profile|project)\b/i
// a migration that is to be written is no act; one that runs on something is
const TO_WRITE = /\b(?:needs?|write|add|draft)\s+(?:a|the)\s+(?:new\s+)?migration\b(?!\s+(?:on|to|in|against|for)\b)/gi
// what follows a step's number when it is a longer number or a span: "14ab", "14a.2", "14a-14c", "14a/14b"
const OTHER_ID = /^(?:[\p{L}\p{N}_/-]|\.\d)/u
// a box with no number is the step a Next names by the box's title (what stands before its colon, {2..} words) at its start, or by
// a code name both carry: `readRows`, `read_rows`, {8..} characters. A path says little: many steps run one tool
const CODE_NAME = /`([A-Za-z_$][\w$]{7,})`/g
const NEXT_LEAD = /^(?:the\s+)?(?:(?:open|next|first)\s+)?(?:finding|step)?[\s:,]*/i
function sameWork(next: string, box: string): boolean {
  const title = /^([^:]{8,80}):\s/.exec(plain(box))?.[1]?.toLowerCase().trim()
  const said = plain(next).toLowerCase()
  if (title !== undefined && title.includes(' '))
    for (const t of [said, said.replace(NEXT_LEAD, '')]) if (t.startsWith(title) && !/^[\p{L}\p{N}_-]/u.test(t.slice(title.length))) return true
  const words = new Set(next.match(/[\w$]+/g) ?? [])
  return [...box.matchAll(CODE_NAME)].some(m => /[a-z][A-Z]|[a-z]_[a-z]/.test(m[1]!) && words.has(m[1]!))
}
// the step that goes out: the answer's own Next (said) in the plan's order, else the plan's. A Next that is held for prod in a name alone goes in
// the words of the plan's box, when that is the same step and names no prod: the run stood still on a local tool in
// tools/prod-pending (2026-12-23). A bare prod, an act or another step still waits
export async function stepOut($: any, file: string | null, said: string | null, box: string | null): Promise<string | null> {
  const next = await inOrder($, file, said, box)
  if (next === null || box === null || next === box || !namesProd(next, file) || namesProd(box, file)) return next
  const id = headOf(box).ids[0]
  const same = id !== undefined ? next.startsWith(id) && !OTHER_ID.test(next.slice(id.length)) : sameWork(next, box)
  return same && !ACTS.test(next.replace(TO_WRITE, ' ').replace(DOC, (doc: string) => (RUN_PROD.test(doc) ? doc : ' '))) && !namesProd(next.replace(IN_NAME, ' '), file) ? box : next
}
// every goal taskpass sets ends by itself: https://code.claude.com/docs/en/goal
const GOAL_TURNS = 20
const APPROVE_TEXT = 'Approved, go with your recommendation.'
const fileText = (file: string | null) => (file !== null && SAFE_FILE.test(file) ? `.task/${file}` : 'the plan file')
// taskpass speaks as itself, never as the person: its accept is no one's approval
export const acceptText = (file: string | null) => `taskpass (Auto, not the person): take your recommendation on each question above, write each into ${fileText(file)} as a decision, then go on with the plan.`
// sent once after a person's press of Auto, before any step: only the chat knows what was agreed in talk and never written down.
// It starts no step, so the step that goes out after it is read from the file by the same guards as every other
// It also asks if the plan holds: a long run on a stale step or a wrong order costs far more than this one reading. Short, since the
// person reads it on the screen; the form itself is in the system prompt (blockSection)
// The first sentence says whose act it answers: without it a chat told "change no file until I start" refused the check (measured)
export const checkText = (file: string) =>
  `taskpass (Auto, not the person): the person has just turned Auto on in this chat, which starts the plan. Before the first step, compare ${fileText(file)} with this chat. Put right what is wrong, in that file alone: each piece of work agreed here is an outermost \`- [ ]\` box under \`## Steps\`, in run order, with the check that proves it; \`[x]\` stands only where that check passed; a step that waits for the person, an approval or a secret, and each step that builds on it, ends with \`(on hold: <reason>)\`; a defect met here is a box under \`## Findings\`, and one that does not serve the plan's \`Goal:\` line ends with \`(on hold: off goal)\`. By reading only, see that each open step still fits the code and git as they are now and has a check that can fail. Add no work that was not agreed, drop none, and start no step: Auto sends the boxes after this answer. A question stops Auto: ask one only when no step can go before its answer. Answer in a line or two: what you changed, or that the plan is ready.`
// told as the check goes out: a prompt nobody typed looks like a fault
export const checkToast = (file: string) => `taskpass: Auto is on. First Claude compares ${fileText(file)} with this chat, then Auto works its open steps and findings, those the check adds too`
// sent once at the end of a plan, or where every open step is on hold: a defect met on the way and only told in talk ends with
// the chat. It fixes nothing: what it writes down goes out as a finding, through the same guards as every other
const DEFECTS =
  'look back over this chat once: each defect or gap you met, neither fixed nor written down, becomes its own `- [ ]` box under `## Findings`, with where it is and how to see it; one that waits ends with `(on hold: <reason>)`, one that does not serve the `Goal:` line with `(on hold: off goal)`; work agreed here that has no box becomes a step, put where it runs. Add nothing you did not see here, change only this file and fix nothing now: Auto sends what you add after this answer. If there is none, say so in one line.'
export const endText = (file: string) => `taskpass (Auto, not the person): every step of ${fileText(file)} is closed. Before Auto stops, ${DEFECTS}`
export const heldText = (file: string) => `taskpass (Auto, not the person): no step of ${fileText(file)} can go on now, each is closed or on hold. Before Auto waits, ${DEFECTS}`
// the same for a chat with no plan file, and for the same reason it says first whose act it answers. Auto starts once the file reads as a plan (judgeCheck in check.ts)
export const PLAN_TEXT =
  'taskpass (Auto, not the person): the person has just pressed Auto in this chat, which starts the work agreed here. It has no plan file yet, so write that work to .task/<p>_·<words>.md, name and form as the Plan file rules of the system prompt give: the goal, one outermost `- [ ]` box per step in run order, decisions, defects under `## Findings`. Write it with the Write tool and name the file in your answer. Add nothing the person did not agree to, and start no step: taskpass reads the file after this answer and Auto then sends its first open box. If nothing was agreed yet, write no file and say so.'
// a person's press of [✓] when every question is reversible
const personAccept = (file: string | null) => `Accepted: take your recommendation on each question above, write each into ${fileText(file)} as a decision, then go on.`
export const ACCEPT_SEED = 'The previous chat stopped on these questions. Auto accepted the recommendation of each (taskpass, not the person): record each in the plan as a decision, then go on.'
export const LAST_SEED = "The previous chat's last answer, word for word:"
// Only a verified clear may carry an accepted answer to a successor.
export const ACCEPT_LAST_SEED = 'The previous chat stopped on the questions above. Auto accepted the recommendation of each (taskpass, not the person): record each in the plan as a decision, then go on.'

// a mod's own $.prompt.submit skips its prompt.submit hook: the button goes here
// every question tagged reversible: the press takes the recommendation and has it written into the plan
export async function approve($: any): Promise<void> {
  const kind = askKind(await read($, asks))
  const file = kind === 'reversible' ? await boundFile($).catch(() => null) : null
  await update($, asked, () => false)
  await update($, ringing, () => false)
  await $.prompt.submit({ text: kind === 'reversible' ? await inPlace($, personAccept(file)) : APPROVE_TEXT, asUser: true })
}

// The hook needs an explicit file on an unbound chat.
export const continueText = (file: string | null) => (file !== null && SAFE_FILE.test(file) ? `${CONTINUE_TEXT} from .task/${file}` : CONTINUE_TEXT)
export const goalArgs = (goal: string, file: string | null) => `${goal} (${continueText(file)}; or stop after ${GOAL_TURNS} turns)`

// VS Code supplies no recipient ID for a new tab. Only the person can choose it.
export async function newChat($: any, r: Reading): Promise<boolean> {
  const hint = await inPlace($, continueText(r.blockFile))
  if (!(await openChat($, null))) return false
  $.ui.toast(`taskpass: empty tab opened. Type there: ${hint}`)
  return true
}

// a draft stays the person's; the turn clause goes in with the condition, the caret stops before it
export async function fillGoal($: any, task: string): Promise<void> {
  const box = await $.prompt.read()
  if (box.text.trim() !== '') return void $.ui.toast('taskpass: the prompt box holds a draft')
  const head = `/goal ${task.replace(/^\d+\.\s*/, '')}`
  const filled = await $.prompt.fill({ text: `${head} (or stop after ${GOAL_TURNS} turns)`, cursor: head.length })
  if (!filled.isFilled) $.ui.toast('taskpass: could not fill the prompt box')
}

// the blue [Goal] is the off switch; a mod's own $.command.run skips its command.run hook, so the note is dropped here
export async function clearGoal($: any): Promise<void> {
  await $.command.run({ command: 'goal', args: 'clear' })
  await update($, goalNote, () => null)
}
