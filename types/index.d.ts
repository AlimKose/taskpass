/** one "- [ ] text" line of a .task file; hold = its (on hold: <reason>) reason, or the first one of its sub-boxes when they all wait; depth 1 = an open sub-box shown under its open step; now = the box Auto works next */
export type TaskItem = { done: boolean; text: string; hold?: string; depth?: 1; now?: true }

/** the parts of the Tasks pane a press opened, for one plan file; another file starts closed */
export type Folds = { file: string; done: boolean; findings: boolean }

/** a plan's steps: the outermost boxes outside fences and handoff blocks; next = the first open one not on hold, one line. held = open boxes whose line ends in (on hold: <reason>), hold = the first one's reason; both only when held > 0. A bound plan whose Blocked-by line holds it has no next, and all its open boxes count as held */
/** finding = next is a box of the Findings section: no step can go */
/** orderDrift: "<a> before <b>" when an Order line of the plan disagrees with the open boxes' file order (src/plan-order.mjs) */
export type Steps = { open: number; done: number; next: string | null; held?: number; hold?: string; subOpen?: number; orderDrift?: string; loose?: true; finding?: true; findings?: { open: number; total: number; items: TaskItem[] } }

/** the runner's counters for one plan file, in $.store under run:<task dir>#<file>, so a /clear keeps them; only a person's prompt or their press of Auto deletes them. sent = continues taskpass sent since, same = turn ends in a row with the open count unchanged, open = the count at the last turn end, why = what stopped the run, found = findings taskpass sent in a row, left out at 0 */
export type Run = { sent: number; same: number; open: number | null; why: 'done' | 'stuck' | 'idle' | null; found?: number }

/** what the tree looked like when taskpass last sent a prompt of the run, in $.store under mark:<task dir>#<file>: sig = the bound file's hash, head = Reading.headAt, touched = this chat's Touched.at. A taskpass-sent turn that ends with all three unchanged did nothing */
export type Mark = { sig: number; head: number | null; touched: number }

export type Reading = {
  /** context fill 0–100, null before the first API response */
  percent: number | null
  /** input tokens the last response was answered over, null before the first API response */
  tokens: number | null
  /** tokens in the /context "Messages" row (local estimate), null when not measurable */
  msg: number | null
  /** Claude Code compacted this chat by itself since it started: its next turn end renews it whatever msg says */
  compacted?: boolean
  /** subagents whose status is running, pending or waiting */
  agents: number
  /** header time of the newest HANDOFF block under .task/, null when none */
  blockAt: number | null
  /** the newest block names a next step and no open question */
  blockClear: boolean
  /** Renew only from the file: a plain block with a finding, or a matching Next with other steps on hold. */
  boxOnly?: { next: string | null }
  /** name of the .task file holding the newest block */
  blockFile: string | null
  /** the plan's own "# " heading as display text, {1..120} characters; null when it has none */
  blockTitle: string | null
  /** the "Goal:" line of that file while an open checkbox is left, null otherwise */
  blockGoal: string | null
  /** checkboxes of the chat's .task file (items = the step rows for the pane, open ones first, then done; findings = the rows of the Findings section, open first; 40 rows over both; hidden = step rows left out; done/total = the outermost steps), null when it has neither or the chat is unbound; handoffNext = the newest block's Next (one line, at most 120 characters) when every box is checked and it is not the step just ticked, null otherwise; said = that Next as written, its first 120 characters */
  tasks: { file: string; items: TaskItem[]; done: number; total: number; handoffNext: string | null; said: string | null; findings: TaskItem[]; hidden: number } | null
  /** the bound plan's steps as readSteps reads them, null when the chat is unbound */
  steps: Steps | null
  /** the runner's counters of the bound plan, null when the chat is unbound */
  run: Run | null
  /** the last commit, checkout or reset (mtime of logs/HEAD in the repo's git folder); with no repo this chat's last file change, 0 when it made none; null when there is no .task folder */
  headAt: number | null
  /** FNV-1a 32-bit hash of the bound file's text, null when the chat is unbound */
  sig: number | null
  /** when this reading was taken ($.clock.now()) */
  at: number
  /** $.session.usage().startedAt: changes on /clear */
  startedAt: number
}

/** all, over = On: two stored words of older versions, read the same; a press stores over, never a new word an older version would drop · off = the threshold does nothing: no button, no due line, Auto holds */
export type Mode = 'all' | 'over' | 'off'
// a window that stands above the prompt of a terminal, where Claude Code did not place it
export type Above = 'plans' | 'sound' | 'help'

/** how Auto renews a plan chat past the threshold: tab = a new chat tab, the old chat stays open to review · clear = /clear in the same tab when nothing of the chat runs, else a new tab */
export type Renew = 'tab' | 'clear'

export type BandSettings = { mode: Mode; threshold: number; renew: Renew }

/** the turn-end tone: one global value in $.store under `sound`, independent of the mode; glass = the wav the plugin ships */
export type Tone = 'glass' | 'ping' | 'drop' | 'harp' | 'musicbox' | 'hum' | 'crystal' | 'three' | 'pop' | 'marimba' | 'bell' | 'messaging' | 'email' | 'notify' | 'ding' | 'chimes' | 'beep' | 'silent'
/** vol = the tone's share of the system volume in %, {10..100} in steps of 10; none is 100 */
export type SoundCfg = { on: boolean; tone: Tone; vol?: number }

/** the CPU of this chat with all it started, while the switch is on: pct = its share of the whole machine between two looks, null when it is not known; mb = its memory, n = its processes, as the last look saw them; heat = 25 % (warm) or 50 % (hot) in three looks in a row */
export type CpuView = { pct: number | null; mb: number | null; n: number | null; heat: 'warm' | 'hot' | null }

/** a chat's own mode and threshold, in $.store under chatSettings:<session id>; at = the click that set it, the oldest go first past the ceiling */
export type ChatSettings = BandSettings & { at: number }

/** a chat's values passed on, in $.store under carry:<folder>#<from>: the next chat started after `at` in `cwd`, not the chat `from`, takes them once */
export type Carry = { cwd: string; at: number; from: string; settings: BandSettings }

/** the paths this chat changed, for Auto's clean-tree check: absolute from Edit/Write, `:(top)`-relative from a Bash diff; full = check the whole tree */
export type Touched = { paths: string[]; full: boolean; at: number; why?: FullWhy }

/** why a chat's changes cannot be told apart: git status threw (a timeout or a spawn error, ms says which), exited non-zero, came back cut (chars = what came back), or a Bash call's list passed the cap (n paths). where = around a Bash call or at the turn end. Fixed words and whole numbers only */
export type FullWhy = { cause: 'error' | 'exit' | 'truncated' | 'cap'; where: 'bash' | 'hold'; chars?: number; exit?: number; ms?: number; n?: number }

/** what holds an Auto run that has a next step, at the last turn end or press of Auto; a running job is not one, the gear shows it */
export type Hold = 'question' | 'person' | 'prod' | 'block' | 'cooldown' | 'surface' | 'platform' | 'unknown' | 'cron' | 'onhold' | 'order' | 'noplan' | 'window' | 'driver' | 'daylimit' | 'noclear' | 'detached' | 'stopped' | 'wait' | 'unsaid' | 'findings'

/** [oto]: at the threshold open a fresh chat and submit by itself. One per handoff file, in $.store under autoChat:<folder>#<file>. acts = what Auto did by the hour, the last 24 hours of it are the count; max = its limit; day, used = the opens of that UTC day, for versions before 0.4.4; lastAt = the last open; accept = the person ticked [Accept]: a question answer tagged reversible throughout is accepted by taskpass; findings = the person lifted the limit of findings in a row */
export type AutoChat = { on: boolean; max: number; day: string; used: number; lastAt: number; accept?: true; findings?: true; acts?: [number, number][] }

/** the /goal this chat ran, as command.run saw it: running until its loop ends, then the last one. startedAt ties it to the chat, /clear removes a goal */
export type GoalNote = { text: string; startedAt: number; running: boolean }

/** a hand-over in flight, in $.store under handover:<folder>#<file>: the next chat started after `at` in `cwd` runs /goal with `goal`, or submits `text`, once. via clear: the chat `from` (a session id) cleared itself and only its cleared session takes it */
export type Handover = { cwd: string; at: number; text: string; goal: string | null; file: string | null; dir?: string; via?: 'clear'; from?: string; fill?: true; own?: string[] }

/** the .task file this chat works on: named by its first prompt, carried by a hand-over, written by its own handoff-write call, named by its own Edit or Write, or created from its turn-end line past the threshold. In $.store under bond:<session id>, so an engine restart keeps it and a /clear, a new id, leaves it behind. at = when bound, the oldest go first past the ceiling. dir = the .task folder that holds the file, home = the folder the chat started in: both fixed at the bind, the chat's own cd moves neither (absent on a bond made by an older version). other = dir is another project's than the one home is in: a press of Auto took the plan the chat wrote there */
export type Bond = { file: string; at: number; dir?: string; home?: string; other?: true }

/** a plan the unbound chat wrote in another project's .task folder, for a press of Auto to take */
export type FarPlan = { dir: string; file: string }

/** the folder the chat `sid` started in; a /clear keeps it for the cleared session */
export type Home = { sid: string; cwd: string }

/** the startedAt of the chat taskpass has named, or tried to: a chat is named once, /clear starts over */
export type Titled = number

/** a title a bind made where no command may run, for the chat started at `at`; written once and dropped */
export type TitleDue = { at: number; title: string }

/** work running for this chat: a long tool of the main loop. id = tool_use_id, then the task id once it runs in the background; kind = tool name, or the task's type when only classic.Stop named it */
export type Running = { id: string; kind: string; label: string; startedAt: number; background: boolean }

/** one row of the Context pane: a memory file, a skill, an agent, an MCP server, a tool's calls. note = its kind or source; calls = times called in the counted days, absent until a count ran and where a count does not apply */
export type CtxItem = { name: string; tokens: number; note: string | null; calls?: number }

/** one /context row with its heaviest items, at most 15. outside = tool schemas loaded on demand, not in the window; more = the items past the listed ones, summed */
export type CtxGroup = { id: string; title: string; tokens: number; outside: boolean; items: CtxItem[]; more: { n: number; tokens: number } | null }

/** one thing to look at: tokens = what the named items take now, not a promised saving */
export type CtxAdvice = { tokens: number; text: string }

/** a memory file as read for the pane: its size and the share of non-ASCII letters among its characters, 0 to 1 */
export type CtxFile = { bytes: number; share: number }

/** calls in this project's transcripts of the last `days` days, by name: skills (Skill tool and slash commands), agents, MCP servers. In $.store under ctxUse:<cwd>. day = the UTC day it was counted, files = transcripts read, cut = the scan stopped at its file or byte cap */
export type CtxUse = { day: string; days: number; files: number; cut: boolean; skill: Record<string, number>; agent: Record<string, number>; mcp: Record<string, number> }

/** what the Context pane shows: built on a press of `c`, never on a turn. at = when it was read; error = why there is nothing to show */
export type CtxView = { at: number; total: number; window: number; groups: CtxGroup[]; advice: CtxAdvice[]; use: { day: string; days: number; files: number; cut: boolean } | null; error: string | null }

/** what [New chat] carries: the last answer of this chat as the screen showed it, its Next and its question lines, kept at the turn end; a prompt clears it, so an interrupted turn carries nothing stale */
export type Seen = { last: string; next: string | null; asks: string[] }

/** what a 'running' hold saw: agents = running, pending or waiting ones, waiting = the waiting among them, calls = this chat's own running calls */
export type Busy = { agents: number; waiting: number; calls: number }

/** why Auto stopped or held at a turn end past the threshold, other than a Hold */
export type AutoError = 'running' | 'daily-limit' | 'total-limit' | 'no-window' | 'tab-failed' | 'clear-refused' | 'untaken' | 'store' | 'failed' | 'unread' | 'overtaken'

/** why a renewal opened a new tab although Clear is picked: detached = a command may have left a process running, at = when it ran (absent on a mark of an older version) · cron = a /loop or wake-up is scheduled · draft = the prompt box held text · noplan = the file has no steps */
export type NoClear = { why: 'detached' | 'cron' | 'draft' | 'noplan'; at?: number }

/** one Auto decision past the threshold, or a later failure of its renewal, in $.store under autoLog:<sid>; only fixed words and numbers */
export type AutoLog = { at: number; route: 'clear' | 'tab' | 'none'; hold?: Hold; why?: FullWhy; error?: AutoError; busy?: Busy; noClear?: NoClear; compacted?: true; msg: number | null; threshold: number }

/** one box of a plan as the turn-end check keeps it: body = its first line with no id, hold or marks, lower case; words = those of the whole box up to its "Check:"; shown = what a note says; parent = the index of the box around it */
export type KeptBox = { open: boolean; ids: string[]; body: string; words: string[]; shown: string; parent: number | null }

/** the bound plan as it stood when the running turn began (inTurn) or the last one ended, for the chat `id`. sig = the file's hash, body = the hash of what is no handoff block, head = Reading.headAt, touched = this chat's Touched.at; behind = files or HEAD changed in a turn and the body has not since, left = the open steps readSteps counts */
export type PlanSeen = { id: string; file: string; sig: number; body: number; boxes: KeptBox[]; head: number | null; touched: number; behind: boolean; left: number; inTurn: boolean }

/** open boxes that left a plan in a turn with no [x], hold or move, in $.store under gone:<task dir>#<file> until the next prompt of a chat on that file tells them: items = the first ones' text, more = how many past those */
export type Gone = { at: number; items: string[]; more: number }

/** one open plan of the project: done/total = its outermost steps, at = when the file last changed, ask = the question its newest handoff block leaves open, next = the step or finding that goes next, hold = why none does. Each text one line of at most 120 characters */
/** chat = who holds the plan's lease, taskpass's title on that chat or the start of its session id; live = that lease was renewed within its idle time. Both are added by the plugin, never by the reader. note, due = the plan's own Note: line, its text and its day YYYY-MM-DD; came = that day is today or past, by the clock of the machine that read it */
export type PlanRow = { file: string; done: number; total: number; at: number; ask?: string; next?: string; hold?: string; chat?: string; live?: boolean; note?: string; due?: string; came?: boolean }

/** what the Open plans window shows: built on a press, never on a turn. at = when it was read; rows = the ones with room, in order; open, waiting (the open ones with a question) and plans (closed ones too) count all that was read; files = the plan files by name, read = those read, bad = unreadable or too big, cut = a cap stopped the read; mine = this chat's plan; error = why there is nothing to show */
export type PlansView = { at: number; rows: PlanRow[]; open: number; waiting: number; plans: number; files: number; read: number; bad: number; cut: boolean; mine: string | null; error: string | null }

/** the plan check a press of Auto started, for the row: pressed = not sent yet · asked = sent · working = a tool ran since · changed = the plan file changed · question = its answer asks the person · done = read as a plan · fault = not. file null = the chat was asked to write a plan; was = that file's time when it was asked */
export type CheckStep = 'pressed' | 'asked' | 'working' | 'changed' | 'question' | 'done' | 'fault'
export type Check = { id: string; file: string | null; step: CheckStep; at: number; was: number | null }

// a prompt Auto sent and that has not started yet, as far as taskpass knows. check, held = asks made once, owed again if dropped
export type Queued = { text: string; overtaken: boolean; kind: 'step' | 'check' | 'held' }
// a prompt of Auto that must not start. now = dropped in the turn that just ended, so its copy still stands in the queue
export type Stale = { text: string; now: boolean }

declare module 'claude-code' {
  interface PluginState {
    'taskpass': { check: Check | null; offered: { id: string; file: string } | null; reading: Reading | null; settings: BandSettings; autoChat: AutoChat; inQueue: Queued | null; stale: Stale | null; goal: GoalNote | null; titled: Titled | null; titleDue: TitleDue | null; ownTitle: TitleDue | null; typed: string | null; running: Running[]; ticked: number; asked: boolean; crons: number; holding: Hold | null; lastWord: 'spoke' | 'stopped' | 'waits' | 'wait' | 'none' | null; brokeOff: string | null; compactedIn: string | null; driver: string | null; movedOn: boolean; asks: string[]; context: CtxView | null; plans: PlansView | null; plansAside: boolean; above: Above | null; midTold: string | null; modeTold: { id: string; on: boolean } | null; planTold: { id: string; files: string[] } | null; planSeen: PlanSeen | null; unplanned: string | null; boxesGone: { file: string; n: number } | null; planAway: { file: string; since: number } | null; folds: Folds | null; checkDue: { id: string; file: string } | null; checkDone: string | null; endAsked: string | null; heldAsked: string | null; home: Home | null; autoLast: AutoLog | null; lastSeen: Seen | null; sound: SoundCfg; cpu: CpuView | null; botTurn: boolean; ringing: boolean; owed: boolean; lastBeep: number; os: string | null; soundFail: boolean; fontRun: { at: number; told: string | null } }
  }
}
