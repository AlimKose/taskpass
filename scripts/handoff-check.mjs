// Stop hook, silent while stop_hook_active or on any error. It never costs a model turn: a nudge that makes the model write the
// block re-reads the whole chat.
// When a commit outside .task/*.md landed after the newest block of the chat's bound plan and no block names HEAD, the hook
// writes a plain block itself through handoff-write.mjs (no commit): Where = HEAD and its subject, Next = the plan's first open
// step not on hold. Only into the plan taskpass binds this chat to (bond:<sid>), and never into a plan another chat drives by a
// live lease. An unbound chat gets nothing. taskpass saves the answer's own handoff line before this hook runs, so a block that
// names HEAD keeps it silent.
// Also writes {bg, at} to <session_id>.bg.json for the status line. Silent while anything runs (a subagent, a background
// command, a session cron; unknown counts as running). The mode does not matter: Off hides buttons and notes, and the plain block
// is part of the record that Off keeps.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ARCHIVE, FINDINGS, HEAD, TAG } from '../src/legacy.mjs';
import { normPath, SAFE_FILE } from '../src/names.mjs';
import { folderOf, otherRoot, planStat, readGit, readInput, repoRoot, sessionOf, stateDir, stores, taskDir } from './guard.mjs';

const ARCHIVE_NAME = new RegExp(ARCHIVE, 'i');
const WRITER = fileURLToPath(new URL('./handoff-write.mjs', import.meta.url));

const HEADER = new RegExp(`^## (?:${HEAD}) (\\d{4}-\\d{2}-\\d{2})(?:T(\\d{2}):(\\d{2})Z)?(?: · (\\S+))?`, 'm');
const BLOCK_START = new RegExp(`^## (?:${HEAD})`, 'gm');
const SKIPPED = new RegExp(`^(?:${FINDINGS}|${TAG})\\b`, 'i');
const FINISHED = new Set(['completed', 'done', 'failed', 'killed', 'cancelled', 'canceled', 'stopped', 'finished']);
const sha = (s) => crypto.createHash('sha1').update(s).digest('hex').slice(0, 12);

// -1 = unknown (treat as busy), else number of running background tasks + crons
function runningCount(j) {
  if (!Array.isArray(j.background_tasks)) return -1;
  const tasks = j.background_tasks.filter((t) => !(t && typeof t.status === 'string' && FINISHED.has(t.status.toLowerCase()))).length;
  const crons = Array.isArray(j.session_crons) ? j.session_crons.length : 0;
  return tasks + crons;
}

// taskpass's values, in src/: LEASE_TTL_MS, leaseKey (bind.ts), bondKey (store.ts)
const LEASE_TTL_MS = 30 * 60_000;
const MAX_LEASE_SESSION = 200;
const MAX_WHERE_SUBJECT = 200;
const MAX_NEXT = 300;
const WRITER_TIMEOUT_MS = 6000; // the hook's own timeout is 8 s

// the plan taskpass binds this chat to, or null
function boundFile(all, sid) {
  if (!sid) return null;
  for (const s of all) {
    const b = s[`bond:${sid}`];
    if (b !== null && typeof b === 'object' && typeof b.file === 'string' && SAFE_FILE.test(b.file) && !ARCHIVE_NAME.test(b.file)) return b.file;
  }
  return null;
}

// another chat holds a live lease on root's .task/<file> (handoff-inject.mjs otherDriver, same checks)
function drivenByOther(all, root, file, sid) {
  const key = `lease:${normPath(root)}#${file}`;
  const now = Date.now();
  for (const s of all) {
    const l = s[key];
    if (l === null || typeof l !== 'object') continue;
    if (typeof l.session !== 'string' || l.session === '' || l.session.length > MAX_LEASE_SESSION || l.session === sid) continue;
    if (!Number.isSafeInteger(l.token) || l.token < 0) continue;
    if (typeof l.at !== 'number' || !Number.isFinite(l.at) || l.at <= 0 || now - l.at > LEASE_TTL_MS) continue;
    return true;
  }
  return false;
}

// the newest block of one plan's text, as { ts, head }, or null
function blockOf(t) {
  const at = [...t.matchAll(BLOCK_START)].at(-1)?.index;
  if (at === undefined) return null;
  const m = HEADER.exec(t.slice(at));
  if (!m) return null;
  const ts = Date.parse(`${m[1]}T${m[2] ? `${m[2]}:${m[3]}` : '23:59'}:00Z`);
  return Number.isNaN(ts) ? null : { ts, head: m[4] };
}

// one line, control characters and `-->` out, at most max characters
const clean = (s, max) => {
  const one = String(s).replace(/[\u0000-\u001f\u007f]+/g, ' ').split('-->').join('->').replace(/ {2,}/g, ' ').trim();
  return one.length > max ? `${one.slice(0, max - 1)}…` : one;
};

// Older Node versions cannot load the TypeScript plan reader. Keep their step-only fallback.
const reader = await import('../src/plan.ts').catch(() => null);

// the first outermost open box outside Findings and handoff blocks whose text carries no (on hold: …) marker and no [ask]; its first line
function nextBox(t) {
  if (reader) {
    const next = reader.nextBoxLine(t);
    return next === null ? null : clean(next, MAX_NEXT);
  }
  const lines = t.replace(/\r\n/g, '\n').split('\n');
  let skip = false;
  for (let i = 0; i < lines.length; i++) {
    const h = /^#{1,2} (.*)$/.exec(lines[i]);
    if (h) {
      skip = SKIPPED.test(h[1].trim());
      continue;
    }
    if (skip) continue;
    const m = /^- \[ \] (.*)$/.exec(lines[i]);
    if (!m) continue;
    let all = m[1];
    for (let j = i + 1; j < lines.length && /^\s+\S/.test(lines[j]); j++) all += ` ${lines[j].trim()}`;
    if (/\(on hold:|\[ask\]/i.test(all)) continue;
    return clean(m[1], MAX_NEXT);
  }
  return null;
}

function main() {
  const j = readInput();
  if (j.stop_hook_active) return;
  let cwd = repoRoot(folderOf(j.cwd));
  const sid = sessionOf(j.session_id);
  const kept = stateDir(true);
  const running = runningCount(j);
  if (sid && kept !== null) {
    try {
      fs.writeFileSync(path.join(kept, `${sid}.bg.json`), JSON.stringify({ bg: Math.max(running, 0), at: Date.now() }));
    } catch {}
  }

  // with no place to note the commit it wrote for, it would write again at each turn end
  if (running !== 0 || kept === null) return;

  const all = stores();
  const file = boundFile(all, sid);
  if (file === null) return;
  cwd = otherRoot(all, sid, file) ?? cwd;
  const dir = taskDir(cwd);
  if (dir === null) return;
  const abs = path.join(dir, file);
  if (planStat(abs) === null) return;
  if (drivenByOther(all, cwd, file, sid)) return;
  const text = fs.readFileSync(abs, 'utf8');
  const latest = blockOf(text);
  if (!latest) return;

  const since = new Date(latest.ts).toISOString();
  // a commit that touched the plan file carries its block, not a gap
  const carried = new Set(readGit(cwd, ['log', `--since=${since}`, '--format=%h', '--', `.task/${file}`]).split('\n').filter(Boolean));
  const commits = readGit(cwd, ['log', `--since=${since}`, '--format=%h', '--', '.', ':(exclude).task', ':(exclude,glob)**/*.md'])
    .split('\n')
    .filter((h) => h && !carried.has(h));
  if (!commits.length) return;
  const head = readGit(cwd, ['rev-parse', '--short', 'HEAD']);
  // a block that names HEAD came after this commit, whatever minute its header floors to (taskpass's turn-end block)
  if (latest.head === head) return;
  const state = path.join(kept, `check-${sha(`${cwd}#${file}`)}.txt`);
  let seen = '';
  try {
    seen = fs.readFileSync(state, 'utf8').trim();
  } catch {}
  if (seen === head) return;
  fs.writeFileSync(state, head);
  const subject = clean(readGit(cwd, ['log', '-1', '--format=%s']), MAX_WHERE_SUBJECT);
  const body =
    `Where: plain block by the Stop hook, no model turn: HEAD ${head} ${subject}; ${commits.length} code commit(s) since the last block\n` +
    `Next: ${nextBox(text) ?? '-'}\nPitfall: -\nOpen question: -\n`;
  // no --commit: the plan file may hold another chat's hunk; a failed write (plan order drift, a lock) stays silent
  spawnSync(process.execPath, [WRITER, abs], {
    cwd,
    input: body,
    timeout: WRITER_TIMEOUT_MS,
    stdio: ['pipe', 'ignore', 'ignore'],
    windowsHide: true,
  });
}

try {
  main();
} catch {}
process.exit(0);
