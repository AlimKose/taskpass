#!/usr/bin/env node
// How often this project's chats called each skill, agent and MCP server. The Context pane's "Count 30-day use" button runs it,
// once a press. It reads the transcripts Claude Code keeps for one project folder (<claude home>/projects/<folder
// slug>/**/*.jsonl), newest first, and prints one JSON line:
//   { day, days, files, cut, skill: { name: calls }, agent: { ... }, mcp: { server: calls } }
// It prints names and counts only, never transcript text, and writes nothing.
//   node tools/usage-count.mjs --cwd <project folder> [--days 30] [--claude-home <dir>]
//   node tools/usage-count.mjs --selftest
// Budget (measured: 639 MB of transcripts counted in 6.2 s, about 100 MB/s): the scan stops at MAX_MS, MAX_FILES or MAX_BYTES,
// whichever comes first, and says so with cut: true. A cut count is still a count of the newest chats. Exit 0 with the line, 2
// on a bad argument.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// days {1..365}; files {1..2000}; bytes read {1..1.5 GB}; one file at most 256 MB (a larger one is skipped and cuts);
// wall time 15 s, under the 20 s taskpass gives the process; names a map {0..500} of at most 100 characters
const MAX_DAYS = 365
const MAX_FILES = 2_000
const MAX_BYTES = 1_500 * 1024 * 1024
const MAX_FILE_BYTES = 256 * 1024 * 1024
const MAX_MS = 15_000
const MAX_NAMES = 500
const MAX_NAME = 100
const MAX_DEPTH = 6
// a slash command a person ran is a user entry whose text opens with the tag; the same tag quoted inside a tool call,
// a tool result or a pasted text is not a call
const COMMAND = /^\s*<command-name>\/?([^<\s]{1,100})<\/command-name>/

function fail(msg) {
  console.error(`usage-count: ${msg}`)
  process.exit(2)
}

function parseArgs(argv) {
  const out = { days: 30, selftest: false }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--selftest') out.selftest = true
    else if (a === '--cwd' || a === '--claude-home' || a === '--days') {
      const v = argv[++i]
      if (typeof v !== 'string' || v === '' || v.length > 1_024 || v.startsWith('--')) fail(`${a} needs a value`)
      if (a === '--days') {
        if (!/^[1-9][0-9]{0,2}$/.test(v) || Number(v) > MAX_DAYS) fail(`--days is a whole number from 1 to ${MAX_DAYS}`)
        out.days = Number(v)
      } else out[a === '--cwd' ? 'cwd' : 'claudeHome'] = v
    } else fail(`unknown argument: ${String(a).slice(0, 80)}`)
  }
  if (!out.selftest && out.cwd === undefined) fail('--cwd is required')
  return out
}

const isDir = p => {
  try {
    return fs.statSync(p).isDirectory()
  } catch {
    return false
  }
}

// <claude home>/projects/<slug>: every character of the folder path that is not a letter or a digit becomes "-"
export function projectDir(claudeHome, cwd) {
  const base = path.join(claudeHome, 'projects')
  if (!isDir(base)) return null
  const slug = path.resolve(cwd).replace(/[^a-zA-Z0-9]/g, '-').toLowerCase()
  const hit = fs.readdirSync(base).find(n => n.toLowerCase() === slug)
  return hit !== undefined ? path.join(base, hit) : null
}

// a skill is called by its own name or as plugin:skill; the listing shows the last part
const skillName = v => (typeof v === 'string' ? v.slice(0, 300).split(':').pop() : '')

function bump(map, name) {
  if (typeof name !== 'string' || name === '' || name.length > MAX_NAME || /[\u0000-\u001f\u007f]/.test(name)) return
  map.set(name, (map.get(name) ?? 0) + 1)
}

export function countText(text, c) {
  for (const line of text.split('\n')) {
    const isCommand = line.includes('<command-name>')
    if (!isCommand && !line.includes('"tool_use"')) continue
    let o
    try {
      o = JSON.parse(line)
    } catch {
      continue
    }
    const blocks = o?.message?.content
    if (isCommand && o?.type === 'user') {
      // the Skill tool never sees a command a person typed
      const texts = typeof blocks === 'string' ? [blocks] : Array.isArray(blocks) ? blocks.filter(b => b?.type === 'text' && typeof b.text === 'string').map(b => b.text) : []
      for (const t of texts) bump(c.skill, skillName(COMMAND.exec(t)?.[1]))
    }
    if (!Array.isArray(blocks)) continue
    for (const b of blocks) {
      if (b?.type !== 'tool_use' || typeof b.name !== 'string') continue
      if (b.name === 'Skill') bump(c.skill, skillName(b.input?.skill))
      else if (b.name === 'Agent' || b.name === 'Task') bump(c.agent, typeof b.input?.subagent_type === 'string' ? b.input.subagent_type : 'general-purpose')
      else if (b.name.startsWith('mcp__')) bump(c.mcp, b.name.split('__')[1])
    }
  }
}

function transcripts(dir, since) {
  const out = []
  const walk = (d, depth) => {
    let entries
    try {
      entries = fs.readdirSync(d, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of entries) {
      const p = path.join(d, e.name)
      if (e.isDirectory()) {
        if (e.name !== 'memory' && depth < MAX_DEPTH) walk(p, depth + 1)
      } else if (e.isFile() && e.name.endsWith('.jsonl')) {
        try {
          const st = fs.statSync(p)
          if (st.mtimeMs >= since) out.push({ p, size: st.size, mtimeMs: st.mtimeMs })
        } catch {}
      }
    }
  }
  walk(dir, 0)
  return out.sort((a, b) => b.mtimeMs - a.mtimeMs)
}

// the heaviest names stay when a map is past its bound
const top = map => Object.fromEntries([...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, MAX_NAMES))

export function count({ cwd, claudeHome, days, now = Date.now(), maxMs = MAX_MS, maxFiles = MAX_FILES, maxBytes = MAX_BYTES }) {
  const c = { skill: new Map(), agent: new Map(), mcp: new Map() }
  const started = Date.now()
  const dir = projectDir(claudeHome, cwd)
  let files = 0
  let bytes = 0
  let cut = false
  for (const f of dir !== null ? transcripts(dir, now - days * 864e5) : []) {
    if (files >= maxFiles || bytes + f.size > maxBytes || Date.now() - started > maxMs) {
      cut = true
      break
    }
    if (f.size > MAX_FILE_BYTES) {
      cut = true
      continue
    }
    try {
      countText(fs.readFileSync(f.p, 'utf8'), c)
    } catch {
      continue
    }
    files++
    bytes += f.size
  }
  return { day: new Date(now).toISOString().slice(0, 10), days, files, cut, skill: top(c.skill), agent: top(c.agent), mcp: top(c.mcp) }
}

// a fixture with one call of each kind, an old file past the window and a second file for the caps
function selftest() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'usage-count-'))
  let bad = 0
  const check = (name, ok) => {
    if (!ok) bad++
    console.log(`${ok ? 'pass' : 'FAIL'}  ${name}`)
  }
  try {
    const cwd = path.join(tmp, 'My Repo')
    const home = path.join(tmp, 'home')
    const pdir = path.join(home, 'projects', path.resolve(cwd).replace(/[^a-zA-Z0-9]/g, '-'))
    fs.mkdirSync(path.join(pdir, 'sub', 'agents'), { recursive: true })
    fs.mkdirSync(path.join(pdir, 'memory'), { recursive: true })
    fs.mkdirSync(cwd, { recursive: true })
    const use = (name, input) => JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', name, input }] } })
    const lines = [
      use('Skill', { skill: 'lint' }),
      use('Skill', { skill: 'anthropic-skills:docx' }),
      use('Agent', { subagent_type: 'budget' }),
      use('Agent', {}),
      use('mcp__shop__list', {}),
      use('mcp__shop__read', {}),
      use('Bash', { command: 'echo "tool_use" mcp__fake__x' }),
      JSON.stringify({ type: 'user', message: { content: '<command-name>/lint</command-name>\n<command-message>lint</command-message>' } }),
      JSON.stringify({ type: 'user', message: { content: [{ type: 'text', text: '<command-name>/clear</command-name>' }] } }),
      JSON.stringify({ type: 'user', message: { content: 'look at this: <command-name>/quoted</command-name>' } }),
      JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', content: '<command-name>/result</command-name>' }] } }),
      use('Write', { content: '<command-name>/written</command-name>' }),
      '{ not json "tool_use"',
      use('Skill', { skill: 'x'.repeat(101) }),
    ]
    fs.writeFileSync(path.join(pdir, 'a.jsonl'), `${lines.join('\n')}\n`)
    fs.writeFileSync(path.join(pdir, 'sub', 'agents', 'b.jsonl'), `${use('mcp__docs__read', {})}\n`)
    fs.writeFileSync(path.join(pdir, 'memory', 'c.jsonl'), `${use('Skill', { skill: 'never' })}\n`)
    fs.writeFileSync(path.join(pdir, 'old.jsonl'), `${use('Skill', { skill: 'old' })}\n`)
    const now = Date.now()
    fs.utimesSync(path.join(pdir, 'old.jsonl'), new Date(now - 40 * 864e5), new Date(now - 40 * 864e5))
    fs.utimesSync(path.join(pdir, 'sub', 'agents', 'b.jsonl'), new Date(now - 864e5), new Date(now - 864e5))

    const r = count({ cwd, claudeHome: home, days: 30, now })
    check('skills by the Skill tool and by a typed slash command, plugin prefix dropped, a quoted tag not', JSON.stringify(r.skill) === JSON.stringify({ lint: 2, docx: 1, clear: 1 }))
    check('agents, the default one by its name', JSON.stringify(r.agent) === JSON.stringify({ budget: 1, 'general-purpose': 1 }))
    check('MCP servers, a subfolder too, a tool name inside a command not', JSON.stringify(r.mcp) === JSON.stringify({ shop: 2, docs: 1 }))
    check('2 files read, the old one and the memory folder not', r.files === 2 && r.cut === false)
    check('the day and the span', /^\d{4}-\d{2}-\d{2}$/.test(r.day) && r.days === 30)
    check('40 days reach the old file', count({ cwd, claudeHome: home, days: 60, now }).skill.old === 1)
    const one = count({ cwd, claudeHome: home, days: 30, now, maxFiles: 1 })
    check('the file cap keeps the newest and says cut', one.files === 1 && one.cut === true && one.skill.lint === 2 && one.mcp.docs === undefined)
    check('the byte cap says cut', count({ cwd, claudeHome: home, days: 30, now, maxBytes: 10 }).cut === true)
    check('the time cap says cut', count({ cwd, claudeHome: home, days: 30, now, maxMs: -1 }).cut === true)
    const none = count({ cwd: path.join(tmp, 'nowhere'), claudeHome: home, days: 30, now })
    check('a folder with no transcripts counts nothing', none.files === 0 && none.cut === false && Object.keys(none.skill).length === 0)
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
  console.log(bad > 0 ? `\nselftest FAILED (${bad})` : '\nselftest ok')
  return bad > 0 ? 1 : 0
}

// run as a program only: the tests import count() and countText()
if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))) {
  const args = parseArgs(process.argv.slice(2))
  if (args.selftest) process.exit(selftest())
  const claudeHome = path.resolve(args.claudeHome ?? process.env.CLAUDE_CONFIG_DIR ?? path.join(os.homedir(), '.claude'))
  console.log(JSON.stringify(count({ cwd: args.cwd, claudeHome, days: args.days })))
}
