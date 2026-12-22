// Injects a handoff block into the new chat's context.
// SessionStart: the newest block in cwd/.task/*.md. The hook cannot see the prompt yet, so this is a fallback and may be a
// parallel chat's file. When another chat holds that file's live lease and this chat is not bound to it, a notice replaces the
// block. An unreadable store reads as no lease.
// UserPromptSubmit: a prompt that names one .task/<work>.md gets that file's block, which wins over the SessionStart one. A
// prompt with continue or resume always gets it; a short prompt without the word gets it once per session and file. A file
// another chat drives keeps its block (the person named it) with a note above it naming the driver; when the block is held
// back, the note comes alone.
// After the block come lines copied verbatim from the same file's body: goal, "now" line, decisions, open steps. Copied by
// code, never restated.
// Read only, no network, exits quietly on any error (never blocks the session). Budget: one run per session start and per
// prompt; per run at most 20 file reads, one git call (2 s cap), 9000 chars out (~2.3k tokens: block 6000 + copied lines 3000)
// and up to 3 store files of at most 20 MB (1.5 MB parses in ~15 ms).
import fs from 'node:fs';
import path from 'node:path';
import { ARCHIVE, DECISION, GOAL, HEAD, NOW, RESUME } from '../src/legacy.mjs';
import { folderOf, planStat, readGit, readInput, repoRoot, sessionOf, stateDir, stores, taskDir } from './guard.mjs';
import { SAFE_FILE } from '../src/names.mjs';

const MAX_BLOCK_CHARS = 6000; // ~1.5k tokens; a block is 1-2 KB, the cap guards against a runaway one
const MAX_OTHERS = 5;
const MAX_PROMPT_CHARS = 4000; // a hand-over prompt is one line; a long prompt that names a file is work, not a hand-over
const MAX_SHORT_PROMPT_CHARS = 400; // this short and naming one file: a hand-over even without the word
const MAX_NOTE_PROMPT_CHARS = 1_000_000; // the driver note: taskpass binds by a prompt of any length; the scan is linear
const MAX_DECISIONS = 20; // lines; the newest (last in the file) are kept
const MAX_OPEN = 10; // open checkboxes, first in the file
const MAX_LINE_CHARS = 300;
const MAX_EXTRA_CHARS = 3000; // ~750 tokens for everything copied from the body
const STALE_MS = 10 * 60_000; // the body changed this long after the block's header: the block may be behind
const UNCOMMITTED_H = 24; // younger uncommitted changes are a live chat's, older ones were forgotten
const GIT_TIMEOUT_MS = 2000;
const MAX_SEEN = 50; // files remembered per session
const CONTINUE = new RegExp(`\\b(?:${RESUME})\\b`, 'i');
const TASK_REF = /\.task[\\/]([A-Za-z0-9._-]{1,80}\.md)(?![A-Za-z0-9._-])/g;
const NOT_TASK = new RegExp(ARCHIVE, 'i');
const BLOCK_HEAD = new RegExp(`^## (?:${HEAD})(?: |$)`);
const BLOCK_START = new RegExp(`^## (?:${HEAD})`, 'gm');
const HEADER_TIME = new RegExp(`^## (?:${HEAD}) (\\d{4}-\\d{2}-\\d{2})(?:T(\\d{2}):(\\d{2})Z)?`);
const GOAL_LINE = new RegExp(`^(?:${GOAL}):[ \\t]*(?!-\\s*$)\\S`);
const NOW_LINE = new RegExp(`^(?:${NOW}):[ \\t]*\\S`);
const DECISION_LINE = new RegExp(`^(?:${DECISION}):[ \\t]*\\S`);

// taskpass's values, in src/: LEASE_TTL_MS, leaseKey (bind.ts), SANE_TITLE (title.ts), bondKey (store.ts), normPath (text.ts)
const LEASE_TTL_MS = 30 * 60_000;
const MAX_LEASE_SESSION = 200;
const SANE_TITLE = /^(?:(?:[a-hjkmnp-z2-9]{2}|T[1-9][0-9]{0,5})-)?[a-z0-9]+(?:-[a-z0-9]+)*-[1-9][0-9]{0,3}$/;
const normPath = (p) => p.split('\\').join('/').replace(/\/+$/, '').toLowerCase();

// the chat that drives cwd's .task/<file> by taskpass's lease, as { name, ageMin }; null when the lease is free, expired,
// this chat's, malformed, or the store unreadable, and, when bondHides, when this chat is bound to the file (a /clear or
// resume). The prompt path passes bondHides false: taskpass may bind the chat by that same prompt before this hook reads.
function otherDriver(cwd, file, sid, bondHides = true) {
  const key = `lease:${normPath(cwd)}#${file}`;
  const now = Date.now();
  let found = null;
  for (const s of stores()) {
    const bond = bondHides && sid !== '' ? s[`bond:${sid}`] : null;
    if (bond !== null && typeof bond === 'object' && bond.file === file) return null;
    const l = s[key];
    if (l === null || typeof l !== 'object') continue;
    if (typeof l.session !== 'string' || l.session === '' || l.session.length > MAX_LEASE_SESSION || l.session === sid) continue;
    if (!Number.isSafeInteger(l.token) || l.token < 0) continue;
    if (typeof l.at !== 'number' || !Number.isFinite(l.at) || l.at <= 0 || now - l.at > LEASE_TTL_MS) continue;
    const name = typeof l.title === 'string' && l.title.length <= 80 && SANE_TITLE.test(l.title) ? l.title : l.session.replace(/[^A-Za-z0-9-]/g, '').slice(0, 8);
    found = { name: name || 'unknown', ageMin: Math.max(0, Math.round((now - l.at) / 60_000)) };
  }
  return found;
}

// the last handoff block of a task file's text, or null
function lastBlock(t) {
  const start = [...t.matchAll(BLOCK_START)].at(-1)?.index;
  if (start === undefined) return null;
  const rest = t.slice(start);
  const next = rest.indexOf('\n## ', 3);
  let block = next === -1 ? rest : rest.slice(0, next);
  if (block.length > MAX_BLOCK_CHARS) block = block.slice(0, MAX_BLOCK_CHARS) + '\n[... cut, continues in the file]';
  return block.trim();
}

// the file's lines outside handoff blocks and code fences: where the plan, the decisions and the checkboxes live
function bodyLines(t) {
  const out = [];
  let inBlock = false;
  let inFence = false;
  for (const l of t.replace(/\r\n/g, '\n').split('\n')) {
    if (BLOCK_HEAD.test(l)) inBlock = true;
    else if (inBlock && /^#{1,2} \S/.test(l)) inBlock = false;
    if (inBlock) continue;
    if (/^\s*```/.test(l)) {
      inFence = !inFence;
      continue;
    }
    if (!inFence) out.push(l);
  }
  return out;
}

const cut = (l) => {
  const s = l.trim();
  return s.length > MAX_LINE_CHARS ? s.slice(0, MAX_LINE_CHARS) + ' [cut]' : s;
};

// goal, "now" line, decisions and open steps, copied as they stand; '' when the body has none
function copied(t) {
  const lines = bodyLines(t);
  const goal = lines.find((l) => GOAL_LINE.test(l));
  const now = lines.filter((l) => NOW_LINE.test(l)).pop();
  const decisions = lines.filter((l) => DECISION_LINE.test(l));
  // an open step with its wrapped lines (indented, not a list item), so a step cut at the line end still reads
  const open = [];
  lines.forEach((l, i) => {
    if (!/^\s*- \[ \] \S/.test(l)) return;
    let step = l.trim();
    for (let k = i + 1; k < lines.length && /^\s{2,}[^\s-]/.test(lines[k]) && step.length <= MAX_LINE_CHARS; k++) step += ` ${lines[k].trim()}`;
    open.push(step);
  });
  if (!goal && !now && !decisions.length && !open.length) return '';
  const out = ['Copied by the hook from the same file\'s body, verbatim, not a summary. Decisions are made: do not ask or decide them again.'];
  if (goal) out.push(cut(goal));
  if (now) out.push(cut(now));
  if (decisions.length > MAX_DECISIONS) out.push(`(${decisions.length - MAX_DECISIONS} earlier decision lines are in the file: grep -n "^Decision:")`);
  for (const d of decisions.slice(-MAX_DECISIONS)) out.push(cut(d));
  if (open.length) {
    out.push(`Open steps (${Math.min(open.length, MAX_OPEN)} of ${open.length}):`);
    for (const o of open.slice(0, MAX_OPEN)) out.push(cut(o));
  }
  const text = out.join('\n');
  return text.length > MAX_EXTRA_CHARS ? text.slice(0, MAX_EXTRA_CHARS) + '\n[... cut, the rest is in the file]' : text;
}

// the block's header minute against the file's last change: a body edited later may hold a newer state than the block
function staleNote(block, mtimeMs) {
  const m = HEADER_TIME.exec(block);
  if (!m) return '';
  const ts = Date.parse(`${m[1]}T${m[2] ? `${m[2]}:${m[3]}` : '23:59'}:00Z`);
  if (Number.isNaN(ts) || mtimeMs - ts <= STALE_MS) return '';
  const h = Math.max(1, Math.round((mtimeMs - ts) / 3600000));
  return `The file changed about ${h} h after this block was written: the body may be newer than the block. Where they differ, the "now" line and the checkboxes below win.`;
}

// one git call, capped; any failure reads as "no note"
function uncommittedNote(cwd, file, mtimeMs) {
  const ageH = Math.round((Date.now() - mtimeMs) / 3600000);
  if (ageH < UNCOMMITTED_H) return '';
  try {
    const out = readGit(cwd, ['status', '--porcelain', '--', `.task/${file}`], GIT_TIMEOUT_MS);
    return out.trim() === '' ? '' : `.task/${file} has uncommitted changes, ${ageH} h old: git does not have them. Put the file in this work's closing commit.`;
  } catch {
    return '';
  }
}

// what follows the block for one file: notes first, then the copied lines
function tail(cwd, file, text, block, mtimeMs) {
  return [staleNote(block, mtimeMs), uncommittedNote(cwd, file, mtimeMs), copied(text)].filter((s) => s !== '');
}

// the files whose block this session already got, so a short prompt does not bring the same block twice
function seenPath(sid, make = false) {
  const dir = sid === '' ? null : stateDir(make);
  return dir === null ? null : path.join(dir, `${sid}.inject.json`);
}
function seen(sid) {
  try {
    const v = JSON.parse(fs.readFileSync(seenPath(sid), 'utf8'));
    return Array.isArray(v) ? v.filter((f) => typeof f === 'string' && SAFE_FILE.test(f)).slice(-MAX_SEEN) : [];
  } catch {
    return [];
  }
}
function remember(sid, file) {
  const p = seenPath(sid, true);
  if (p === null) return;
  try {
    fs.writeFileSync(p, JSON.stringify([...seen(sid).filter((f) => f !== file), file].slice(-MAX_SEEN)));
  } catch {}
}

// one `.task/<work>.md` in the prompt is the chat's file; two or more name no single piece of work
function namedFile(prompt) {
  const names = new Set([...prompt.matchAll(TASK_REF)].map((m) => m[1]));
  if (names.size !== 1) return null;
  const [one] = names;
  return SAFE_FILE.test(one) && !NOT_TASK.test(one) ? one : null;
}

function emit(event, ctx) {
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: event, additionalContext: ctx } }));
}

function driverNote(file, driver) {
  return [
    `[UserPromptSubmit hook: handoff-inject] This prompt names .task/${file}, which is driven by chat ${driver.name} (taskpass lease renewed ${driver.ageMin} min ago): this chat does not drive it, gets no Auto prompt for it, and its handoff line for it is not saved. Its block is not shown here.`,
    'Work only on what the prompt asks, tell the person another chat drives this plan, and do not end an answer on its handoff line.',
  ].join('\n');
}

function onPrompt(cwd, prompt, sid) {
  if (typeof prompt !== 'string' || prompt.length > MAX_NOTE_PROMPT_CHARS) return;
  const file = namedFile(prompt);
  if (file === null) return;
  const asked = CONTINUE.test(prompt);
  const blockDue = prompt.length <= MAX_PROMPT_CHARS &&
    (asked || (prompt.length <= MAX_SHORT_PROMPT_CHARS && sid !== '' && !seen(sid).includes(file)));
  if (!blockDue) {
    const driver = otherDriver(cwd, file, sid, false);
    if (driver !== null) emit('UserPromptSubmit', driverNote(file, driver));
    return;
  }
  const dir = taskDir(cwd);
  const p = dir === null ? null : path.join(dir, file);
  const st = p === null ? null : planStat(p);
  if (st === null) return;
  const text = fs.readFileSync(p, 'utf8');
  const block = lastBlock(text);
  if (block === null) return;
  const ageH = Math.round((Date.now() - st.mtimeMs) / 3600000);
  const driver = otherDriver(cwd, file, sid, false);
  remember(sid, file);
  emit('UserPromptSubmit', [
    `[UserPromptSubmit hook: handoff-inject] Handoff block of .task/${file}, the file this prompt names (file changed ${ageH} h ago).`,
    ...(driver === null ? [] : [
      `.task/${file} is driven by chat ${driver.name} (taskpass lease renewed ${driver.ageMin} min ago): this chat does not drive it, gets no Auto prompt for it, and its handoff line for it is not saved.`,
      'Work only on what the prompt asks, tell the person another chat drives this plan, and do not end an answer on its handoff line.',
    ]),
    'This is the starting point of this chat. If the SessionStart block above names another file, it is a parallel chat\'s work: ignore it.',
    'The block is a note from one moment: verify its file and number claims before working (git log, first verification command).',
    '',
    block,
    '',
    ...tail(cwd, file, text, block, st.mtimeMs),
  ].join('\n').trimEnd());
}

function onStart(cwd, sid) {
  const dir = taskDir(cwd);
  if (dir === null) return;

  const files = fs
    .readdirSync(dir)
    .filter((f) => SAFE_FILE.test(f) && !NOT_TASK.test(f))
    .map((f) => {
      const p = path.join(dir, f);
      return { f, p, st: planStat(p) };
    })
    .filter((x) => x.st !== null)
    .map(({ f, p, st }) => ({ f, p, mtime: st.mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime)
    .slice(0, 20); // in a .task folder of 1000+ files only the newest 20 are read

  const withBlock = [];
  for (const x of files) {
    const text = fs.readFileSync(x.p, 'utf8');
    const block = lastBlock(text);
    if (block !== null) withBlock.push({ ...x, block, text: withBlock.length ? '' : text });
  }
  if (!withBlock.length) return;

  const top = withBlock[0];
  const ageH = Math.round((Date.now() - top.mtime) / 3600000);
  const others = withBlock.slice(1, 1 + MAX_OTHERS).map((x) => `.task/${x.f}`);
  const driver = otherDriver(cwd, top.f, sid);
  if (driver !== null) {
    // not remembered as sent: a short prompt naming the file still brings its block
    emit('SessionStart', [
      `[SessionStart hook: handoff-inject] Newest handoff block in this repo: .task/${top.f} is driven by chat ${driver.name} (taskpass lease renewed ${driver.ageMin} min ago); this chat is not bound to it.`,
      'Its block is not shown: do not continue that plan, and do not end an answer on its handoff line. If the person\'s prompt names that file, its block comes with the prompt.',
      others.length ? `\nOther files with a handoff block (not read): ${others.join(', ')}` : '',
    ].join('\n').trimEnd());
    return;
  }
  remember(sid, top.f);
  emit('SessionStart', [
    `[SessionStart hook: handoff-inject] Newest handoff block in this repo: .task/${top.f} (file changed ${ageH} h ago).`,
    'If the first prompt names another .task file, that file\'s block comes with the prompt and wins: this one may be a parallel chat\'s.',
    'Do not read the whole .task file; find the section you need with Grep.',
    'The block is a note from one moment: verify its file and number claims before working (git log, first verification command).',
    '',
    top.block,
    '',
    ...tail(cwd, top.f, top.text, top.block, top.mtime),
    others.length ? `\nOther files with a handoff block (not read): ${others.join(', ')}` : '',
  ].join('\n').trimEnd());
}

function main() {
  const j = readInput();
  const cwd = repoRoot(folderOf(j.cwd));
  const sid = sessionOf(j.session_id);
  if (j.hook_event_name === 'UserPromptSubmit') onPrompt(cwd, j.prompt, sid);
  else if (j.hook_event_name === 'SessionStart') onStart(cwd, sid);
}

try {
  main();
} catch {}
process.exit(0);
