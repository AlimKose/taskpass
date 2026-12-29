// What taskpass draws: the row above the prompt and the Sound, Help, Context and Tasks panes.
import { runningCount } from './running.ts'
import { atom, read, update } from 'claude-code'
import type { Atom } from 'claude-code'

import type { Above, AutoChat, AutoLog, BandSettings, Check, CpuView, CtxView, Folds, Hold, Mode, Reading, Renew, Running, SoundCfg, Steps, TaskItem } from '../types'
import { answerFresh, pressFree, setLimit, toggleAuto } from './auto.ts'
import { askKind, fresh } from './block.ts'
import { CHECK_PCT, CHECK_TEXT, checkWait, planFault, planReady } from './check.ts'
import { countUse, num, showContext, USE_DAYS } from './context.ts'
import { cpuColor, cpuText } from './cpu.ts'
import { HANDOFF_TEXT } from './handoff.ts'
import { BADGE_H, checkMark, HELP_BLUE, LOGO, LOGO_H, LOGO_W, RING, RING_H, RING_W, runBadge, tasksAlarm } from './icons.ts'
import { autoLastText, holdText, holdWord, stopText } from './log.ts'
import { drawPlans, openPlans, openTasks } from './plans-pane.tsx'
import { notWindows } from './platform.ts'
import { approve, clearGoal, continueText, fillGoal, newChat } from './send.ts'
import { setAuto, setSettings } from './settings.ts'
import { playTone, setSound, SOUND_DEFAULTS, stepVol, TONES, VOL_STEP, volOf } from './sound.ts'
import { AUTO_DEFAULTS, autoCount, DEFAULTS, MAX_PICKS, STEPS } from './store.ts'
import { age, cutWords, k, since } from './text.ts'

// one value under one key: the plugin scan wants each file that reads or writes a state value to name it in a const of its own
const reading = atom({ plugin: 'taskpass', key: 'reading' } as const, null)
const settings: Atom<BandSettings> = atom({ plugin: 'taskpass', key: 'settings' } as const, DEFAULTS)
const soundCfg: Atom<SoundCfg> = atom({ plugin: 'taskpass', key: 'sound' } as const, SOUND_DEFAULTS)
const cpu: Atom<CpuView | null> = atom({ plugin: 'taskpass', key: 'cpu' } as const, null)
const soundFail: Atom<boolean> = atom({ plugin: 'taskpass', key: 'soundFail' } as const, false)
const ringing: Atom<boolean> = atom({ plugin: 'taskpass', key: 'ringing' } as const, false)
const autoChat: Atom<AutoChat> = atom({ plugin: 'taskpass', key: 'autoChat' } as const, AUTO_DEFAULTS)
const goalNote = atom({ plugin: 'taskpass', key: 'goal' } as const, null)
const running: Atom<Running[]> = atom({ plugin: 'taskpass', key: 'running' } as const, [])
const ticked: Atom<number> = atom({ plugin: 'taskpass', key: 'ticked' } as const, 0)
const asks: Atom<string[]> = atom({ plugin: 'taskpass', key: 'asks' } as const, [])
const asked: Atom<boolean> = atom({ plugin: 'taskpass', key: 'asked' } as const, false)
const holding: Atom<Hold | null> = atom({ plugin: 'taskpass', key: 'holding' } as const, null)
const crons: Atom<number> = atom({ plugin: 'taskpass', key: 'crons' } as const, 0)
const movedOn: Atom<boolean> = atom({ plugin: 'taskpass', key: 'movedOn' } as const, false)
const check: Atom<Check | null> = atom({ plugin: 'taskpass', key: 'check' } as const, null)
const driver: Atom<string | null> = atom({ plugin: 'taskpass', key: 'driver' } as const, null)
const autoLast: Atom<AutoLog | null> = atom({ plugin: 'taskpass', key: 'autoLast' } as const, null)
const boxesGone: Atom<{ file: string; n: number } | null> = atom({ plugin: 'taskpass', key: 'boxesGone' } as const, null)
const folds: Atom<Folds | null> = atom({ plugin: 'taskpass', key: 'folds' } as const, null)
const ctxView: Atom<CtxView | null> = atom({ plugin: 'taskpass', key: 'context' } as const, null)
const above: Atom<Above | null> = atom({ plugin: 'taskpass', key: 'above' } as const, null)

const MOVED_TOAST = 'taskpass: the new tab is empty. Name the plan there to continue. A prompt sent here brings this button back.'
export const SOUND_PANE = 'sound'
export const ABOVE_TITLE: Record<Above, string> = { plans: 'Open plans', sound: 'Sound', help: 'taskpass help' }
// one On: a value stored as Always or Over before reads as it. A press stores 'over', the word a chat on an older version reads
// and draws closest; a new word would be out of bounds there and take the person's threshold and renew choice with it
const MODE_LABEL: Record<Mode, string> = { all: 'On', over: 'On', off: 'Off' }
export const flipMode = (s: BandSettings): BandSettings => ({ ...s, mode: s.mode === 'off' ? 'over' : 'off' })
export const nextStep = (s: BandSettings): BandSettings => ({ ...s, threshold: STEPS[(STEPS.indexOf(s.threshold) + 1) % STEPS.length] ?? DEFAULTS.threshold })
export const nextMax = (a: AutoChat): AutoChat => ({ ...a, max: MAX_PICKS.find(m => m > a.max) ?? MAX_PICKS[0]! })
export const flipAccept = (a: AutoChat): AutoChat => {
  const { accept, ...rest } = a
  return accept === true ? rest : { ...rest, accept: true }
}
// not "New chat": that is the label of the button that opens one now
const RENEWS: Renew[] = ['tab', 'clear']
const RENEW_LABEL: Record<Renew, string> = { tab: 'New tab', clear: 'Clear' }
export const TASKS_PANE = 'tasks'
export const HELP_PANE = 'help'
// the words of /taskpass (command.ts)
export const USAGE = `Usage: /taskpass auto on|off · limit ${MAX_PICKS.join('|')} · threshold ${STEPS.map(n => n / 1000).join('|')} · accept on|off · findings on|off · cpu on|off · on|off · plan · sound · help`
// one line per item of taskpass: the hover row and the [?] pane read this table
const HELP = [
  { id: 'logo', name: 'Logo', text: 'taskpass: works through a plan step by step, across as many chats as it takes. Start: turn the mode On, ask for the work, read the plan Claude writes, then press Auto.' },
  { id: 'ctx', name: 'c', text: 'Tokens the model reads on every turn: the whole context. Click to see what fills it, item by item, and what could be cut; the list is read when you click and is not sent to Claude.' },
  { id: 'msg', name: 'm', text: 'Conversation tokens. A new chat drops these; the colour warns at the threshold.' },
  { id: 'cpu', name: 'cpu', text: 'CPU this chat and all it started took of the whole machine between the last two looks, about 30 seconds apart. One look serves every open chat. Yellow: 25% or more in three looks in a row; red: 50%. A dash: not known yet. A command that starts and ends between two looks is not counted. /taskpass cpu on and /taskpass cpu off switch it for every chat; off until you do. Windows only.' },
  { id: 'age', name: 'h', text: 'Age of the newest handoff block of this chat\'s .task file. Claude saves one at the end of an answer; past the threshold, with none newer than the last commit, Save handoff stands here.' },
  { id: 'handoff', name: 'Save handoff', text: 'Click to ask this chat to write its handoff block now. Shows in place of h past the threshold, while the newest block is older than the last commit or there is none.' },
  { id: 'mode', name: 'On / Off', text: "This chat's mode; a click changes no other chat. Off, the default after an install: taskpass says and starts nothing, no plan rule, no notes, no buttons, no Auto; it still keeps the chat's record, its plan file, title and saved handoff. On, the first thing to press: Claude writes work of more than one step as a plan file, and the buttons are here." },
  { id: 'step', name: '300k', text: "This chat's threshold in conversation tokens. Click to change it, 50k to 400k. A new chat in this folder starts from the last value clicked here; a chat Auto or a button hands over to keeps this one." },
  { id: 'oto', name: 'Auto n/max', text: 'When on, this chat works its plan file. After each answer under the threshold the next open "- [ ]" step is sent, in the order of the file, then the open findings, 3 in a row at most: then it waits for a prompt of yours, or /taskpass findings on lets all of this plan go; past it Clear can continue automatically and a new tab waits for your prompt; it stops at the last step, once Claude was asked for defects it had not written down, after 3 turns with no step closed, or after as many steps with no prompt of yours as the number you picked. After that many new chats in a day it waits for the next UTC day. A file with no boxes only opens a new chat at the threshold. It renews only when the handoff is fresh and nothing runs; files the chat left uncommitted are named to the next chat as its own. Auto ready: the last answer left a plan Auto can read, and a press sends its next step at once. With no "ready" the chat first compares its plan file with what you agreed and with the code as it is now, and the text shows it: red, yellow while Claude works on the plan, three green flashes once taskpass reads it as a plan, then the steps go. What holds a run shows here, with one toast. Grey with no count: this chat is bound to no plan file; a press takes the plan its last handoff line named, or asks for one, and starts once it is ready; when it cannot, a message says why.' },
  { id: 'max', name: '+', text: 'Click to pick the limit of this plan: 5, 10, 25, 50 or 100. It counts two things: the steps Auto sends with no prompt of yours between them, and the new chats it opens in a day. The button shows the larger of the two; a prompt of yours starts the steps over. At the limit of chats Auto waits for the new UTC day, or goes on a few seconds after you raise the number.' },
  { id: 'renew', name: 'New tab / Clear', text: "New tab opens an empty chat. Type the continuation shown here in the tab you choose. Clear continues in this worker only after verifying both sessions. When a job or draft prevents clearing, a new tab stays empty." },
  { id: 'accept', name: '☐ Accept', text: "Tick to let Auto take Claude's suggestion when every question of an answer is tagged [reversible]: taskpass says so in its next prompt, Claude writes it into the plan as a decision and the run goes on (past the threshold in a fresh chat). Off by default, per plan file. Never on a question under the sign for you alone (❓), one tagged prod, outward, money, secret, delete or person, one with no tag, or one that names prod." },
  { id: 'goal', name: 'Goal', text: 'Puts /goal in the prompt box to finish and send; an open task does the same with its text. Blue: a goal runs, click to clear it.' },
  { id: 'tasks', name: 'Tasks d/t · ⚠n', text: 'Opens this chat\'s plan: done/total steps, the current one, what waits, and ⚠ open findings (boxes under ## Findings). Open plans, the tab beside it, lists every open plan of this project. Always here; "-": no plan file yet. Red, with a flash each 3 s: taskpass cannot follow the plan, because Auto cannot read its steps, the file cannot be read or open boxes left it. "n boxes gone": open boxes left the file in the last turn with no [x], hold or move; Claude is told on the next prompt.' },
  { id: 'plans', name: 'Plans', text: 'In a fullscreen terminal a click on the step count under the prompt: opens Open plans, every open plan of this project with its next step, when it last changed and the chat that holds it, marked live while that chat is at work, and the note you left on it; note beside a plan puts its note line in the prompt box, and at your Enter taskpass writes it into the plan file with no turn of Claude. In VS Code the same window opens from Tasks.' },
  { id: 'newchat', name: 'New chat', text: "Opens an empty tab. This chat shows the continuation to type in the tab you choose. No answer, goal or settings are sent." },
  { id: 'busy', name: 'Red dot count', text: 'Commands, subagents and workflows running for this chat. Hover to see them with their time; the Tasks pane lists them too.' },
  { id: 'ok', name: '✓', text: 'Claude asked and gave its recommendation: click to approve it; when every question is tagged [reversible] it is also written into the plan. Hidden on a prod question and on one tagged outward, money, secret, delete or person: those are yours to type or do.' },
  { id: 'answer', name: 'Clear & answer', text: 'Past the threshold, when Claude stopped on a question: clears this chat and puts the handoff file, the question word for word and the files it left uncommitted in the prompt box. Type your answer and send it; the work goes on in a fresh context.' },
  { id: 'sound', name: '♪', text: 'Opens the Sound pane: turn the turn-end sound on or off and pick its tone; a pick plays once. A subagent that reports while others still work plays nothing; the last one does. Off until you turn it on; one value for every chat, whatever the mode. Windows only.' },
  { id: 'ring', name: 'Alarm clock ×', text: "Rings when a turn ends or Claude waits for you, in every mode; turns taskpass sent itself under Auto raise none. Press × or send your next prompt to stop it." },
  { id: 'help', name: '?', text: 'Shows this list.' },
  { id: 'command', name: '/taskpass', text: 'The same by typing, at any width and while Claude works: auto on, auto off, limit 5 to 100, threshold 50 to 400, accept on, accept off, findings on, findings off, cpu on, cpu off, on, off, plan, sound, help. The answer is a short message on the screen; nothing is sent to Claude.' },
] as const
// the API sizes space in whole cells and VS Code refuses Text size; a thin space is the narrowest gap it can draw
const GAP = '\u2009'
// cells between the items of a pane: a quarter, was a half
const PANE_GAP = 0.25
// the row: cells between its groups, between two lines of a narrow row, and between a frame and what it holds
const ROW_GAP = 1
const ROW_LINE_GAP = 0.25
const FRAME_PAD = 0.43
// 3 px from a frame to what it holds: at the sides all of it (0.43 of a 7 px cell); above and below 1 px (0.06 of a line), since VS Code's
// new look puts 2 px round each button. With none of our own it would add 4 there
const FRAME_PAD_Y = 0.06
// the edge VS Code gives an input field, one for every frame: the Auto button alone says if Auto is on
const FRAME = 'promptBorder'

// the step count is the one Auto reads (readSteps, outermost boxes, findings apart), the box count only for a file readSteps
// does not read; the warning part only while a finding is open; the handoff Next row adds one
export function stepCount(t: Reading['tasks'], s: Steps | null): string {
  if (t === null && s === null) return '-'
  const done = s !== null ? s.done : (t?.done ?? 0)
  const total = (s !== null ? s.done + s.open : (t?.total ?? 0)) + (t?.handoffNext != null ? 1 : 0)
  return `${done}/${total}`
}
function tasksBadge(t: Reading['tasks'], s: Steps | null, gone: number): string {
  if (t === null && s === null) return 'Tasks -'
  const warn = s?.findings !== undefined && s.findings.open > 0 ? ` · ⚠${s.findings.open}` : ''
  const left = gone > 0 ? ` · ${gone} ${gone === 1 ? 'box' : 'boxes'} gone` : ''
  return `Tasks ${stepCount(t, s)}${warn}${left}`
}

async function noTab($: any, file: string | null): Promise<void> {
  await $.ui.toast((await notWindows($)) !== null ? `taskpass: a new chat tab opens by itself on Windows only: open one and type: ${continueText(file)}` : 'taskpass: could not open a new chat')
}

// a press of Auto, on the row, in the corner or by /taskpass
export async function pressAuto($: any, idleNow: boolean): Promise<void> {
  const bound = ((await read($, reading)) as Reading | null)?.blockFile != null
  if (bound && (await read($, movedOn))) return void $.ui.toast(MOVED_TOAST)
  if (bound) return toggleAuto($, idleNow)
  const why = await pressFree($, idleNow, (await read($, check)) !== null)
  if (why !== null) $.ui.toast(`taskpass: Auto did not start: ${why}`)
}

export async function drawRow($: any, e: any, next: any): Promise<any> {
  const r = await read($, reading)
  if (e.props.hasSurvey || r === null) return next(e)
  const s = await read($, settings)
  const snd = await read($, soundCfg)
  const load = await read($, cpu)
  const ring = await read($, ringing)
  const a = await read($, autoChat)
  const g = await read($, goalNote)
  const goalOn = g?.running === true && g.startedAt === r.startedAt
  // Off: the row keeps its figures and the mode button, so a click turns taskpass back on for this chat
  const off = s.mode === 'off'
  const auto = !off
  const bound = r.blockFile !== null

  const ui = $.ui.resolve(e)
  const { Box, Button, Text } = ui
  // the terminal has no Svg
  const Svg = 'Svg' in ui ? ui.Svg : null
  // a terminal has no hint: a long text over the row at each touch of the pointer moves the screen (Ali 2026-12-23), [?] has them
  // a keyed Box lights its hint; the hints sit above the row, so a row added there leaves the row under the pointer in place
  const vscode = e.surface === 'vscode'
  const tip = (id: string, node: any) => (
    <Box key={`tip-${id}`} {...(vscode ? { hover: { scope: `tip-${id}` } } : {})}>
      {node}
    </Box>
  )
  // a terminal Button is [ label ]: with the row's buttons that is mostly brackets and a second line. Plain there: the label
  // alone, the focus and the pointer still invert it
  const plain = vscode ? undefined : true
  // a terminal has one text size, so the row cannot be smaller there: its labels are lower case and what is calm is dim
  const low = (label: string) => (vscode ? label : label.toLowerCase())
  // what taskpass does for the chat, not what it measures
  const acts = vscode && !off
  const over = r.msg !== null && r.msg >= s.threshold
  const hot = r.msg !== null && r.msg >= 2 * s.threshold
  const ctxText = r.tokens !== null ? `c ${k(r.tokens)}` : r.percent !== null ? `c ${Math.round(r.percent)}%` : 'c -'
  const msgText = r.msg !== null ? `m ${k(r.msg)}` : 'm -'
  const handoffAge = r.blockAt !== null ? `h ${age(r.at - r.blockAt)}` : 'h -'
  const quiet = r.agents === 0
  // the same test that hides [New chat]: a block the next chat could not go on from
  const saveDue = !off && over && quiet && !fresh(r)
  const rows = await read($, running)
  const busy = runningCount(rows, r.agents)
  // the badge's hover row names what runs, with its time, as the pane does; the badge itself takes no press
  const now = await read($, ticked)
  const busyRows = [r.agents > 0 ? `${r.agents} subagent${r.agents > 1 ? 's' : ''}` : null, ...rows.map((x, i) => `${i + 1}. ${x.label} · ${since(now - x.startedAt)}`)].filter(x => x !== null)
  const busyHint = busyRows.length > 0 ? `Running: ${busyRows.join('  ·  ')}` : HELP.find(item => item.id === 'busy')!.text
  // a Stop hook can send the turn on: the button waits until it really ended
  const askNow = askKind(await read($, asks))
  const ask = !off && (await read($, asked)) && !e.props.isWorking && askNow !== 'protected' && askNow !== 'person'
  // past the threshold a question is better answered in a fresh context; prod too, since the answer is typed
  const answer = acts && bound && over && !e.props.isWorking && (await read($, asks)).length > 0
  const badge = busy > 0 && vscode ? runBadge(busy) : null
  // the Auto hover row: where the plan is, what stopped it, what it waits for
  const st = r.steps
  const total = st !== null ? st.open + st.done : 0
  const hold = await read($, holding)
  const gone = await read($, boxesGone)
  const drv = hold === 'driver' ? await read($, driver) : null
  const lastRenewal = autoLastText(await read($, autoLast), r.at)
  const autoNow = [
    st !== null && total > 0 ? `Step ${Math.min(st.done + 1, total)}/${total}${st.held ? `, ${st.held} on hold` : ''}` : null,
    total > 0 && r.run?.why ? `stopped: ${stopText(r.run, r.run.why)}` : null,
    a.on && hold !== null ? (hold === 'driver' && drv !== null ? `${holdText(hold, st)} (driver: ${drv})` : holdText(hold, st)) : null,
    a.on && busy > 0 ? `waiting: ${busy} running` : null,
    a.on && r.run !== null && !r.run.why && r.run.sent > 0 ? `${r.run.sent} of ${a.max} steps sent with no prompt of yours` : null,
    lastRenewal,
  ].filter(x => x !== null)
  const autoHelp = HELP.find(item => item.id === 'oto')!.text
  // the plan check a press of Auto started: its text stands in the button's place until the plan is ready
  const c: Check | null = auto ? await read($, check) : null
  const wait = checkWait(c, hold !== null ? holdText(hold, st) : null, e.props.isWorking === true, busy, await read($, crons))
  const mark = c !== null && Svg !== null ? checkMark(c.step === 'fault' ? null : CHECK_PCT[c.step], wait?.short) : null
  const moved = bound && (await read($, movedOn))
  // off, and a press sends the first step with no check before it
  const ready = auto && bound && !a.on && c === null && (await planReady($, st))
  const onAuto = () => void pressAuto($, !e.props.isWorking).catch(() => {})
  // Tasks is there with no press of Auto, and red where taskpass cannot follow the plan: Auto cannot read its steps, open boxes left
  // it in the last turn, or the file itself is gone, a link or too big
  const fault = bound ? planFault(st, c?.step === 'fault') : null
  const lost = gone !== null && r.tasks !== null && gone.file === r.tasks.file ? gone.n : 0
  const unread = bound && st === null
  const tasksText = tasksBadge(r.tasks, bound ? st : null, lost)
  const alarm = (fault !== null || lost > 0 || unread) && Svg !== null ? tasksAlarm(tasksText) : null
  // what a group holds stays on one line, so a narrow row breaks between two groups. A frame in VS Code alone: a terminal
  // border takes two more rows
  const line = { flexWrap: 'nowrap', flexShrink: 0, alignItems: 'center' } as const
  const framed = vscode ? { ...line, borderStyle: 'round', borderColor: FRAME, paddingX: FRAME_PAD, paddingY: FRAME_PAD_Y } : line
  const bar = () => <Text dimColor>{`${GAP}│${GAP}`}</Text>
  const tasksHint =
    fault !== null ? `Red: ${holdText(fault, st)}. Press Auto and Claude puts the plan in order. `
    : unread ? `Red: taskpass cannot read .task/${r.blockFile}: it is gone, held by another program, a link or too big. Auto waits. `
    : lost > 0 ? `Red: ${lost === 1 ? 'an open box' : `${lost} open boxes`} left the plan in the last turn; Claude is told on your next prompt. ` : ''
  const autoHint = moved ? `This plan went on in the next chat; its switch is there. ${lastRenewal !== null ? `${lastRenewal}. ` : ''}${autoHelp}` : c !== null ? `Plan check: ${wait?.text ?? CHECK_TEXT[c.step]}. × turns Auto off. ${autoHelp}` : bound && autoNow.length > 0 ? `${autoNow.join(' · ')}. ${autoHelp}` : autoHelp
  const save = () =>
    tip(
      'handoff',
      <Button plain={plain} key="handoff" variant="primary" onPress={() => void update($, ringing, () => false).then(() => $.prompt.submit({ text: HANDOFF_TEXT, asUser: true }))}>
        {low('Save handoff')}
      </Button>,
    )
  const okay = () =>
    tip(
      'ok',
      <Button plain={plain} key="ok" variant="primary" onPress={() => void approve($)}>
        ✓
      </Button>,
    )
  // a terminal has taskpass in its status row (corner.tsx); above the prompt is only a press that speaks for the person: that takes a
  // real Button
  if (e.surface === 'terminal') {
    const open = await read($, above)
    if (!saveDue && !ask && open === null) return next(e)
    const row = saveDue || ask ? (
      <Box key="row" columnGap={ROW_GAP}>
        {saveDue ? save() : null}
        {ask ? okay() : null}
      </Box>
    ) : null
    if (open === null) return row
    // the window of a click in the corner that Claude Code did not place (openAbove in corner.tsx): the same drawing, here
    const body = open === 'plans' ? await drawPlans($, e) : open === 'sound' ? await drawSound($, e) : await drawHelp($, e)
    return (
      <Box flexDirection="column">
        <Box key="band-top" columnGap={ROW_GAP}>
          {open !== 'plans' ? <Text bold>{ABOVE_TITLE[open]}</Text> : null}
          <Button plain={plain} key="band-close" onPress={() => void update($, above, () => null).catch(() => {})}>× close</Button>
        </Box>
        {body}
        {row}
      </Box>
    )
  }
  return (
    <Box flexDirection="column">
      {(vscode ? HELP : []).map(item => (
        <Box key={`hint-${item.id}`} display="none" hover={{ scope: `tip-${item.id}`, display: 'flex' }}>
          <Text dimColor>{item.id === 'mode' ? `Now ${MODE_LABEL[s.mode]}. ${item.text}` : item.id === 'handoff' && r.blockAt !== null ? `Now ${handoffAge}. ${item.text}` : item.id === 'cpu' && load !== null && load.n !== null ? `Now ${load.n} ${load.n === 1 ? 'process' : 'processes'}, ${load.mb} MB of memory. ${item.text}` : item.id === 'busy' ? busyHint : item.id === 'oto' ? autoHint : item.id === 'tasks' ? `${tasksHint}${item.text}` : item.text}</Text>
        </Box>
      ))}
      <Box key="row" flexWrap="wrap" alignItems="center" columnGap={ROW_GAP} rowGap={ROW_LINE_GAP}>
        <Box key="row-now" {...line}>
          {Svg !== null ? tip('logo', <Svg source={LOGO} alt="taskpass" width={LOGO_W} height={LOGO_H} />) : null}
          {Svg !== null ? <Text>{' '}</Text> : null}
          {tip(
            'ctx',
            <Button plain={plain} key="ctx" dimColor onPress={() => void showContext($).catch(() => {})}>
              {ctxText}
            </Button>,
          )}
          <Text dimColor> · </Text>
          {tip(
            'msg',
            <Text color={hot ? 'error' : over ? 'warning' : 'text'} bold={over} dimColor={!vscode && !over ? true : undefined}>
              {msgText}
            </Text>,
          )}
          {load !== null ? <Text dimColor> · </Text> : null}
          {load !== null ? tip('cpu', <Text color={cpuColor(load)} dimColor={cpuColor(load) === undefined}>{cpuText(load)}</Text>) : null}
          {off ? null : <Text dimColor> · </Text>}
          {off ? null : saveDue ? (
            save()
          ) : (
            tip('age', <Text dimColor>{handoffAge}</Text>)
          )}
        </Box>
        <Box key="row-mode" {...framed}>
          {tip(
            'mode',
            <Button plain={plain} key="mode" dimColor onPress={() => setSettings($, flipMode)}>
              {low(MODE_LABEL[s.mode])}
            </Button>,
          )}
          {off ? null : <Text dimColor> · </Text>}
          {off ? null : tip(
            'step',
            <Button plain={plain}
              key="step"
              dimColor
              onPress={() => setSettings($, nextStep)}
            >
              {k(s.threshold)}
            </Button>,
          )}
        </Box>
        {/* whole while Auto is off: a press of Auto can send at once, so its settings are set first. The limit and Accept
            belong to the plan file, so a chat with none has neither */}
        {auto ? (
          <Box key="row-auto" {...framed}>
            {tip(
              'oto',
              mark !== null && Svg !== null ? (
                <Box alignItems="center">
                  <Svg source={mark.source} alt={mark.alt} width={mark.width} height={BADGE_H} />
                  <Text>{GAP}</Text>
                  <Button plain={plain} key="oto" dimColor onPress={onAuto}>
                    ×
                  </Button>
                </Box>
              ) : moved ? (
                <Button plain={plain} key="oto" variant="secondary" dimColor onPress={onAuto}>
                  {low('Auto: next chat')}
                </Button>
              ) : bound ? (
                <Button plain={plain} key="oto" variant={a.on ? 'primary' : 'secondary'} dimColor={!a.on} onPress={onAuto}>
                  {low(`${a.on && hold !== null && !e.props.isWorking ? `Hold: ${holdWord(hold, await read($, autoLast))}` : `Auto${ready ? ' ready' : ''}`} ${autoCount(a, r.at, r.run)}`)}
                </Button>
              ) : (
                <Button plain={plain} key="oto" variant="secondary" dimColor onPress={onAuto}>
                  {low('Auto')}
                </Button>
              ),
            )}
            {bound && !moved
              ? tip(
                  'max',
                  <Button plain={plain}
                    key="max"
                    dimColor
                    onPress={() => setLimit($, nextMax)}
                  >
                    +
                  </Button>,
                )
              : null}
            {vscode ? bar() : null}
            {vscode ? tip(
              'renew',
              <Button plain={plain} key="renew" dimColor onPress={() => setSettings($, x => ({ ...x, renew: RENEWS[(RENEWS.indexOf(x.renew) + 1) % RENEWS.length] ?? DEFAULTS.renew }))}>
                {RENEW_LABEL[s.renew]}
              </Button>,
            ) : null}
            {bound && !moved ? bar() : null}
            {bound && !moved
              ? tip(
                  'accept',
                  // one button, lit while ticked as Auto is while on; patch-font.mjs makes its text green by this key
                  <Button plain={plain}
                    key="accept"
                    variant={a.accept === true ? 'primary' : 'secondary'}
                    dimColor={a.accept !== true}
                    onPress={() => setAuto($, flipAccept)}
                  >
                    {low(a.accept === true ? '☑ Accept' : '☐ Accept')}
                  </Button>,
                )
              : null}
          </Box>
        ) : null}
        {acts
          ? tip(
              'goal',
              <Button plain={plain} key="goal" variant={goalOn ? 'primary' : 'secondary'} dimColor={!goalOn} onPress={() => void (goalOn ? clearGoal($).catch(() => $.ui.toast('taskpass: could not clear the goal')) : fillGoal($, ''))}>
                Goal
              </Button>,
            )
          : null}
        {acts
          ? tip(
              'tasks',
              <Box alignItems="center">
                {alarm !== null && Svg !== null ? <Svg source={alarm.source} alt={tasksText} width={alarm.width} height={BADGE_H} /> : null}
                <Button plain={plain} key="tasks" dimColor onPress={() => void openTasks($, TASKS_PANE).catch(() => {})}>
                  {alarm !== null ? '▸' : tasksText}
                </Button>
              </Box>,
            )
          : null}
        {acts && fresh(r)
          ? tip(
              'newchat',
              <Button plain={plain}
                key="newchat"
                variant="primary"
                onPress={() => void newChat($, r).then(ok => (ok ? undefined : noTab($, r.blockFile)))}
              >
                {low('New chat')}
              </Button>,
            )
          : null}
        {ask ? okay() : null}
        {answer
          ? tip(
              'answer',
              <Button plain={plain} key="answer" variant="primary" onPress={() => void answerFresh($).catch(() => $.ui.toast('taskpass: could not clear and fill the prompt box'))}>
                {low('Clear & answer')}
              </Button>,
            )
          : null}
        <Box key="row-tools" {...line}>
          {/* the terminal draws no Tasks, so the open plans of the project open from the row there */}
          {!vscode && !off
            ? tip(
                'plans',
                <Button plain={plain} key="plans" dimColor onPress={() => void openPlans($).catch(() => {})}>
                  {bound ? stepCount(r.tasks, st) : low('Plans')}
                </Button>,
              )
            : null}
          {!vscode && !off ? <Text>{GAP}</Text> : null}
          {tip(
            'sound',
            <Button plain={plain} key="sound" dimColor={!snd.on} onPress={() => void $.ui.open({ id: SOUND_PANE, title: 'Sound' })}>
              ♪
            </Button>,
          )}
          {ring && vscode && Svg !== null ? <Text>{GAP}</Text> : null}
          {ring && vscode && Svg !== null
            ? tip(
                'ring',
                <Box alignItems="center">
                  <Svg source={RING} alt="turn ended" width={RING_W} height={RING_H} />
                  <Button plain={plain} key="ring" dimColor onPress={() => void update($, ringing, () => false)}>
                    ×
                  </Button>
                </Box>,
              )
            : null}
          {off ? null : <Text>{GAP}</Text>}
          {off ? null : tip(
            'help',
            <Button plain={plain} key="help" dimColor onPress={() => void $.ui.open({ id: HELP_PANE, title: 'taskpass help' })}>
              ?
            </Button>,
          )}
          {busy > 0 && !vscode ? <Text color="success"> · running {busy}</Text> : null}
          {busy > 0 && vscode ? <Text>{GAP}</Text> : null}
          {badge !== null && Svg !== null
            ? tip('busy', <Svg source={badge.source} alt={`running ${busy}`} width={badge.width} height={BADGE_H} />)
            : null}
        </Box>
      </Box>
    </Box>
  )
}

// the turn-end sound: a switch and the tone list; a pick plays that tone once, even with the switch off
export async function drawSound($: any, e: any): Promise<any> {
  const { Box, Button, Text } = $.ui.resolve(e)
  const c = await read($, soundCfg)
  const where = await notWindows($)
  if (where !== null) {
    return (
      <Box flexDirection="column">
        <Text>{`Sound is off: it plays through PowerShell on Windows, and this is ${where}.`}</Text>
      </Box>
    )
  }
  const failed = await read($, soundFail)
  return (
    <Box flexDirection="column">
      <Box marginBottom={PANE_GAP}>
        <Button key="snd-on" variant={c.on ? 'primary' : 'secondary'} onPress={() => void setSound($, x => ({ ...x, on: !x.on })).catch(() => {})}>
          {c.on ? '☑ Sound' : '☐ Sound'}
        </Button>
      </Box>
      <Box key="snd-vol-row" marginBottom={PANE_GAP}>
        <Button key="snd-vol-down" onPress={() => void stepVol($, -VOL_STEP).catch(() => {})}>−</Button>
        <Text key="snd-vol">{` Volume ${volOf(c)} % of system `}</Text>
        <Button key="snd-vol-up" onPress={() => void stepVol($, VOL_STEP).catch(() => {})}>+</Button>
      </Box>
      {failed ? <Text color="warning">The last tone did not play: PowerShell could not run or play it.</Text> : null}
      <Text dimColor>Tone, one for every chat. A click plays it.</Text>
      {TONES.map(t => (
        <Box key={`snd-row-${t.id}`}>
          <Button
            key={`snd-${t.id}`}
            dimColor={c.tone !== t.id}
            onPress={() => {
              void setSound($, x => ({ ...x, tone: t.id })).catch(() => {})
              playTone($, t.id, volOf(c))
            }}
          >
            {`${c.tone === t.id ? '●' : '○'} ${t.name}`}
          </Button>
        </Box>
      ))}
    </Box>
  )
}

export async function drawHelp($: any, e: any): Promise<any> {
  const { Box, Button, Text } = $.ui.resolve(e)
  // the corner has no room for the two settings of a plan's Auto: a terminal finds them here
  const file = e.surface === 'terminal' ? (((await read($, reading)) as Reading | null)?.blockFile ?? null) : null
  const a = await read($, autoChat)
  return (
    <Box flexDirection="column">
      {e.surface === 'terminal' ? (
        <Box key="help-usage" marginBottom={PANE_GAP}>
          <Text>{USAGE}</Text>
        </Box>
      ) : null}
      {file !== null ? (
        <Box key="help-auto" columnGap={ROW_GAP} marginBottom={PANE_GAP}>
          <Text dimColor>{`Auto of .task/${file}:`}</Text>
          <Button key="max" onPress={() => setLimit($, nextMax)}>{`limit ${a.max}`}</Button>
          <Button key="accept" onPress={() => setAuto($, flipAccept)}>{a.accept === true ? '☑ accept' : '☐ accept'}</Button>
        </Box>
      ) : null}
      {HELP.map(item => (
        <Box key={`help-${item.id}`} flexDirection="column" marginBottom={PANE_GAP}>
          <Text bold color={HELP_BLUE}>{item.name}</Text>
          <Text>{item.text}</Text>
        </Box>
      ))}
    </Box>
  )
}

// what fills the context, read on the press that opened the pane: the render itself reads only the stored view
export async function drawContext($: any, e: any): Promise<any> {
  const { Box, Button, Text } = $.ui.resolve(e)
  const v = await read($, ctxView)
  if (v === null) {
    return (
      <Box flexDirection="column">
        <Text dimColor>Reading the context…</Text>
      </Box>
    )
  }
  return (
    <Box flexDirection="column">
      <Text bold>{`${num(v.total)} of ${k(v.window)} tokens in use`}</Text>
      <Text dimColor>Estimates, read when you clicked; text that is not English reads a few percent low. Nothing here is sent to Claude.</Text>
      <Box marginBottom={PANE_GAP}>
        <Button key="ctx-refresh" dimColor onPress={() => void showContext($).catch(() => {})}>
          Refresh
        </Button>
        <Text>{GAP}</Text>
        <Button key="ctx-use" dimColor onPress={() => void countUse($).catch(() => {})}>
          {`Count ${USE_DAYS}-day use`}
        </Button>
      </Box>
      {v.use !== null ? (
        <Text dimColor>
          {v.use.files === 0
            ? `No transcripts of this folder in the last ${v.use.days} days (counted ${v.use.day}).`
            : `Calls: ${num(v.use.files)} transcripts of this folder, last ${v.use.days} days, counted ${v.use.day}${v.use.cut ? '; the newest only, the scan hit its cap' : ''}.`}
        </Text>
      ) : null}
      {v.error !== null ? <Text color="warning">{v.error}</Text> : null}
      {v.advice.length > 0 ? <Text bold color={HELP_BLUE}>What to look at</Text> : null}
      {v.advice.map((a, i) => (
        <Box key={`ctx-advice-${i}`} flexDirection="column" marginBottom={PANE_GAP}>
          <Text bold>{`${num(a.tokens)} tokens`}</Text>
          <Text>{a.text}</Text>
        </Box>
      ))}
      {v.groups.map(g => (
        <Box key={`ctx-group-${g.id}`} flexDirection="column" marginBottom={PANE_GAP}>
          {g.outside ? (
            <Text bold dimColor>{`${g.title} · ${num(g.tokens)} · loads on demand, outside the window`}</Text>
          ) : (
            <Text bold color={HELP_BLUE}>{`${g.title} · ${num(g.tokens)}`}</Text>
          )}
          {g.items.map((x, i) => (
            <Text key={`ctx-item-${g.id}-${i}`}>
              <Text dimColor>{`${num(x.tokens)}  `}</Text>
              <Text>{x.name}</Text>
              <Text dimColor>{`${x.note !== null ? ` · ${x.note}` : ''}${x.calls !== undefined ? ` · ${x.calls} call${x.calls === 1 ? '' : 's'}` : ''}`}</Text>
            </Text>
          ))}
          {g.more !== null ? <Text dimColor>{`+${g.more.n} more · ${num(g.more.tokens)}`}</Text> : null}
        </Box>
      ))}
    </Box>
  )
}

// the label column of the Tasks pane in cells; a pane under NARROW columns puts each label over its rows instead
const LABEL_COLS = 9
const NARROW = 36
const BAR_CELLS = 10
// one cell a step, over BAR_CELLS steps a share of them: a step done shows, and only a finished plan is full
function barOf(done: number, total: number): { full: string; rest: string } {
  const cells = Math.min(BAR_CELLS, total)
  const n = done >= total ? cells : done <= 0 ? 0 : Math.min(cells - 1, Math.max(1, Math.floor((done / total) * cells)))
  return { full: '█'.repeat(n), rest: '░'.repeat(cells - n) }
}

// where each open step goes: now = the box Auto works next and the open boxes around it, waiting = on hold or inside a step on
// hold, then = the rest. In file order every open box of a step before the current one that does not wait is around it. nested =
// its step is in the same part
type OpenRow = { t: TaskItem; i: number; nested: boolean }
function openParts(items: TaskItem[]): { now: OpenRow[]; then: OpenRow[]; waiting: OpenRow[] } {
  const parts: { now: OpenRow[]; then: OpenRow[]; waiting: OpenRow[] } = { now: [], then: [], waiting: [] }
  const cur = items.findIndex(t => t.now)
  let top = cur
  while (top > 0 && items[top]?.depth === 1) top--
  let step: { part: 'now' | 'then' | 'waiting'; held: boolean } | null = null
  items.forEach((t, i) => {
    if (t.done) return
    const held = t.hold !== undefined || (t.depth === 1 && step?.held === true)
    const part = held ? 'waiting' : i >= top && i <= cur ? 'now' : 'then'
    parts[part].push({ t, i, nested: t.depth === 1 && step?.part === part })
    if (t.depth !== 1) step = { part, held }
  })
  return parts
}

// the checklist of this chat's .task file: docks beside the chat from 800 px, above the prompt below it
export async function drawTasks($: any, e: any): Promise<any> {
  const { Box, Button, Text } = $.ui.resolve(e)
  const r = await read($, reading)
  const list = r?.tasks ?? null
  const file = r?.blockFile ?? null
  const g = await read($, goalNote)
  const goal = g !== null && g.startedAt === r?.startedAt ? g : null
  const rows = await read($, running)
  const clock = await read($, ticked)
  const f = await read($, folds)
  const isOpen = { done: f !== null && f.file === file && f.done, findings: f !== null && f.file === file && f.findings }
  const flip = (part: 'done' | 'findings') => {
    if (file === null) return
    void update($, folds, x => {
      const was = x !== null && x.file === file ? x : { file, done: false, findings: false }
      return { ...was, [part]: !was[part] }
    }).catch(() => {})
  }
  // the pane's width (20..400 columns, 60 when unknown); a one-line row is cut to it less the label and the mark
  const w = (e.props as { bodyColumns?: unknown }).bodyColumns
  const cols = typeof w === 'number' && Number.isFinite(w) ? Math.min(400, Math.max(20, Math.floor(w))) : 60
  const narrow = cols < NARROW
  const room = cols - 2 - (narrow ? 0 : LABEL_COLS)

  const done = r?.steps?.done ?? list?.done ?? 0
  const total = r?.steps != null ? r.steps.done + r.steps.open : (list?.total ?? 0)
  const bar = barOf(done, total)
  const { now, then, waiting } = openParts(list?.items ?? [])
  const doneRows = (list?.items ?? []).filter(t => t.done)
  const findings = list?.findings ?? []
  const fnd = r?.steps?.findings
  const found = findings.find(t => t.now)
  const next = list?.handoffNext ?? null
  // hidden counts the steps left out: the done ones go to Done, the open ones under the last open part
  const doneLeft = list !== null ? Math.max(0, list.done - doneRows.length) : 0
  const openLeft = list !== null ? Math.max(0, list.hidden - doneLeft) : 0
  const foundLeft = fnd !== undefined ? Math.max(0, fnd.total - findings.length) : 0
  const idle =
    list === null || now.length > 0 || found !== undefined || next !== null ? null
    : waiting.length > 0 ? 'every open step is on hold'
    : fnd !== undefined && fnd.open > 0 ? 'every open finding is on hold'
    : total > 0 ? 'every step is done'
    : 'every finding is closed'

  const more = (n: number) => (n > 0 ? <Text dimColor>{`+${n} more`}</Text> : null)
  const section = (id: string, label: string, bright: boolean, body: any) => (
    <Box key={`tasks-${id}`} flexDirection={narrow ? 'column' : 'row'} marginBottom={PANE_GAP}>
      <Box width={narrow ? undefined : LABEL_COLS} flexShrink={0}>
        <Text bold={bright} dimColor={!bright}>{label}</Text>
      </Box>
      <Box flexDirection="column" flexShrink={1}>{body}</Box>
    </Box>
  )
  // one element keeps the mark on the line of the text. Only the current step is bright; it and the step around it are in full, the
  // others are one line each, and a press fills the whole text
  const openRow = ({ t, i, nested }: OpenRow, whole: boolean) => (
    <Button key={`task-${i}`} dimColor={t.now !== true} onPress={() => void fillGoal($, t.text)}>
      {nested ? <Text>{'  '}</Text> : null}
      {t.now === true ? <Text color="error">● </Text> : <Text>{'  '}</Text>}
      {t.now === true ? <Text bold>{t.text}</Text> : <Text dimColor>{whole ? t.text : cutWords(t.text, room)}</Text>}
    </Button>
  )
  const heldRow = (key: string, t: TaskItem, nested: boolean) => (
    <Text key={key} dimColor>
      {nested ? <Text>{'  '}</Text> : null}
      <Text>⏸ </Text>
      <Text dimColor>{cutWords(t.text, room)}</Text>
      {t.hold !== undefined ? <Text dimColor>{` · on hold: ${t.hold}`}</Text> : null}
    </Text>
  )
  const doneRow = (key: string, t: TaskItem) => (
    <Text key={key} dimColor>
      <Text color="success">● </Text>
      <Text dimColor>{cutWords(t.text, room)}</Text>
    </Text>
  )
  return (
    <Box flexDirection="column">
      {file !== null ? (
        <Box flexWrap="wrap" justifyContent="space-between" columnGap={2}>
          <Text bold>{cutWords(r?.blockTitle ?? file.replace(/\.md$/i, ''), cols)}</Text>
          {total > 0 ? (
            <Text>
              <Text dimColor>{`${done}/${total}  `}</Text>
              <Text color="success">{bar.full}</Text>
              <Text dimColor>{bar.rest}</Text>
            </Text>
          ) : null}
        </Box>
      ) : null}
      {file !== null ? <Text dimColor>{`.task/${file}`}</Text> : null}
      {rows.length > 0 ? <Text bold color="success">Running now</Text> : null}
      {rows.map((x, i) => (
        <Text key={`run-${x.id}`}>
          <Text color="success">{`${i + 1}. `}</Text>
          <Text>{x.label}</Text>
          <Text dimColor>{` · ${x.kind}${x.background ? ' · background' : ''} · ${since(clock - x.startedAt)}`}</Text>
        </Text>
      ))}
      <Box marginBottom={PANE_GAP}>
        {goal === null ? (
          <Text dimColor>No goal set</Text>
        ) : goal.running ? (
          <Text bold color={HELP_BLUE}>{`Goal: ${goal.text}`}</Text>
        ) : (
          <Text dimColor>{`Last goal: ${goal.text}`}</Text>
        )}
      </Box>
      {list === null ? <Text dimColor>{file !== null ? 'No task list. Add "- [ ] item" lines to the .task file.' : 'This chat has no task file yet.'}</Text> : null}
      {list !== null
        ? section('now', 'Now', true, [
            ...now.map(x => openRow(x, true)),
            // the steps are all closed or held: Auto works the first open finding
            found !== undefined ? (
              <Button key="now-finding" onPress={() => void fillGoal($, found.text)}>
                <Text color="warning">⚠ </Text>
                <Text bold>{found.text}</Text>
              </Button>
            ) : null,
            next !== null ? (
              <Button key="task-next" onPress={() => void fillGoal($, next)}>
                <Text color="error">● </Text>
                <Text bold>{`Next (handoff): ${next}`}</Text>
              </Button>
            ) : null,
            idle !== null ? <Text key="now-idle" dimColor>{`Nothing: ${idle}`}</Text> : null,
          ])
        : null}
      {then.length > 0 ? section('then', 'Then', false, [...then.map(x => openRow(x, false)), waiting.length === 0 ? more(openLeft) : null]) : null}
      {waiting.length > 0 ? section('waiting', 'Waiting', false, [...waiting.map(x => heldRow(`task-${x.i}`, x.t, x.nested)), more(openLeft)]) : null}
      {/* the line of the closed parts; what opens another window goes last on it */}
      <Box key="tasks-folds" flexWrap="wrap" columnGap={2} marginBottom={PANE_GAP}>
        {list !== null && list.done > 0 ? (
          <Button key="fold-done" dimColor onPress={() => flip('done')}>
            {`${isOpen.done ? '▾' : '▸'} Done ${list.done}`}
          </Button>
        ) : null}
        {fnd !== undefined && fnd.total > 0 ? (
          <Button key="fold-findings" dimColor={fnd.open === 0} onPress={() => flip('findings')}>
            <Text color={fnd.open > 0 ? 'warning' : undefined}>{`${isOpen.findings ? '▾' : '▸'} Findings ${fnd.open > 0 ? `⚠${fnd.open}` : fnd.total}`}</Text>
          </Button>
        ) : null}
      </Box>
      {isOpen.done && list !== null && list.done > 0 ? section('done', 'Done', false, [...doneRows.map((t, i) => doneRow(`done-${i}`, t)), more(doneLeft)]) : null}
      {isOpen.findings && fnd !== undefined && fnd.total > 0
        ? section('findings', 'Findings', false, [
            ...findings.map((t, i) =>
              t.done ? doneRow(`finding-${i}`, t)
              : t.hold !== undefined ? heldRow(`finding-${i}`, t, false)
              : (
                <Button key={`finding-${i}`} onPress={() => void fillGoal($, t.text)}>
                  <Text color="warning">⚠ </Text>
                  <Text>{t.text}</Text>
                </Button>
              ),
            ),
            more(foundLeft),
          ])
        : null}
    </Box>
  )
}
