// The Open plans window: this project's open plans, read on a press. A press of one names it in the prompt box and sends nothing.
import { atom, read, update } from 'claude-code'
import type { Atom } from 'claude-code'

import type { PlanRow, PlansView } from '../types'
import { planHolders } from './bind.ts'
import { HELP_BLUE } from './icons.ts'
import { boundFile, findTaskDir } from './place.ts'
import { noteLine } from './note.ts'
import { isPlanFile, noteText, sanePlans, splitPlans, waits } from './plans.ts'
import { continueText } from './send.ts'
import { cutWords } from './text.ts'

// what the window shows; written only by a press
const plans: Atom<PlansView | null> = atom({ plugin: 'taskpass', key: 'plans' } as const, null)

// whether the fold of the plans put aside is open; closed in each new chat
const asideOpen: Atom<boolean> = atom({ plugin: 'taskpass', key: 'plansAside' } as const, false)

export const PLANS_PANE = 'plans'
// the reader stops itself at 10 s and says cut; its line is 40 rows of at most 77 + 3 × 120 characters of text
const READ_TIMEOUT_MS = 15_000
const MAX_STDOUT = 100_000
const NONE: PlansView = { at: 0, rows: [], open: 0, waiting: 0, plans: 0, files: 0, read: 0, bad: 0, cut: false, mine: null, error: null }
// why the window has no plans, said by its cause. Node.js is named only where it is the cause: in step 20b of the plan "It needs
// Node.js 22.18" stood over a module error on Node.js 24 and sent the person the wrong way
const NOT_READ = 'Could not read the plans'
const NEEDS_NODE = 'It needs Node.js 22.18 or newer on your PATH.'
const OLD_NODE = `${NOT_READ}. ${NEEDS_NODE}`
const NO_START = `${NOT_READ}: Node.js did not start. ${NEEDS_NODE}`
const NO_ANSWER = `${NOT_READ}: the reader gave no answer in ${READ_TIMEOUT_MS / 1000} s.`
const BAD_ANSWER = `${NOT_READ}: the reader's answer was not in its form.`
// a Node.js that does not run TypeScript ends on this error (https://nodejs.org/api/errors.html#err_unknown_file_extension)
const OLD_NODE_ERROR = /ERR_UNKNOWN_FILE_EXTENSION|Unknown file extension/
// the reader's error is text from another program: its first MAX_ERR_READ {1..4000} characters are looked at, one line of
// at most MAX_ERR_SHOWN {1..120} characters is shown, control characters out
const MAX_ERR_READ = 4_000
const MAX_ERR_SHOWN = 120
function readerError(exitCode: unknown, stderr: unknown): string {
  const text = typeof stderr === 'string' ? stderr.slice(0, MAX_ERR_READ) : ''
  if (OLD_NODE_ERROR.test(text)) return OLD_NODE
  const lines = text.split(/\r?\n/).map(l => l.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim()).filter(l => l !== '')
  // the line that names the error, not the place of it that Node.js prints first
  const line = lines.find(l => /^open-plans:|^\w*Error\b/.test(l)) ?? lines[0]
  return line === undefined ? `${NOT_READ}: the reader ended with exit ${typeof exitCode === 'number' ? exitCode : '?'}.` : `${NOT_READ}: ${cutWords(line, MAX_ERR_SHOWN)}`
}

// one listing of the folder, in a program of its own (scripts/open-plans.mjs says why); the error text when it gave no answer in
// its bounds. process.run rejects when the program cannot start and when it still runs at the timeout: the time tells them apart
async function runReader($: any, dir: string, mine: string | null): Promise<PlansView | string> {
  const from: number = await $.clock.now().catch(() => 0)
  let r: any
  try {
    r = await $.process.run(['node', `${$.plugin.root}/scripts/open-plans.mjs`, '--dir', dir, ...(mine !== null ? ['--mine', mine] : [])], { timeoutMs: READ_TIMEOUT_MS })
  } catch {
    const took: number = (await $.clock.now().catch(() => 0)) - from
    return took >= READ_TIMEOUT_MS ? NO_ANSWER : NO_START
  }
  try {
    if (r.exitCode !== 0) return readerError(r.exitCode, r.stderr)
    if (typeof r.stdout !== 'string' || r.stdout.length > MAX_STDOUT) return BAD_ANSWER
    const v = sanePlans(JSON.parse(r.stdout))
    return v === null ? BAD_ANSWER : { ...v, mine, error: null }
  } catch {
    return BAD_ANSWER
  }
}

// one read at a time: a press while one runs changes nothing
let reading = false
export async function loadPlans($: any): Promise<void> {
  if (reading) return
  reading = true
  try {
    const dir = await findTaskDir($)
    const mine = await boundFile($)
    const got = dir === null ? NONE : await runReader($, dir, mine)
    const read = typeof got === 'string' ? { ...NONE, error: got } : got
    // the chat of each plan but this chat's own, which the window calls "this chat"
    const who = dir === null ? null : await planHolders($, dir, read.rows.map(r => r.file).filter(f => f !== mine)).catch(() => null)
    const view = who === null ? read : { ...read, rows: read.rows.map(r => ({ ...r, ...(who.get(r.file) ?? {}) })) }
    await update($, plans, () => view)
  } finally {
    reading = false
  }
}

// Tasks on the VS Code row: both windows open, Open plans first, since the one opened last is in front and its tab stands to the
// right. Measured on 2.1.357: opening a window that is open already does not bring it to the front, so the other order leaves
// Open plans in front. The plans are read on this press, never on a draw
export async function openTasks($: any, tasksPane: string): Promise<void> {
  void $.ui.open({ id: PLANS_PANE, title: 'Open plans' })
  void $.ui.open({ id: tasksPane, title: 'Tasks' })
  await loadPlans($)
}

// the window opens at once and fills when the read is back
export async function openPlans($: any): Promise<void> {
  void $.ui.open({ id: PLANS_PANE, title: 'Open plans' })
  await loadPlans($)
}

// a draft stays the person's
async function fillPlan($: any, file: string): Promise<void> {
  if (!isPlanFile(file)) return
  const box = await $.prompt.read()
  if (box.text.trim() !== '') return void $.ui.toast('taskpass: the prompt box holds a draft')
  const filled = await $.prompt.fill({ text: continueText(file) })
  if (!filled.isFilled) $.ui.toast('taskpass: could not fill the prompt box')
}

// the plan's note line, with the note it has, for the person to change and send: taskpass writes it at their Enter (note.ts)
async function fillNote($: any, r: PlanRow): Promise<void> {
  if (!isPlanFile(r.file)) return
  const box = await $.prompt.read()
  if (box.text.trim() !== '') return void $.ui.toast('taskpass: the prompt box holds a draft')
  const filled = await $.prompt.fill({ text: noteLine(r.file, noteText(r.note, r.due)) })
  if (!filled.isFilled) $.ui.toast('taskpass: could not fill the prompt box')
}
// after a note was written: the window is read again only if it was read before
export async function reloadPlans($: any): Promise<void> {
  if ((await read($, plans)) !== null) await loadPlans($)
}

function ago(ms: number): string {
  const m = Math.floor(ms / 60_000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m} min ago`
  const h = Math.floor(m / 60)
  return h < 48 ? `${h} h ago` : `${Math.floor(h / 24)} d ago`
}
const doing = (r: PlanRow) => (r.ask !== undefined ? `waits for you: ${r.ask}` : r.next !== undefined ? r.next : `on hold: ${r.hold ?? '-'}`)
const s = (n: number) => (n === 1 ? '' : 's')
// the plan's own note, a line under its row: "due" once its day has come
const noteOf = (r: PlanRow) => (r.note === undefined && r.due === undefined ? null : `${r.came === true ? 'due ' : 'note: '}${noteText(r.note, r.due)}`)

// under this many columns a plan takes two lines: name and count, then the text
const WIDE = 60
const MAX_NAME = 28
// with chat names beside them the texts keep at least this many columns on the plan's line, else they get a line of their own
const MIN_TEXT = 20
const who = (r: PlanRow) => (r.chat === undefined ? '' : r.live === true ? `${r.chat} · live` : r.chat)
// the cells a surface draws around a button's label
const BUTTON = 4
// the note button of a row
const NOTE_W = 4 + BUTTON

export async function drawPlans($: any, e: any): Promise<any> {
  const { Box, Button, Text } = $.ui.resolve(e)
  const v = await read($, plans)
  const w = (e.props as { bodyColumns?: unknown }).bodyColumns
  // the pane's width {20..400} columns, 60 when unknown
  const cols = typeof w === 'number' && Number.isFinite(w) ? Math.min(400, Math.max(20, Math.floor(w))) : 60
  const refresh = (
    <Button key="plans-refresh" dimColor onPress={() => void loadPlans($).catch(() => {})}>
      Refresh
    </Button>
  )
  if (v === null) {
    return (
      <Box flexDirection="column">
        <Text dimColor>Reading the plans…</Text>
        <Box>{refresh}</Box>
      </Box>
    )
  }
  // the plans in work, a live chat's first; the ones put aside (a note, or no change for 7 days) under a fold that starts closed
  const parts = splitPlans(v.rows, v.at, v.mine)
  const isOpen = (await read($, asideOpen)) === true
  const listed = [...parts.main, ...(isOpen ? parts.aside : [])]
  const build = (wide: boolean) =>
    listed.map(r => ({
      r,
      name: cutWords(r.file.replace(/\.md$/, ''), wide ? MAX_NAME : cols - 2 - BUTTON),
      count: `${r.done}/${r.total}`,
      // a live chat is said even on a plan that waits for the person; a waiting plan's age is not
      side: r.file === v.mine ? 'this chat' : [who(r), r.ask !== undefined || r.live === true ? '' : ago(v.at - r.at)].filter(x => x !== '').join(' · '),
    }))
  type Row = ReturnType<typeof build>[number]
  const width = (all: Row[], of: (x: Row) => string) => Math.max(0, ...all.map(x => of(x).length))
  const left = (all: Row[]) => cols - 2 - (width(all, x => x.name) + BUTTON) - width(all, x => x.count) - width(all, x => x.side) - 4 - (NOTE_W + 1)
  const named = listed.some(r => r.chat !== undefined)
  const wide = cols >= WIDE && (!named || left(build(true)) >= MIN_TEXT)
  const rows = build(wide)
  const nameW = width(rows, x => x.name) + BUTTON
  const countW = width(rows, x => x.count)
  const room = wide ? Math.max(10, left(rows)) : cols - 2
  const more = v.open - v.rows.length
  const moreWait = v.waiting - v.rows.filter(waits).length
  const fold = parts.aside.length === 0 ? null : (
    <Box key="fold-aside-row">
      <Button key="fold-aside" dimColor onPress={() => void update($, asideOpen, o => o !== true).catch(() => {})}>
        {`${isOpen ? '▾' : '▸'} Put aside ${parts.aside.length}`}
      </Button>
    </Box>
  )
  const draw = ({ r, name, count, side }: Row) => {
    const mark = r.ask !== undefined ? <Text color="error">❓</Text> : r.came === true ? <Text color="warning">▸</Text> : r.file === v.mine ? <Text color={HELP_BLUE}>●</Text> : <Text> </Text>
    const edit = (
      <Button key={`note-${r.file}`} dimColor onPress={() => void fillNote($, r).catch(() => $.ui.toast('taskpass: could not fill the prompt box'))}>
        note
      </Button>
    )
    const said = noteOf(r)
    const note = said === null ? null : (
      <Box paddingLeft={3}>
        <Text dimColor={r.came !== true} color={r.came === true ? 'warning' : undefined}>{cutWords(said, Math.max(10, cols - 4))}</Text>
      </Box>
    )
    const text = <Text dimColor={r.ask === undefined && r.file !== v.mine}>{cutWords(doing(r), room)}</Text>
    const button = (
      <Button key={`plan-${r.file}`} onPress={() => void fillPlan($, r.file).catch(() => $.ui.toast('taskpass: could not fill the prompt box'))}>
        {name}
      </Button>
    )
    return wide ? (
      <Box key={`plan-row-${r.file}`} flexDirection="column">
      <Box columnGap={1}>
        <Box width={2} flexShrink={0}>{mark}</Box>
        <Box width={nameW} flexShrink={0}>{button}</Box>
        <Box width={countW} flexShrink={0}><Text>{count}</Text></Box>
        <Box width={NOTE_W} flexShrink={0}>{edit}</Box>
        <Box flexGrow={1}>{text}</Box>
        {side !== '' ? <Text dimColor={r.live !== true} color={r.live === true ? 'success' : undefined}>{side}</Text> : null}
      </Box>
      {note}
      </Box>
    ) : (
      <Box key={`plan-row-${r.file}`} flexDirection="column">
        <Box columnGap={1} flexWrap="wrap">
          <Box width={2} flexShrink={0}>{mark}</Box>
          {button}
          <Text>{count}</Text>
          {edit}
          {side !== '' ? <Text dimColor={r.live !== true} color={r.live === true ? 'success' : undefined}>{side}</Text> : null}
        </Box>
        <Box paddingLeft={2}>{text}</Box>
        {note}
      </Box>
    )
  }
  return (
    <Box flexDirection="column">
      <Box justifyContent="space-between">
        <Text bold>Open plans · this project</Text>
        {v.error === null ? <Text dimColor>{`${v.open} of ${v.plans}`}</Text> : null}
      </Box>
      {v.error !== null ? <Text color="warning">{v.error}</Text> : null}
      {v.error === null && v.open === 0 ? <Text dimColor>No open plan in this project.</Text> : null}
      {[...rows.slice(0, parts.main.length).map(draw), fold, ...rows.slice(parts.main.length).map(draw)]}
      {more > 0 ? <Text dimColor>{`+${more} more open plan${s(more)}${moreWait > 0 ? `, ${moreWait} of them wait for you` : ''}`}</Text> : null}
      {v.cut ? <Text color="warning">{`Cut: ${v.read} of ${v.files} files were read, the newest first.`}</Text> : null}
      {v.bad > 0 ? <Text color="warning">{`${v.bad} file${s(v.bad)} could not be read`}</Text> : null}
      <Box>{refresh}</Box>
    </Box>
  )
}
