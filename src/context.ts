// The Context pane's numbers: what fills the chat item by item and what could be cut.
import { atom, update } from 'claude-code'
import type { Atom } from 'claude-code'

import type { CtxAdvice, CtxFile, CtxGroup, CtxItem, CtxUse, CtxView } from '../types'
import { homeDir } from './place.ts'

// what the Context pane shows; written only by a press of `c` or of a button in that pane
const ctxView: Atom<CtxView | null> = atom({ plugin: 'taskpass', key: 'context' } as const, null)

// The Context pane: what fills this chat's context item by item, and what could be cut. Built only on a press of `c` from one
// usage({ breakdown: 'summary' }), which estimates locally and sends no request (12 and 16 ms, every list filled; within 3 % of
// 'full' on English text and 7 % under on Turkish: measured on 2.1.345). The mod draws it and nothing of it reaches the model,
// so it costs a chat 0 tokens. Advice only: no setting is written, no file moved.
export const CTX_PANE = 'context'
// rows a list {1..15}, lists {1..12}, advice lines {0..10}, a name {1..60} characters, entries taken from one engine
// list {0..2000}, names in one advice line {1..5}
const MAX_CTX_ROWS = 15
const MAX_CTX_GROUPS = 12
const MAX_CTX_ADVICE = 10
const MAX_CTX_NAME = 60
const MAX_CTX_ENTRIES = 2_000
const MAX_ADVICE_NAMES = 5
// a token figure {0..10,000,000}: ten times the largest window
const MAX_CTX_TOKENS = 10_000_000
// memory files read for their size and language {0..40}, each at most 256 KB: a larger one keeps its size only
const MAX_CTX_FILES = 40
const MAX_CTX_FILE_BYTES = 256 * 1024
// non-ASCII letters among all characters {0..1}: past this share a file counts as not English. Turkish measured 1.74-1.80
// characters a token against 2.58-2.66 for English, and two translations took 20 % and 26 % off a file's tokens
const NON_ENGLISH_SHARE = 0.025
const NON_ASCII_LETTER = /(?![\u0000-\u007f])\p{L}/gu
// https://code.claude.com/docs/en/memory: "the first 200 lines or 25KB of MEMORY.md, whichever comes first, load at session start"
const MEMORY_MD_BYTES = 25 * 1024
// advice thresholds in tokens: a skill listed with its description is past 60 (a name alone is about 20); an agent's
// description past 100 is more than one line; rules, plugin skills and MCP instructions are named from 300, hook output from 1,000
const LISTED_SKILL = 60
const LONG_AGENT = 100
const ADVISE_MIN = 300
const HEAVY_HOOKS = 1_000
// the 30-day count: maps of at most 500 names of at most 100 characters, a count {0..1,000,000}, days {1..365}, files {0..100,000}
const MAX_USE_NAMES = 500
const MAX_USE_NAME = 100
const MAX_USE_COUNT = 1_000_000
const MAX_USE_DAYS = 365
const MAX_USE_FILES = 100_000
const USE_DAY = /^\d{4}-\d{2}-\d{2}$/

const ctxTokens = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(Math.round(v), MAX_CTX_TOKENS) : 0)
const ctxName = (v: unknown): string => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, MAX_CTX_NAME) : '')
const ctxList = (v: unknown): any[] => (Array.isArray(v) ? v.slice(0, MAX_CTX_ENTRIES).filter(x => typeof x === 'object' && x !== null) : [])
const ctxPath = (v: unknown): string => (typeof v === 'string' && v.length <= 1_024 ? v : '')
// the last two segments tell the user's CLAUDE.md from the project's and a rule from a doc
const shortPath = (p: string): string => ctxName(p.split(/[\\/]+/).filter(Boolean).slice(-2).join('/').slice(-MAX_CTX_NAME))
export const num = (n: number): string => n.toLocaleString('en-US')
const sumTokens = (xs: { tokens: number }[]): number => Math.min(xs.reduce((s, x) => s + x.tokens, 0), MAX_CTX_TOKENS)
const byTokens = (a: { tokens: number }, b: { tokens: number }): number => b.tokens - a.tokens
const namesOf = (xs: { name: string }[]): string =>
  `${xs.slice(0, MAX_ADVICE_NAMES).map(x => x.name).join(', ')}${xs.length > MAX_ADVICE_NAMES ? ` and ${xs.length - MAX_ADVICE_NAMES} more` : ''}`
// a count map can hold any name, `constructor` too: only its own keys are counts
const callsOf = (m: Record<string, number>, name: string): number => (Object.prototype.hasOwnProperty.call(m, name) ? (m[name] ?? 0) : 0)
// the listing names an account skill `anthropic-skills:docx` or `docx`; the count keeps the part after the last colon
const skillCalls = (m: Record<string, number>, name: string): number => callsOf(m, name.split(':').pop() ?? name)

function ctxGroup(id: string, title: string, tokens: number, outside: boolean, all: CtxItem[]): CtxGroup {
  const sorted = all.filter(x => x.name !== '').sort(byTokens)
  const rest = sorted.slice(MAX_CTX_ROWS)
  return { id, title, tokens, outside, items: sorted.slice(0, MAX_CTX_ROWS), more: rest.length > 0 ? { n: rest.length, tokens: sumTokens(rest) } : null }
}

function saneCounts(v: unknown): Record<string, number> | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null
  const entries = Object.entries(v as Record<string, unknown>)
  if (entries.length > MAX_USE_NAMES) return null
  const out: Record<string, number> = Object.create(null)
  for (const [name, n] of entries) {
    if (name.length < 1 || name.length > MAX_USE_NAME || typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > MAX_USE_COUNT) return null
    out[name] = n
  }
  return out
}

// a count as the script printed it or the store kept it: anything out of bounds is no count
export function saneUse(v: any): CtxUse | null {
  if (typeof v !== 'object' || v === null) return null
  if (typeof v.day !== 'string' || !USE_DAY.test(v.day) || typeof v.cut !== 'boolean') return null
  if (!Number.isInteger(v.days) || v.days < 1 || v.days > MAX_USE_DAYS || !Number.isInteger(v.files) || v.files < 0 || v.files > MAX_USE_FILES) return null
  const skill = saneCounts(v.skill)
  const agent = saneCounts(v.agent)
  const mcp = saneCounts(v.mcp)
  return skill !== null && agent !== null && mcp !== null ? { day: v.day, days: v.days, files: v.files, cut: v.cut, skill, agent, mcp } : null
}

// b = usage().context.breakdown, the SDK's get_context_usage shape, read as untrusted: every figure and name is cut to
// its bounds. files = what fileFacts read by path; use = the 30-day count, null until one ran.
export function contextView(b: any, at: number, files: Record<string, CtxFile>, use: CtxUse | null): CtxView | null {
  if (typeof b !== 'object' || b === null || !Array.isArray(b.categories)) return null
  const fact = (p: string): CtxFile | null => (Object.prototype.hasOwnProperty.call(files, p) ? (files[p] ?? null) : null)
  const memory = ctxList(b.memoryFiles)
    .map(f => ({ path: ctxPath(f.path), type: ctxName(f.type), tokens: ctxTokens(f.tokens) }))
    .filter(f => f.path !== '')
    .map(f => ({ ...f, name: shortPath(f.path), fact: fact(f.path) }))
    .sort(byTokens)
  const skills = ctxList(b.skills?.skillFrontmatter)
    .map(s => ({ name: ctxName(s.name), source: ctxName(s.source), plugin: ctxName(s.pluginName), tokens: ctxTokens(s.tokens) }))
    .sort(byTokens)
  const agents = ctxList(b.agents)
    .map(a => ({ name: ctxName(a.agentType), source: ctxName(a.source), tokens: ctxTokens(a.tokens) }))
    .sort(byTokens)
  // a server under the name its tools carry (mcp__<server>__<tool>): the name the 30-day count has
  const byServer = new Map<string, { tools: number; loaded: number; tokens: number }>()
  for (const t of ctxList(b.mcpTools)) {
    const name = ctxName(typeof t.name === 'string' ? t.name.split('__')[1] : '') || ctxName(t.serverName)
    const s = byServer.get(name) ?? { tools: 0, loaded: 0, tokens: 0 }
    byServer.set(name, { tools: s.tools + 1, loaded: s.loaded + (t.isLoaded === true ? 1 : 0), tokens: Math.min(s.tokens + ctxTokens(t.tokens), MAX_CTX_TOKENS) })
  }
  const servers = [...byServer.entries()].map(([name, s]) => ({ name, ...s })).sort(byTokens)
  const mb = typeof b.messageBreakdown === 'object' && b.messageBreakdown !== null ? b.messageBreakdown : {}
  const attached = ctxList(mb.attachmentsByType).map(x => ({ name: ctxName(x.name), tokens: ctxTokens(x.tokens) }))
  const named = (v: unknown): CtxItem[] => ctxList(v).map(x => ({ name: ctxName(x.name), tokens: ctxTokens(x.tokens), note: null }))
  const counted = (item: CtxItem, calls: number | null): CtxItem => (calls === null ? item : { ...item, calls })
  // a built-in agent or skill cannot be taken off the listing: it gets no count
  const own = (source: string): boolean => source !== 'built-in'

  const cats = ctxList(b.categories).slice(0, 40)
  const mcpRow = cats.some(c => c.id === 'mcp_tools_deferred' && ctxTokens(c.tokens) > 0) ? 'mcp_tools_deferred' : 'mcp_tools'
  const items = (id: string): CtxItem[] => {
    if (id === 'memory_files') return memory.map(f => ({ name: f.name, tokens: f.tokens, note: f.type || null }))
    if (id === 'skills') return skills.map(s => counted({ name: s.name, tokens: s.tokens, note: s.plugin || s.source || null }, use !== null && own(s.source) ? skillCalls(use.skill, s.name) : null))
    if (id === 'custom_agents') return agents.map(a => counted({ name: a.name, tokens: a.tokens, note: a.source || null }, use !== null && own(a.source) ? callsOf(use.agent, a.name) : null))
    if (id === mcpRow)
      return servers.map(s => counted({ name: s.name, tokens: s.tokens, note: `${s.tools} tool${s.tools === 1 ? '' : 's'}${s.loaded > 0 ? `, ${s.loaded} loaded` : ''}` }, use !== null ? callsOf(use.mcp, s.name) : null))
    if (id === 'messages')
      return [
        ...ctxList(mb.toolCallsByType).map(t => ({ name: ctxName(`tool ${ctxName(t.name)}`), tokens: Math.min(ctxTokens(t.callTokens) + ctxTokens(t.resultTokens), MAX_CTX_TOKENS), note: null })),
        { name: 'your messages', tokens: ctxTokens(mb.userMessageTokens), note: null },
        { name: "Claude's messages", tokens: ctxTokens(mb.assistantMessageTokens), note: null },
      ].filter(x => x.tokens > 0)
    if (id === 'system_tools') return named(b.systemTools)
    if (id === 'system_prompt') return named(b.systemPromptSections)
    if (id === 'system_tools_deferred') return named(b.deferredBuiltinTools)
    return []
  }
  const groups: CtxGroup[] = []
  for (const c of cats) {
    if (c.kind !== 'used' && c.kind !== 'deferred') continue
    const id = ctxName(c.id) || ctxName(c.name)
    if (id === '' || groups.some(g => g.id === id)) continue
    groups.push(ctxGroup(id, ctxName(c.name) || id, ctxTokens(c.tokens), c.kind === 'deferred', items(id)))
  }
  groups.sort((x, y) => Number(x.outside) - Number(y.outside) || y.tokens - x.tokens)
  // the engine's own attachments (listings, hook output) are counted inside the rows above too: shown last, as their own list
  if (attached.length > 0) groups.push(ctxGroup('attachments', 'Attached by the engine (also inside the rows above)', ctxTokens(mb.attachmentTokens), false, attached.map(x => ({ ...x, note: null }))))

  const advice: CtxAdvice[] = []
  const rules = memory.filter(f => /[\\/]\.claude[\\/]rules[\\/]/.test(f.path))
  if (sumTokens(rules) >= ADVISE_MIN)
    advice.push({ tokens: sumTokens(rules), text: `Rules loaded in every chat: ${namesOf(rules)}. A rule about code can carry "paths:" frontmatter and then loads only with matching files.` })
  const foreign = memory.filter(f => f.fact !== null && f.fact.share > NON_ENGLISH_SHARE)
  if (foreign.length > 0)
    advice.push({ tokens: sumTokens(foreign), text: `Always-loaded files with text that is not English: ${namesOf(foreign)}. The same content in English took 20 % and 26 % fewer tokens in two measured translations from Turkish.` })
  for (const f of memory) {
    if (!/(^|[\\/])MEMORY\.md$/.test(f.path) || f.fact === null || f.fact.bytes <= MEMORY_MD_BYTES) continue
    advice.push({ tokens: f.tokens, text: `${f.name} is ${Math.round(f.fact.bytes / 1024)} KB: only its first 200 lines or 25 KB load at session start, the rest is not read. Move topics into files it links.` })
  }
  const listed = skills.filter(s => s.tokens >= LISTED_SKILL)
  const mine = listed.filter(s => /Settings$/.test(s.source))
  if (mine.length > 0)
    advice.push({ tokens: sumTokens(mine), text: `${mine.length} of your skills listed with a description: ${namesOf(mine)}. "skillOverrides": { "<skill>": "name-only" } in settings keeps the name and drops the description.` })
  const theirs = listed.filter(s => own(s.source) && !/Settings$/.test(s.source))
  if (sumTokens(theirs) >= ADVISE_MIN)
    advice.push({ tokens: sumTokens(theirs), text: `${theirs.length} plugin and account skills listed with a description: ${namesOf(theirs)}. "skillListingMaxDescChars" in settings caps every listed description; "skillOverrides" does not reach plugin skills.` })
  const wordy = agents.filter(a => own(a.source) && a.tokens >= LONG_AGENT)
  if (wordy.length > 0)
    advice.push({ tokens: sumTokens(wordy), text: `Agent descriptions past ${LONG_AGENT} tokens: ${namesOf(wordy)}. Every chat carries each description: one line is enough. No setting hides an agent from the listing.` })
  const hooks = attached.filter(x => x.name.startsWith('hook_'))
  if (sumTokens(hooks) >= HEAVY_HOOKS)
    advice.push({ tokens: sumTokens(hooks), text: 'Hook output in this chat. What a hook prints stays in the conversation: print less, or only when something is wrong.' })
  const instructions = cats.find(c => c.id === 'mcp_instructions')
  if (ctxTokens(instructions?.tokens) >= ADVISE_MIN)
    advice.push({ tokens: ctxTokens(instructions?.tokens), text: 'MCP server instructions. A server this project never uses can be blocked in its settings: "deniedMcpServers", or "disableClaudeAiConnectors": true for the claude.ai ones.' })
  if (use !== null) {
    const span = `not called here in ${use.days} days`
    const idleSkills = skills.filter(s => own(s.source) && s.tokens > 0 && skillCalls(use.skill, s.name) === 0)
    if (idleSkills.length > 0)
      advice.push({ tokens: sumTokens(idleSkills), text: `${idleSkills.length} skill${idleSkills.length === 1 ? '' : 's'} ${span}: ${namesOf(idleSkills)}. "skillOverrides": { "<skill>": "off" } hides one of your own.` })
    const idleAgents = agents.filter(a => own(a.source) && a.tokens > 0 && callsOf(use.agent, a.name) === 0)
    if (idleAgents.length > 0)
      advice.push({ tokens: sumTokens(idleAgents), text: `${idleAgents.length} agent${idleAgents.length === 1 ? '' : 's'} ${span}: ${namesOf(idleAgents)}. An agent leaves the listing only when its file leaves the agents folder.` })
    const idleServers = servers.filter(s => s.tokens > 0 && callsOf(use.mcp, s.name) === 0)
    if (idleServers.length > 0)
      advice.push({ tokens: sumTokens(idleServers), text: `${idleServers.length} MCP server${idleServers.length === 1 ? '' : 's'} ${span}: ${namesOf(idleServers)}. "deniedMcpServers" in this project's settings blocks a server by name.` })
  }
  advice.sort(byTokens)

  return {
    at,
    total: ctxTokens(b.totalTokens),
    window: ctxTokens(b.rawMaxTokens ?? b.maxTokens),
    groups: groups.slice(0, MAX_CTX_GROUPS),
    advice: advice.slice(0, MAX_CTX_ADVICE),
    use: use !== null ? { day: use.day, days: use.days, files: use.files, cut: use.cut } : null,
    error: null,
  }
}

// size and language of the listed memory files, read on the press only: at most 40 stats and 40 reads, none past 256 KB
async function fileFacts($: any, memoryFiles: unknown): Promise<Record<string, CtxFile>> {
  const out: Record<string, CtxFile> = Object.create(null)
  const paths = [...new Set(ctxList(memoryFiles).map(f => ctxPath(f.path)).filter(p => p !== ''))].slice(0, MAX_CTX_FILES)
  await Promise.all(
    paths.map(async p => {
      try {
        const bytes = ctxTokens((await $.fs.stat(p))?.size)
        if (bytes === 0) return
        if (bytes > MAX_CTX_FILE_BYTES) {
          out[p] = { bytes, share: 0 }
          return
        }
        const text: unknown = await $.fs.read(p)
        out[p] = { bytes, share: typeof text === 'string' && text.length > 0 ? (text.match(NON_ASCII_LETTER) ?? []).length / text.length : 0 }
      } catch {}
    }),
  )
  return out
}

const useKey = (cwd: string) => `ctxUse:${cwd}`

// the press of `c`, and of Refresh in the pane: the pane opens at once and fills when the one local usage call is back
export async function showContext($: any): Promise<void> {
  void $.ui.open({ id: CTX_PANE, title: 'Context' })
  let view: CtxView = { at: 0, total: 0, window: 0, groups: [], advice: [], use: null, error: 'Could not read the context of this chat.' }
  try {
    const at: number = await $.clock.now()
    view = { ...view, at }
    const b = (await $.session.usage({ breakdown: 'summary' })).context?.breakdown
    let use: CtxUse | null = null
    try {
      use = saneUse(await $.store.get(useKey(await homeDir($))))
    } catch {}
    view = contextView(b, at, await fileFacts($, b?.memoryFiles), use) ?? { ...view, error: 'No breakdown yet: send a message first.' }
  } catch {}
  await update($, ctxView, () => view)
}

// the 30-day count: only on a press of its button, one node process at a time, 20 s at most (the script stops itself at
// 15 s and says cut). It reads this project's transcripts and prints names and counts; the result is kept per project folder.
export const USE_DAYS = 30
const USE_TIMEOUT_MS = 20_000
const MAX_USE_STDOUT = 200_000
let counting = false
export async function countUse($: any): Promise<void> {
  if (counting) return
  counting = true
  try {
    const cwd: string = await homeDir($)
    const r = await $.process.run(['node', `${$.plugin.root}/tools/usage-count.mjs`, '--cwd', cwd, '--days', String(USE_DAYS)], { timeoutMs: USE_TIMEOUT_MS }).catch(() => null)
    let use: CtxUse | null = null
    if (r !== null && r.exitCode === 0 && typeof r.stdout === 'string' && r.stdout.length <= MAX_USE_STDOUT) {
      try {
        use = saneUse(JSON.parse(r.stdout))
      } catch {}
    }
    if (use === null) {
      await $.ui.toast('taskpass: could not count the calls of this project')
      return
    }
    await $.store.set(useKey(cwd), use)
    await showContext($)
  } finally {
    counting = false
  }
}
