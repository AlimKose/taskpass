// usage: node handoff-check.test.mjs <handoff-check.mjs> <empty work dir> Incident #14: the Stop hook forced a model turn to
// write a missing block. It must never cost a turn: it writes a plain block itself into the chat's bound plan, or stays silent.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { normPath } from '../src/names.mjs';

const [hook, workArg] = process.argv.slice(2).map((p) => path.resolve(p));
const work = path.join(workArg, 'repo');
const tmp = path.join(workArg, 'tmp');
const store = path.join(workArg, 'store');
fs.rmSync(workArg, { recursive: true, force: true });
for (const d of [path.join(work, '.task'), tmp, store]) fs.mkdirSync(d, { recursive: true });
const git = (...a) => execFileSync('git', a, { cwd: work, encoding: 'utf8' }).trim();
git('init', '-q');
git('config', 'user.email', 't@example.invalid');
git('config', 'user.name', 't');
git('config', 'commit.gpgsign', 'false');
git('config', 'core.autocrlf', 'false');
const root = git('rev-parse', '--show-toplevel');

const PLAN = [
  '# plan',
  '',
  '## Steps',
  '- [x] 1. done step',
  '- [ ] 2. held step (on hold: waits for a date)',
  '- [ ] 3. open step three, first command ls',
  '  wrapped second line',
  '- [ ] 4. later step',
  '',
  '## Findings',
  '- [ ] a finding, not a step',
  '',
  '## HANDOFF 2026-01-01T10:00Z · seed000',
  'Where: old state',
  'Next: old next',
  'Pitfall: -',
  'Open question: -',
  '',
].join('\n');
const planPath = path.join(work, '.task', 'plan.md');
const plan = () => fs.readFileSync(planPath, 'utf8');
const reset = () => {
  fs.writeFileSync(planPath, PLAN);
  fs.rmSync(path.join(work, '.task', 'handoff-archive.md'), { force: true });
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp, { recursive: true });
};
fs.writeFileSync(planPath, PLAN);
fs.writeFileSync(path.join(work, 'seed.txt'), 'x\n');
git('add', '.');
git('commit', '-q', '-m', 'seed');
let k = 0;
const codeCommit = (subject) => {
  fs.writeFileSync(path.join(work, 'code.js'), `// ${k++}\n`);
  git('add', 'code.js');
  git('commit', '-q', '-m', subject, '--', 'code.js');
  return git('rev-parse', '--short', 'HEAD');
};
const setStore = (s) => fs.writeFileSync(path.join(store, 'taskpass_test.json'), JSON.stringify(s));
const SID = 'sess-a';
const bond = { [`bond:${SID}`]: { file: 'plan.md', at: Date.now() } };
const run = (input = {}) => {
  const r = spawnSync('node', [hook], {
    input: JSON.stringify({ cwd: work, session_id: SID, background_tasks: [], session_crons: [], last_assistant_message: 'done.', ...input }),
    encoding: 'utf8',
    env: { ...process.env, TASKPASS_STORE_DIR: store, TMP: tmp, TEMP: tmp, TMPDIR: tmp },
    timeout: 20000,
  });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
};
let n = 0;
let bad = 0;
const ok = (name, fn) => {
  reset();
  n++;
  try {
    fn();
    console.log(`ok ${n} ${name}`);
  } catch (e) {
    bad++;
    console.log(`not ok ${n} ${name}: ${String(e.message).split('\n')[0].slice(0, 160)}`);
  }
};
const lastHeader = (t) => [...t.matchAll(/^## HANDOFF .*$/gm)].pop()?.[0] ?? '';
const field = (t, f) => new RegExp(`^${f}: (.*)$`, 'm').exec(t.slice(t.lastIndexOf('\n## HANDOFF')))?.[1] ?? null;

ok('a bound chat whose code commit no block names gets a plain block from the hook, and no model turn', () => {
  setStore(bond);
  const head = codeCommit('fix: the thing works');
  const out = run();
  assert.equal(out, '', `the hook printed ${out}`);
  const t = plan();
  assert.match(lastHeader(t), new RegExp(` · ${head}$`));
  assert.match(field(t, 'Where'), new RegExp(`${head} fix: the thing works`));
  assert.equal(field(t, 'Next'), '3. open step three, first command ls');
  assert.equal(field(t, 'Pitfall'), '-');
  assert.match(fs.readFileSync(path.join(work, '.task', 'handoff-archive.md'), 'utf8'), /seed000/);
  assert.equal(git('rev-parse', '--short', 'HEAD'), head, 'the hook must not commit');
});

ok('a plan name with a middle dot gets its plain block too', () => {
  const f = 's36·local.md';
  const at = path.join(work, '.task', f);
  fs.writeFileSync(at, PLAN);
  setStore({ [`bond:${SID}`]: { file: f, at: Date.now() } });
  const head = codeCommit('fix: dotted');
  assert.equal(run(), '');
  assert.match(lastHeader(fs.readFileSync(at, 'utf8')), new RegExp(` · ${head}$`));
});

ok('with only held steps the next free finding is the plain block Next', () => {
  setStore(bond);
  fs.writeFileSync(planPath, PLAN.replace('- [ ] 3.', '- [x] 3.').replace('- [ ] 4.', '- [x] 4.')
    .replace('a finding, not a step', 'F16. review (on hold: person)\n- [ ] F17. fix label'));
  codeCommit('fix: finish the last step');
  run();
  assert.equal(field(plan(), 'Next'), 'F17. fix label');
});

ok('a step marked [ask] is not the plain block Next', () => {
  setStore(bond);
  fs.writeFileSync(planPath, PLAN.replace('- [ ] 3.', '- [ ] 3. [ask]'));
  codeCommit('fix: go past it');
  run();
  assert.match(field(plan(), 'Next'), /^4\./);
});

ok('a second stop after the plain block is silent and writes nothing', () => {
  setStore(bond);
  codeCommit('fix: second');
  run();
  const t = plan();
  assert.equal(run(), '');
  assert.equal(plan(), t);
});

ok('a chat bound to no plan is silent and writes nothing', () => {
  setStore({});
  codeCommit('fix: unbound');
  assert.equal(run(), '');
  assert.equal(plan(), PLAN);
});

ok('a plan another chat drives by a live lease gets no block from this chat', () => {
  setStore({ ...bond, [`lease:${normPath(root)}#plan.md`]: { session: 'sess-other', token: 3, at: Date.now(), title: 'pl-plan-2' } });
  codeCommit('fix: leased');
  assert.equal(run(), '');
  assert.equal(plan(), PLAN);
});

// Off hides the buttons and notes; the record, this block included, is kept. `settings` is a key older versions stored
ok('a chat set to Off gets its plain block too, and still no model turn', () => {
  setStore({ ...bond, settings: { mode: 'off' }, [`chatSettings:${SID}`]: { mode: 'off', threshold: 250_000, renew: 'tab', at: Date.now() } });
  const head = codeCommit('fix: off');
  assert.equal(run(), '');
  assert.match(lastHeader(plan()), new RegExp(` · ${head}$`));
});

ok('a running background task is silent and writes nothing', () => {
  setStore(bond);
  codeCommit('fix: running');
  assert.equal(run({ background_tasks: [{ id: 'x', status: 'running' }] }), '');
  assert.equal(plan(), PLAN);
});

ok('a commit subject with --> and control characters is cleaned in Where', () => {
  setStore(bond);
  codeCommit('fix: a --> b\tc');
  assert.equal(run(), '');
  const where = field(plan(), 'Where');
  assert.ok(!where.includes('-->'), where);
  assert.ok(!/[\u0000-\u001f]/.test(where), where);
});

ok('a plan with every step and finding closed or held names no step in Next', () => {
  setStore(bond);
  fs.writeFileSync(planPath, PLAN.replace('- [ ] 3.', '- [x] 3.').replace('- [ ] 4.', '- [x] 4.').replace('- [ ] a finding', '- [x] a finding'));
  codeCommit('fix: all closed');
  assert.equal(run(), '');
  assert.equal(field(plan(), 'Next'), '-');
});

// the plans may be kept in a git of their own inside .task: a block still names the project's commit, which this hook compares
ok('a plan folder that is a git repo of its own: a block written after the code commit is not written over', () => {
  const shop = path.join(workArg, 'shop');
  const task = path.join(shop, '.task');
  fs.mkdirSync(task, { recursive: true });
  const at = (cwd, ...a) => execFileSync('git', ['-c', 'user.email=t@example.invalid', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', ...a], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  const block = () => execFileSync('node', [path.join(path.dirname(hook), 'handoff-write.mjs'), path.join(task, 'plan.md')], { cwd: shop, input: 'Where: the chat wrote this\nNext: n\nPitfall: -\nOpen question: -\n', encoding: 'utf8' });
  const text = () => fs.readFileSync(path.join(task, 'plan.md'), 'utf8');
  fs.writeFileSync(path.join(task, 'plan.md'), PLAN);
  at(task, 'init', '-q');
  at(task, 'add', '.');
  at(task, 'commit', '-q', '-m', 'plans');
  // with no project repo around it the folder's own commit is all there is
  block();
  assert.match(lastHeader(text()), new RegExp(` · ${at(task, 'rev-parse', '--short', 'HEAD')}$`));
  at(shop, 'init', '-q');
  fs.writeFileSync(path.join(shop, '.gitignore'), '.task\n');
  fs.writeFileSync(path.join(shop, 'code.js'), '// 1\n');
  at(shop, 'add', '.');
  at(shop, 'commit', '-q', '-m', 'fix: code');
  block();
  setStore(bond);
  assert.equal(run({ cwd: shop }), '');
  assert.equal(field(text(), 'Where'), 'the chat wrote this');
  assert.match(lastHeader(text()), new RegExp(` · ${at(shop, 'rev-parse', '--short', 'HEAD')}$`));
});

console.log(`${n - bad} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
