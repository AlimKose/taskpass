#!/usr/bin/env node
// Status line: context % from Claude Code, age of the newest handoff block under .task/, background task count written by
// handoff-check. Reads stdin JSON and small files only; no git, no network. Any failure prints what it can and exits 0.
// Docs: code.claude.com/docs/en/statusline
import fs from 'node:fs';
import path from 'node:path';
import { ARCHIVE, HEAD } from '../src/legacy.mjs';
import { SAFE_FILE } from '../src/names.mjs';
import { folderOf, planStat, readInput, sessionOf, stateDir, taskDir } from './guard.mjs';

// a share {0..100} %, the warning from {1..100} %, running tasks {0..10,000}; a figure out of its bounds is not shown
const within = (v, min, max) => typeof v === 'number' && v >= min && v <= max;
const pctSet = Number(process.env.TASKPASS_CTX_PCT);
const WARN = within(pctSet, 1, 100) ? pctSet : 70;
const HEADER = new RegExp(`^## (?:${HEAD}) (\\d{4}-\\d{2}-\\d{2})(?:T(\\d{2}):(\\d{2})Z)?`, 'gm');
const ARCHIVE_NAME = new RegExp(ARCHIVE, 'i');

const read = (p) => { try { return planStat(p) !== null ? fs.readFileSync(p, 'utf8') : ''; } catch { return ''; } };
const json = (p) => { try { const j = JSON.parse(read(p) || 'null'); return j && typeof j === 'object' ? j : {}; } catch { return {}; } };
const age = (ms) => { const m = Math.floor(ms / 60_000); if (m < 1) return '<1m'; if (m < 60) return `${m}m`; const h = Math.floor(m / 60); return h < 48 ? `${h}h${m % 60 ? ` ${m % 60}m` : ''}` : `${Math.floor(h / 24)}d`; };

const input = readInput();

const pct = input?.context_window?.used_percentage;
const hasPct = within(pct, 0, 100);
const sid = sessionOf(input.session_id);
const kept = stateDir();

const color = (s, c) => `\x1b[${c}m${s}\x1b[0m`;
const ctxText = hasPct ? `ctx ${Math.round(pct)}%` : 'ctx -';
const parts = [hasPct && pct >= 85 ? color(ctxText, 31) : hasPct && pct >= WARN ? color(ctxText, 33) : ctxText];

// newest block header under <repo>/.task, walking up at most 12 levels from the session directory
let dir = folderOf(input.workspace?.current_dir);
let plans = null;
for (let i = 0; i < 12 && plans === null; i++) {
  plans = taskDir(dir);
  const up = path.dirname(dir);
  if (up === dir) break;
  dir = up;
}
if (plans !== null) {
  let latest = Number.NaN;
  let files = [];
  try { files = fs.readdirSync(plans).filter((f) => SAFE_FILE.test(f) && !ARCHIVE_NAME.test(f)); } catch {}
  files = files.map((f) => { const p = path.join(plans, f); return { p, m: planStat(p)?.mtimeMs ?? 0 }; }).sort((a, b) => b.m - a.m).slice(0, 20);
  for (const { p } of files) {
    for (const m of read(p).matchAll(HEADER)) {
      const ts = Date.parse(`${m[1]}T${m[2] ? `${m[2]}:${m[3]}` : '23:59'}:00Z`);
      if (!Number.isNaN(ts) && !(ts <= latest)) latest = ts;
    }
  }
  parts.push(Number.isFinite(latest) ? `handoff ${age(Date.now() - latest)}` : 'no handoff');
}

if (sid && kept !== null) {
  const bg = json(path.join(kept, `${sid}.bg.json`));
  if (Number.isInteger(bg.bg) && within(bg.bg, 0, 10_000)) parts.push(bg.bg > 0 ? color(`bg ${bg.bg}`, 33) : 'bg 0');
}

console.log(parts.join(' · '));
