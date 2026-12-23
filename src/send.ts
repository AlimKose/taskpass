// The prompts taskpass sends or puts in the box: a continue, an accept, a goal, a new chat's first prompt.
import { atom, read, update } from 'claude-code'
import type { Atom } from 'claude-code'

import type { Handover, Reading } from '../types'
import { askKind } from './block.ts'
import { behindNote, seenNow } from './handoff.ts'
import { DOC_READ, DOC_RUN, LIVE } from './legacy.mjs'
import { ownDirty, ownNote, UNKNOWN_OWN_NOTE } from './own.ts'
import { boundFile, homeDir, inOrder } from './place.ts'
import { headOf } from './plan.ts'
import { openChat } from './platform.ts'
import { dropCarry, dropHandover, putHandover, sendCarry } from './store.ts'
import { NL, plain, SAFE_FILE } from './text.ts'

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
  const rest = name === null ? step : step.replace(new RegExp(`(?:(?<![\\w.-])\\.task[\\\\/]|(?<![\\w./\\\\-]))${name}(?![\\w-]|[./\\\\]\\w)`, 'g'), ' ')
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
// It also asks if the plan holds: a long run on a stale step or a wrong order costs far more than this one reading.
// The first sentence says whose act it answers: without it a chat told "change no file until I start" refused the check (measured)
export const checkText = (file: string) =>
  `taskpass (Auto, not the person): the person has just turned Auto on in this chat, which starts the plan. Before the first step, compare ${fileText(file)} with this chat. Every piece of work the person agreed to here is an outermost \`- [ ]\` box under \`## Steps\`, in run order, each with the check that proves it; \`[x]\` stands only where that check passed; a step that waits ends with \`(on hold: <reason>)\`; every defect met here is a box under \`## Findings\`. Steps written in another form become boxes. Then check the plan itself, by reading only: each open step still fits the code and git as they are now, needs no step below it, starts from files and commands that exist, and has a check that can fail; one that needs the person, an approval or a secret is on hold, and so is each step that builds on it. Look at a closed box again only where an open step builds on it. Correct what is wrong in the file and name each correction in your answer. Add no work the person did not agree to, and take nothing out without saying so. Change only ${fileText(file)} and start no step: after this answer Auto sends the open boxes one after another, perhaps with nobody there to ask. A question stops Auto: ask one only when no step can go before its answer; what a step on hold needs from the person is said as a plain statement. If the file already matches and holds, say so in one line.`
// told as the check goes out: a prompt nobody typed looks like a fault
export const checkToast = (file: string) => `taskpass: Auto is on. First Claude compares ${fileText(file)} with this chat, then Auto works its open steps and findings, those the check adds too`
// sent once at the end of a plan, or where every open step is on hold: a defect met on the way and only told in talk ends with
// the chat. It fixes nothing: what it writes down goes out as a finding, through the same guards as every other
const DEFECTS =
  'look back over this chat once: each defect or gap you met, neither fixed nor written down, becomes its own `- [ ]` box under `## Findings`, with where it is and how to see it; one that waits ends with `(on hold: <reason>)`. Add nothing you did not see here, change only this file and fix nothing now: Auto sends what you add after this answer. If there is none, say so in one line.'
export const endText = (file: string) => `taskpass (Auto, not the person): every step of ${fileText(file)} is closed. Before Auto stops, ${DEFECTS}`
export const heldText = (file: string) => `taskpass (Auto, not the person): no step of ${fileText(file)} can go on now, each is closed or on hold. Before Auto waits, ${DEFECTS}`
// the same for a chat with no plan file, and for the same reason it says first whose act it answers. Auto starts once the file reads as a plan (judgeCheck in check.ts)
export const PLAN_TEXT =
  'taskpass (Auto, not the person): the person has just pressed Auto in this chat, which starts the work agreed here. It has no plan file yet, so write that work to .task/<short-kebab-name>.md in the form the Plan file rules of the system prompt give: the goal, one outermost `- [ ]` box per step in run order, decisions, defects under `## Findings`. Write it with the Write or Edit tool and name the file in your answer. Add nothing the person did not agree to, and start no step: taskpass reads the file after this answer and Auto then sends its first open box. If nothing was agreed yet, write no file and say so.'
// a person's press of [✓] when every question is reversible
const personAccept = (file: string | null) => `Accepted: take your recommendation on each question above, write each into ${fileText(file)} as a decision, then go on.`
export const ACCEPT_SEED = 'The previous chat stopped on these questions. Auto accepted the recommendation of each (taskpass, not the person): record each in the plan as a decision, then go on.'
export const LAST_SEED = "The previous chat's last answer, word for word:"
// the last line of what [New chat] carries: the new chat goes on with the old one's recommendations. It is sent only when the
// answer asked nothing; after a question it waits in the box, so one Enter takes them and any edit overrides (a prod question still
// needs a sentence that names prod)
const CONTINUE_RECS = 'Continue with your recommendations.'
export const ACCEPT_LAST_SEED = 'The previous chat stopped on the questions above. Auto accepted the recommendation of each (taskpass, not the person): record each in the plan as a decision, then go on.'

// a mod's own $.prompt.submit skips its prompt.submit hook: the button goes here
// every question tagged reversible: the press takes the recommendation and has it written into the plan
export async function approve($: any): Promise<void> {
  const kind = askKind(await read($, asks))
  const file = kind === 'reversible' ? await boundFile($).catch(() => null) : null
  await update($, asked, () => false)
  await update($, ringing, () => false)
  await $.prompt.submit({ text: kind === 'reversible' ? personAccept(file) : APPROVE_TEXT, asUser: true })
}

// names the handoff file: handoff-inject alone picks the repo's newest block, which may be a parallel chat's
export const continueText = (file: string | null) => (file !== null && SAFE_FILE.test(file) ? `${CONTINUE_TEXT} from .task/${file}` : CONTINUE_TEXT)
export const goalArgs = (goal: string, file: string | null) => `${goal} (${continueText(file)}; or stop after ${GOAL_TURNS} turns)`

// a goal cannot go through the URL, only SAFE_FILE text can: the click hands it over the way Auto does. With a last answer the
// click hands over what Auto's renewal does, the answer's Next, the answer word for word, the files left and CONTINUE_RECS, and
// the new chat sends it; an answer that ended on a question waits in the box. The bare URL lands in the focused window, the one just
// clicked: no ?windowId, so no router clash either
export async function newChat($: any, r: Reading): Promise<boolean> {
  const cwd: string = await homeDir($)
  const at: number = await $.clock.now()
  await sendCarry($, cwd, at)
  const seen = r.blockGoal === null && r.blockFile !== null ? await seenNow($, r.blockFile) : null
  if (seen !== null) {
    const next = await stepOut($, r.blockFile, seen.next, r.steps?.next ?? null)
    const head = next !== null && !namesProd(next, r.blockFile) ? `${continueText(r.blockFile)}: ${next}` : continueText(r.blockFile)
    const own = await ownDirty($)
    const note = own === null ? UNKNOWN_OWN_NOTE : ownNote(own)
    const behind = await behindNote($, r.blockFile)
    const ask = seen.asks.length > 0
    const text = [head, ...(seen.last !== '' ? [LAST_SEED, seen.last] : []), ...[note, behind].filter(x => x !== ''), CONTINUE_RECS].join(NL)
    const handover: Handover = {
      cwd,
      at,
      text,
      goal: null,
      file: r.blockFile,
      ...(ask ? { fill: true as const } : {}),
      ...(own !== null && own.files.length > 0 ? { own: own.files } : {}),
    }
    await putHandover($, handover)
    if (await openChat($, null)) return true
    await dropHandover($, handover)
    await dropCarry($, cwd)
    return false
  }
  if (r.blockGoal === null) {
    if (await openChat($, continueText(r.blockFile))) return true
    await dropCarry($, cwd)
    return false
  }
  const handover: Handover = { cwd, at, text: continueText(r.blockFile), goal: goalArgs(r.blockGoal, r.blockFile), file: r.blockFile }
  await putHandover($, handover)
  if (await openChat($, null)) return true
  await dropHandover($, handover)
  await dropCarry($, cwd)
  return false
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
