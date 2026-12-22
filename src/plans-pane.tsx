// The Open plans window: this project's open plans, read on a press. A press of one names it in the prompt box and sends nothing.
import { atom, read, update } from 'claude-code'
import type { Atom } from 'claude-code'

import type { PlanRow, PlansView } from '../types'
import { HELP_BLUE } from './icons.ts'
import { boundFile, findTaskDir } from './place.ts'
import { isPlanFile, sanePlans } from './plans.ts'
import { continueText } from './send.ts'
import { cutWords } from './text.ts'

// what the window shows; written only by a press
const plans: Atom<PlansView | null> = atom({ plugin: 'taskpass', key: 'plans' } as const, null)

export const PLANS_PANE = 'plans'
// the reader stops itself at 10 s and says cut; its line is 40 rows of at most 77 + 3 × 120 characters of text
const READ_TIMEOUT_MS = 15_000
const MAX_STDOUT = 100_000
const NONE: PlansView = { at: 0, rows: [], open: 0, waiting: 0, plans: 0, files: 0, read: 0, bad: 0, cut: false, mine: null, error: null }
const NOT_READ = 'Could not read the plans. It needs Node.js 22.18 or newer on your PATH.'

// one listing of the folder, in a program of its own (scripts/open-plans.mjs says why); null when it gave no answer in its bounds
async function runReader($: any, dir: string, mine: string | null): Promise<PlansView | null> {
  try {
    const r = await $.process.run(['node', `${$.plugin.root}/scripts/open-plans.mjs`, '--dir', dir, ...(mine !== null ? ['--mine', mine] : [])], { timeoutMs: READ_TIMEOUT_MS })
    if (r.exitCode !== 0 || typeof r.stdout !== 'string' || r.stdout.length > MAX_STDOUT) return null
    const v = sanePlans(JSON.parse(r.stdout))
    return v === null ? null : { ...v, mine, error: null }
  } catch {
    return null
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
    const view = dir === null ? NONE : ((await runReader($, dir, mine)) ?? { ...NONE, error: NOT_READ })
    await update($, plans, () => view)
  } finally {
    reading = false
  }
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

function ago(ms: number): string {
  const m = Math.floor(ms / 60_000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m} min ago`
  const h = Math.floor(m / 60)
  return h < 48 ? `${h} h ago` : `${Math.floor(h / 24)} d ago`
}
const doing = (r: PlanRow) => (r.ask !== undefined ? `waits for you: ${r.ask}` : r.next !== undefined ? r.next : `on hold: ${r.hold ?? '-'}`)
const s = (n: number) => (n === 1 ? '' : 's')

// under this many columns a plan takes two lines: name and count, then the text
const WIDE = 60
const MAX_NAME = 28
// the cells a surface draws around a button's label
const BUTTON = 4

export async function drawPlans($: any, e: any): Promise<any> {
  const { Box, Button, Text } = $.ui.resolve(e)
  const v = await read($, plans)
  const w = (e.props as { bodyColumns?: unknown }).bodyColumns
  // the pane's width {20..400} columns, 60 when unknown
  const cols = typeof w === 'number' && Number.isFinite(w) ? Math.min(400, Math.max(20, Math.floor(w))) : 60
  const wide = cols >= WIDE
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
  const rows = v.rows.map(r => ({
    r,
    name: cutWords(r.file.replace(/\.md$/, ''), wide ? MAX_NAME : cols - 2 - BUTTON),
    count: `${r.done}/${r.total}`,
    side: r.file === v.mine ? 'this chat' : r.ask !== undefined ? '' : ago(v.at - r.at),
  }))
  const width = (of: (x: (typeof rows)[number]) => string) => Math.max(0, ...rows.map(x => of(x).length))
  const nameW = width(x => x.name) + BUTTON
  const countW = width(x => x.count)
  const sideW = width(x => x.side)
  const room = wide ? Math.max(10, cols - 2 - nameW - countW - sideW - 4) : cols - 2
  const more = v.open - v.rows.length
  const moreWait = v.waiting - v.rows.filter(r => r.ask !== undefined).length
  return (
    <Box flexDirection="column">
      <Box justifyContent="space-between">
        <Text bold>Open plans · this project</Text>
        {v.error === null ? <Text dimColor>{`${v.open} of ${v.plans}`}</Text> : null}
      </Box>
      {v.error !== null ? <Text color="warning">{v.error}</Text> : null}
      {v.error === null && v.open === 0 ? <Text dimColor>No open plan in this project.</Text> : null}
      {rows.map(({ r, name, count, side }) => {
        const mark = r.ask !== undefined ? <Text color="error">❓</Text> : r.file === v.mine ? <Text color={HELP_BLUE}>●</Text> : <Text> </Text>
        const text = <Text dimColor={r.ask === undefined && r.file !== v.mine}>{cutWords(doing(r), room)}</Text>
        const button = (
          <Button key={`plan-${r.file}`} onPress={() => void fillPlan($, r.file).catch(() => $.ui.toast('taskpass: could not fill the prompt box'))}>
            {name}
          </Button>
        )
        return wide ? (
          <Box key={`plan-row-${r.file}`} columnGap={1}>
            <Box width={2} flexShrink={0}>{mark}</Box>
            <Box width={nameW} flexShrink={0}>{button}</Box>
            <Box width={countW} flexShrink={0}><Text>{count}</Text></Box>
            <Box flexGrow={1}>{text}</Box>
            {side !== '' ? <Text dimColor>{side}</Text> : null}
          </Box>
        ) : (
          <Box key={`plan-row-${r.file}`} flexDirection="column">
            <Box columnGap={1} flexWrap="wrap">
              <Box width={2} flexShrink={0}>{mark}</Box>
              {button}
              <Text>{count}</Text>
              {side !== '' ? <Text dimColor>{side}</Text> : null}
            </Box>
            <Box paddingLeft={2}>{text}</Box>
          </Box>
        )
      })}
      {more > 0 ? <Text dimColor>{`+${more} more open plan${s(more)}${moreWait > 0 ? `, ${moreWait} of them wait for you` : ''}`}</Text> : null}
      {v.cut ? <Text color="warning">{`Cut: ${v.read} of ${v.files} files were read, the newest first.`}</Text> : null}
      {v.bad > 0 ? <Text color="warning">{`${v.bad} file${s(v.bad)} could not be read`}</Text> : null}
      <Box>{refresh}</Box>
    </Box>
  )
}
