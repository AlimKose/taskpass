// The handoff of a running chat: the notes that ask for it, the save, and the last answer kept for the next chat.
import { atom, read, update } from 'claude-code'
import type { Atom } from 'claude-code'

import type { BandSettings, Seen } from '../types'
import { bind, claimLease, drivenByOther, noCas } from './bind.ts'
import { lastTurnAnswer, saneSeen, seenOf } from './block.ts'
import { boundFile, findTaskDir } from './place.ts'
import { atOf, DEFAULTS, prune, seenKey } from './store.ts'
import { oneLine, SAFE_FILE, shQuote } from './text.ts'

// one value under one key: the plugin scan wants each file that reads or writes a state value to name it in a const of its own
const settings: Atom<BandSettings> = atom({ plugin: 'taskpass', key: 'settings' } as const, DEFAULTS)

const lastSeen: Atom<Seen | null> = atom({ plugin: 'taskpass', key: 'lastSeen' } as const, null)
// the session id already sent the mid-turn note: once a chat, a /clear starts a new id
const midTold: Atom<string | null> = atom({ plugin: 'taskpass', key: 'midTold' } as const, null)
export const HANDOFF_TEXT = 'HANDOFF'
const writer = (root: string) => `${root.split('\\').join('/')}/scripts/handoff-write.mjs`
// CLAUDE_PLUGIN_ROOT is not set in the Bash tool (https://code.claude.com/docs/en/plugins-reference), so a command the model runs
// carries the path itself
const writerCall = (root: string) => `node ${shQuote(writer(root))}`
// mark = what starts a question line, the question_mark option
export const blockSection = (mark: string) => ({
  id: 'taskpass:turn-block',
  scope: 'session',
  text: [
    '# Handoff line',
    'In the main chat, when this chat works from a .task/<work>.md file and this turn moved that work (something done, decided or measured) or you stop to wait for an answer, make the very last line of your final message, after any question, one line of this form:',
    '<!-- handoff .task/<work>.md Where: <state> Next: <next step and first command> Pitfall: <or -> Open question: <or -> -->',
    'It is saved as the handoff block and hidden from the screen, so it costs no tool call and no extra turn; do not write the block with a tool for this. Numbers from measurements only, under 1000 characters, no `-->` inside. The file must exist. Where names ready test artifacts by path (a build folder, a URL, a script) so the next chat does not build them again. Next is a step still to do, never one this chat already did or one nobody asked for. Skip the line when nothing moved, when this turn already wrote the block through handoff-write.mjs, and in subagents. Never mention it.',
    // here once, not in every continue: the system prompt is cached, a seed is paid on each step
    '# Auto run',
    "A prompt that reads `continue from .task/<work>.md: <step>`, or one whose taskpass note says Auto is on, comes from an Auto run of the taskpass plugin, which after each answer sends by itself the Next of that answer's handoff line, else the next open step. Do not ask whether to go on, and do not ask which way to take when the choice can be undone: decide from the plan's decisions and the industry standard, and write each such decision into the plan file. End on a question only for what the person must decide: prod, anything outward-facing (push, publish, a message to someone), money, a missing secret or credential, an irreversible delete. A question stops the run until the person answers.",
    // the model tags, taskpass never reads the question's meaning; an untagged question waits as before
    `In a chat that works from a .task file, put each question to the person on a line of its own at the very end of the answer, start the line with \`${mark}\` and one tag: \`${mark} [reversible]\` when the choice can be undone, else the first that fits of \`[prod]\`, \`[outward]\` (push, publish, a message to someone), \`[money]\`, \`[secret]\` (a missing secret or credential), \`[delete]\` (irreversible), \`[person]\` (needs the person's own account, device, browser or eyes). A question that asks for the person's own sign-off (a goal confirmation, a Definition of Ready, a manual test, any box that wants their words quoted) is \`[person]\`, never \`[reversible]\`. When the person opted in, taskpass accepts the recommendation of an answer whose every question is [reversible] and says so in its next prompt.`,
    // a deferred step is marked in the plan, so Auto sends it no empty turn
    'When the person defers a step, or it waits on a gate or a date, end that step\'s `- [ ]` line in the plan file with `(on hold: <reason>)` in the same turn (reason at most 80 characters, no parentheses); Auto skips a held step. Remove the marker once it is free.',
    // findings apart from the steps, so the step count stays the plan's
    'Write each finding (a defect or gap met along the way, not a step of the plan) as a `- [ ]` box under a `## Findings` heading of the plan file, never among the steps; taskpass counts it apart and Auto sends findings only once every step is closed or held.',
    // a fix plan written as plain bullets leaves the badge still and Auto with nothing to send
    'When the plan gains work (a fix plan, a review\'s items, a sequence of tasks), write each item as its own outermost `- [ ]` box among the steps, in the order to run, never as a plain bullet, a numbered line or a box nested under another: taskpass counts and Auto sends only outermost boxes. Tick each `[x]` when it is done.',
  ].join('\n'),
}) as const
// a full chat is where a lost handoff costs most: there the line is due on every answer
const OVER_TEXT =
  'taskpass: message context passed the threshold. End this answer with the handoff line of the system prompt even if nothing moved; skip it only if this chat has no .task file.'
// an unbound chat past the threshold is the one a new chat cannot continue (30 of 639 such chats in 30 days wrote no handoff,
// measured): the line names a new file and saveBlock makes it, so no tool call and no extra turn
const overNewText = (root: string) =>
  'taskpass: message context passed the threshold and taskpass knows no .task file for this chat. If the chat works from one, write its block with `' + writerCall(root) + ' .task/<file>` (a handoff line naming an existing file is not saved for a chat taskpass has not bound). If not and a new chat would have work to continue from here, name a new file in the line, .task/<short-kebab-name>.md, at most 20 characters before .md, with no date and no number in the name: taskpass creates it. Skip the line only when nothing is left to continue.'
// the over note rides on a prompt, so a turn that crosses the threshold has none until the next one. This one goes on a tool
// result and asks for the block now: a person who stops the turn to go on in a new chat needs it on disk before the turn ends
const midBlock = (root: string, file: string) => `printf 'Where: …\\nNext: …\\nPitfall: …\\nOpen question: …\\n' | ${writerCall(root)} .task/${file} --supersede`
const midText = (root: string, file: string | null) =>
  [
    'taskpass: message context passed the threshold in the middle of this turn. The person may stop the turn and go on in a new chat, so save the work to disk now, then carry on with the task. This is wanted mid-work.',
    file !== null
      ? `This chat's file is .task/${file}. Write its block: ${midBlock(root, file)}`
      : `taskpass knows no .task file for this chat. If the chat works from one, use it; else Write .task/<short-kebab-name>.md (at most 20 characters before .md, no date, no number) with the goal, "- [ ]" steps and decisions. Then write its block: ${midBlock(root, '<name>.md')}`,
    'Then put "saved: .task/<name>.md" on its own line in your text, so the person can copy it. Write the block again the same way after each later finished step. Skip all of this only when a new chat would have nothing to continue.',
  ].join(' ')
const MAX_SEEN_KEYS = 40
export async function keepSeen($: any, seen: Seen | null): Promise<void> {
  const key = seenKey(await $.session.id())
  if (seen === null) return void (await $.store.delete(key))
  await $.store.set(key, { ...seen, at: await $.clock.now() })
  await prune($, 'seen:', atOf, MAX_SEEN_KEYS, MAX_SEEN_KEYS - 10)
}
// the engine names the chat's transcript, <session id>.jsonl; read only when neither the atom
// nor the store holds the answer (an answer from before a reload or before this code): one stat and one read of at most
// MAX_TRANSCRIPT_BYTES {1..64 MB}, on a press only, never on a turn
const MAX_TRANSCRIPT_BYTES = 64 * 1024 * 1024
const SAFE_SID = /^[A-Za-z0-9-]{1,64}$/
async function transcriptAnswer($: any, sid: string): Promise<string | null> {
  const path = (await $.session.info()).transcriptPath
  if (!SAFE_SID.test(sid) || typeof path !== 'string' || path.split(/[\\/]/).pop() !== `${sid}.jsonl`) return null
  const st = await $.fs.stat(path).catch(() => null)
  if (st === null || !(st.size > 0) || st.size > MAX_TRANSCRIPT_BYTES) return null
  return lastTurnAnswer(await $.fs.read(path).catch(() => null))
}
// this chat's last answer: the atom, else the store copy a reload left, else the chat's own transcript
export async function seenNow($: any, file: string | null): Promise<Seen | null> {
  const kept = await read($, lastSeen)
  if (kept !== null) return kept
  const sid: string = await $.session.id()
  const stored = saneSeen(await $.store.get(seenKey(sid)).catch(() => null))
  if (stored !== null) return stored
  return seenOf(await transcriptAnswer($, sid).catch(() => null), file)
}
// msg read now, not from the last turn's reading: a /clear in between must not carry the old count
export async function isOver($: any): Promise<boolean> {
  try {
    const u = await $.session.usage({ breakdown: 'summary' })
    const row = u.context?.breakdown?.categories?.find((c: { name: string; kind: string }) => c.kind === 'used' && c.name === 'Messages')
    const s = await read($, settings)
    return s.mode !== 'off' && typeof row?.tokens === 'number' && row.tokens >= s.threshold
  } catch {
    return false
  }
}
export async function overNote($: any): Promise<string | null> {
  try {
    if (!(await isOver($))) return null
    const file = await boundFile($)
    return file !== null && SAFE_FILE.test(file) ? `${OVER_TEXT} This chat's file is .task/${file}.` : overNewText(String($.plugin.root))
  } catch {
    return null
  }
}

// told once is the common case past the threshold and costs one state read. The plain usage call is free and messages
// never exceed the total, so the breakdown is counted only once the total reaches the threshold
export async function midNote($: any): Promise<string | null> {
  try {
    const id: string = await $.session.id()
    if ((await read($, midTold)) === id) return null
    const total = (await $.session.usage()).context?.tokens
    if (typeof total !== 'number' || total < (await read($, settings)).threshold || !(await isOver($))) return null
    // two calls of one step end together: the claim is the atom's own update
    let first = false
    await update($, midTold, (v: string | null) => {
      first = v !== id
      return id
    })
    if (!first) return null
    const file = await boundFile($)
    return midText(String($.plugin.root), file !== null && SAFE_FILE.test(file) ? file : null)
  } catch {
    return null
  }
}

// the format and the archive stay in handoff-write; the text is the model's, so it goes on stdin, never in argv. A file this
// chat holds is replaced at the same HEAD, or twelve blocks a chat fill the archive; another file's block may be a parallel
// chat's
export async function saveBlock($: any, block: { file: string; body: string }): Promise<void> {
  const dir = await findTaskDir($)
  if (dir === null) {
    await $.ui.toast('taskpass: handoff not saved, no .task folder found')
    return
  }
  const held = await boundFile($)
  // I1 I4: the bound file's block is replaced by its driver alone; a chat that does not hold the lease saves nothing, not even
  // an archive-append. The claim is the check, at the act
  if (held === block.file && (await claimLease($, block.file)) === null) {
    await $.ui.toast(noCas ? "taskpass: handoff not saved: this Claude Code's store has no versioned write, so no chat can hold a plan's lease" : `taskpass: handoff not saved: .task/${block.file} is driven by another chat`)
    return
  }
  // I1 I2: a bound chat's line naming another file saves an archive-append there, never into a file another chat drives: the
  // newest block of a driven plan is its driver's
  if (held !== null && held !== block.file && (await drivenByOther($, block.file))) {
    await $.ui.toast(`taskpass: handoff not saved: .task/${block.file} is driven by another chat, and this chat is bound to .task/${held}`)
    return
  }
  // I2: model text alone never binds or saves into an existing file. An unbound chat saves its line only into the new file
  // overNewText asked for, which the writer would refuse, so it is made here; any other line of it gets one toast
  const path = `${dir}/${block.file}`
  if (held === null) {
    if (!(await isOver($)) || (await $.fs.stat(path).catch(() => null)) !== null) {
      await $.ui.toast(`taskpass: handoff not saved: the line names .task/${block.file}, and this chat is not bound to it`)
      return
    }
    await $.fs.write(path, `# ${block.file.replace(/\.md$/, '')}\n`)
  }
  const argv = ['node', writer(String($.plugin.root)), `.task/${block.file}`, ...(held === block.file ? ['--supersede'] : [])]
  const ran = await $.process.run(argv, { cwd: dir.replace(/[\\/]\.task$/, ''), stdin: block.body, timeoutMs: 10_000 })
  if (ran.exitCode !== 0) await $.ui.toast(`taskpass: handoff not saved: ${oneLine(ran.stderr).slice(0, 160)}`)
  // a line that names another file than the bond is saved there and the bond stays; an unbound chat here made the new file
  else if (held === null) await bind($, block.file)
}
