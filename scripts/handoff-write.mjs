#!/usr/bin/env node
// Writes one handoff block, in one call: every extra tool call re-reads the whole chat.
//   node handoff-write.mjs <path/.task/<work>.md> [--title <slug>] [--supersede] [--commit "<message>" [<paths>...]] < body
// body = the block lines (Where: / Next: / Pitfall: / Open question:). Every handoff block in the file moves to <same
// dir>/handoff-archive.md, the new one is appended with the real UTC minute, and --commit commits only the task file, the
// archive and the listed paths (`git commit -- <paths>`: what other chats staged stays out).
// --supersede: a block under the same title (same HEAD) is replaced, not archived. One exception: a replaced block that names a
// pitfall goes to the archive when the new block names none, so a pitfall cannot vanish in a rewrite.
// Refused with exit 1, nothing written, while an Order line and the open boxes' order disagree (src/plan-order.mjs).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
// box order = run order: one checker for the plugin and this script
import { orderDrift } from '../src/plan-order.mjs';
import { ARCHIVE, HEAD, OLD_FIELDS, PITFALL } from '../src/legacy.mjs';
import { SAFE_FILE } from '../src/names.mjs';
import { isLink, MAX_PLAN_BYTES, planStat } from './guard.mjs';

const MAX_BODY_BYTES = 6000; // a block is ~4 lines; 6 KB is a runaway, not a handoff
const MAX_BODY_LINES = 40;
const MAX_MSG = 5000;
const MAX_PATHS = 200;
const ARCHIVE_NAME = new RegExp(ARCHIVE, 'i');
const BLOCK_START = new RegExp(`^## (?:${HEAD})`);
const PITFALL_LINE = new RegExp(`^(?:${PITFALL}):[ \\t]*(.*)$`, 'm');
const LOCK_RETRIES = 5; // index.lock = another chat is committing: wait, never delete it
const LOCK_WAIT_MS = 3000;

const die = (m) => {
  process.stderr.write(`handoff-write: ${m}\n`);
  process.exit(1);
};
const git = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const headOf = (cwd) => {
  try {
    return git(cwd, ['rev-parse', '--short', 'HEAD']);
  } catch {
    return null;
  }
};
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

const argv = process.argv.slice(2);
const file = argv.shift();
if (!file || !file.endsWith('.md') || file.length > 1024) die('first argument must be the .task/<work>.md file');
const abs = path.resolve(file);
if (path.basename(path.dirname(abs)) !== '.task') die(`not inside a .task directory: ${abs}`);
if (ARCHIVE_NAME.test(path.basename(abs))) die('refusing to write a block into the archive');
if (!SAFE_FILE.test(path.basename(abs))) die('the file name is 1-77 characters of [A-Za-z0-9._-] or the middle dot, then .md');
// a cloned repo may carry links: the plan, the archive and the folder are plain ones, so no write lands outside .task
for (const p of [path.dirname(abs), abs, path.join(path.dirname(abs), 'handoff-archive.md')]) if (isLink(p)) die(`refusing to write through a link: ${p}`);
if (!fs.existsSync(abs)) die(`missing: ${abs}`);
if (planStat(abs) === null) die(`no plain file, or too large (at most ${MAX_PLAN_BYTES} bytes): ${abs}`);
// An Order line that names another order than the open boxes' file order sends Auto to the wrong step: nothing is written until
// the file says one order. Move the box (or fix the line), run again.
const drift = orderDrift(fs.readFileSync(abs, 'utf8'));
if (drift !== null) die(`plan order drift in ${path.basename(abs)}: ${drift} (an Order line and the box order disagree; box order = run order, move the box, then write the block again)`);

let title = null;
let message = null;
let supersede = false;
const paths = [];
while (argv.length) {
  const a = argv.shift();
  if (a === '--title') title = argv.shift() ?? die('--title needs a value');
  else if (a === '--supersede') supersede = true;
  else if (a === '--commit') message = argv.shift() ?? die('--commit needs a message');
  else if (message !== null) paths.push(path.resolve(a));
  else die(`unknown argument: ${a}`);
}
if (title !== null && !/^[\w.-]{1,60}$/.test(title)) die('--title: 1-60 chars of [A-Za-z0-9_.-]');
if (message !== null && (message.trim().length === 0 || message.length > MAX_MSG)) die(`--commit message: 1-${MAX_MSG} chars`);

if (paths.length > MAX_PATHS) die(`--commit: at most ${MAX_PATHS} paths`);

const raw = fs.readFileSync(0);
if (raw.length === 0 || raw.length > MAX_BODY_BYTES) die(`body on stdin: 1-${MAX_BODY_BYTES} bytes`);
const body = raw.toString('utf8').replace(/\r\n/g, '\n').trim().replace(new RegExp(`^(${Object.keys(OLD_FIELDS).join('|')}):`, 'gm'), (_, k) => `${OLD_FIELDS[k]}:`);
if (body.split('\n').length > MAX_BODY_LINES) die(`body: at most ${MAX_BODY_LINES} lines`);
if (!/^Where:/m.test(body) || !/^Next:/m.test(body)) die('body needs "Where:" and "Next:" lines');
if (/^#{1,2} /m.test(body)) die('body must not contain # or ## headings');

const dir = path.dirname(abs);
// a block needs no repo, only --commit does: a folder with no git keeps its handoffs too
let root = path.dirname(dir);
try {
  root = git(dir, ['rev-parse', '--show-toplevel']);
} catch (e) {
  if (message !== null) die(`--commit needs a git repo: ${String(e.stderr || e.message).trim().split('\n')[0]}`);
}
const real = (p) => { try { return fs.realpathSync.native(p); } catch { return p; } };
for (const p of paths) {
  // the folder is resolved, not the path itself: a link or a deleted file is committed as what it is
  const rel = path.relative(real(root), path.join(real(path.dirname(p)), path.basename(p)));
  if (rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) die(`--commit: outside the repo: ${p}`);
}
// the commit of the project the plan is for, which the Stop hook compares: a .task that is a git repo of its own has another
if (title === null) title = headOf(path.dirname(dir)) ?? headOf(root) ?? 'no-commit';

// a block runs from its header to the next # / ## heading or the end of the file
const lines = fs.readFileSync(abs, 'utf8').replace(/\r\n/g, '\n').split('\n');
const keep = [];
const moved = [];
let cur = null;
for (const l of lines) {
  if (BLOCK_START.test(l)) {
    if (cur) moved.push(cur);
    cur = [l];
  } else if (cur && /^#{1,2} \S/.test(l)) {
    moved.push(cur);
    cur = null;
    keep.push(l);
  } else if (cur) cur.push(l);
  else keep.push(l);
}
if (cur) moved.push(cur);
const hasPitfall = (text) => !['', '-'].includes((PITFALL_LINE.exec(text)?.[1] ?? '').trim());
const replaced = (b) => supersede && b[0].endsWith(` · ${title}`) && !(hasPitfall(b.join('\n')) && !hasPitfall(body));
const archived = moved.filter((b) => !replaced(b));

const archive = path.join(dir, 'handoff-archive.md');
if (archived.length) {
  const blocks = archived.map((b) => b.join('\n').trimEnd()).join('\n\n');
  const prev = fs.existsSync(archive) ? fs.readFileSync(archive, 'utf8').trimEnd() : '# Handoff archive';
  fs.writeFileSync(archive, `${prev}\n\n${blocks}\n`);
}
const ts = `${new Date().toISOString().slice(0, 16)}Z`;
fs.writeFileSync(abs, `${keep.join('\n').trimEnd()}\n\n## HANDOFF ${ts} · ${title}\n${body}\n`);

let sha = '-';
if (message !== null) {
  const own = [abs, ...(archived.length ? [archive] : []), ...paths];
  for (let i = 0; ; i++) {
    try {
      git(root, ['add', '--', ...own]);
      git(root, ['commit', '-q', '-m', message, '--', ...own]);
      sha = git(root, ['rev-parse', '--short', 'HEAD']);
      break;
    } catch (e) {
      const err = String(e.stderr || e.message);
      if (!err.includes('index.lock') || i >= LOCK_RETRIES) die(`git: ${err.trim().split('\n').slice(-3).join(' | ')}`);
      sleep(LOCK_WAIT_MS);
    }
  }
}
process.stdout.write(`HANDOFF ${ts} · ${title} → ${path.relative(root, abs).split(path.sep).join("/")} (archive +${archived.length}) · commit ${sha}\n`);
