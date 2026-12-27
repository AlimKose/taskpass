// What the scripts refuse: links out of .task, hook input and store values out of bounds, a program planted in the project.
// Real processes in a throwaway git repo, each run with its own temp and store folder.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { normPath } from '../src/names.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const at = f => join(root, f)
const BODY = 'Where: a\nNext: b\nPitfall: -\nOpen question: -\n'
const PLAN = '# w\n\n- [ ] 1. a\n\n## HANDOFF 2020-01-01T00:00Z · old\nWhere: marker\nNext: n\n'
const WINDOWS = process.platform === 'win32'
let base, repo, tmp, store, out, env

const git = (...a) => {
  const r = spawnSync('git', a, { cwd: repo, encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  return r.stdout.trim()
}
const node = (script, args, input, more = {}) => spawnSync(process.execPath, [at(script), ...args], { cwd: repo, input, encoding: 'utf8', env: { ...env, ...more }, timeout: 20_000 })
const write = (file, input = BODY, ...args) => node('scripts/handoff-write.mjs', [file, ...args], input)
const inject = e => {
  const r = node('scripts/handoff-inject.mjs', [], JSON.stringify({ cwd: repo, ...e }))
  assert.equal(r.status, 0)
  return r.stdout === '' ? null : JSON.parse(r.stdout).hookSpecificOutput.additionalContext
}
const line = e => node('scripts/statusline.mjs', [], typeof e === 'string' ? e : JSON.stringify(e)).stdout.trim()
// a file link needs a right some Windows accounts lack; a folder link (a junction there) never does
const link = (to, from, dir = false) => {
  try {
    symlinkSync(to, from, dir ? 'junction' : 'file')
    return true
  } catch (e) {
    if (e.code !== 'EPERM') throw e
    return false
  }
}

before(() => {
  base = mkdtempSync(join(tmpdir(), 'guard '))
  ;[repo, tmp, store, out] = ['repo', 'tmp', 'store', 'out'].map(d => join(base, d))
  for (const d of [join(repo, '.task'), tmp, store, out]) mkdirSync(d, { recursive: true })
  env = { ...process.env, TMP: tmp, TEMP: tmp, TMPDIR: tmp, TASKPASS_STORE_DIR: store }
  git('init', '-q')
  for (const [k, v] of [['user.name', 't'], ['user.email', 't@example.invalid'], ['commit.gpgsign', 'false'], ['core.autocrlf', 'false']]) git('config', k, v)
  writeFileSync(join(repo, '.task', 'w.md'), PLAN)
  git('add', '.')
  git('commit', '-qm', 'first')
})
after(() => rmSync(base, { recursive: true, force: true }))

test('the writer follows no link: a plan file, the archive or the .task folder that points elsewhere is refused, nothing is written', t => {
  const victim = join(out, 'victim.md')
  writeFileSync(victim, '# outside\n')
  if (!link(victim, join(repo, '.task', 'l.md'))) return t.skip('no right to make a file link')
  const r = write('.task/l.md')
  assert.equal(r.status, 1)
  assert.match(r.stderr, /link/)
  rmSync(join(repo, '.task', 'l.md'))

  link(victim, join(repo, '.task', 'handoff-archive.md'))
  const a = write('.task/w.md')
  assert.equal(a.status, 1)
  assert.match(a.stderr, /link/)
  assert.equal(readFileSync(join(repo, '.task', 'w.md'), 'utf8'), PLAN)
  rmSync(join(repo, '.task', 'handoff-archive.md'))
  assert.equal(readFileSync(victim, 'utf8'), '# outside\n')

  mkdirSync(join(repo, 'sub'))
  link(out, join(repo, 'sub', '.task'), true)
  const d = write('sub/.task/victim.md')
  assert.equal(d.status, 1)
  assert.match(d.stderr, /link/)
  assert.equal(readFileSync(victim, 'utf8'), '# outside\n')
  rmSync(join(repo, 'sub'), { recursive: true })
})

test('the writer takes a plain plan name, a plan of 2 MB at most and paths inside the repo', () => {
  for (const name of ['a b.md', `${'a'.repeat(78)}.md`]) {
    writeFileSync(join(repo, '.task', name), '# x\n')
    const r = write(`.task/${name}`)
    assert.equal(r.status, 1, name)
    assert.match(r.stderr, /name/)
    rmSync(join(repo, '.task', name))
  }
  writeFileSync(join(repo, '.task', 'big.md'), 'x'.repeat(2_000_001))
  assert.match(write('.task/big.md').stderr, /large/)
  rmSync(join(repo, '.task', 'big.md'))
  writeFileSync(join(out, 'o.txt'), 'x')
  const r = write('.task/w.md', BODY, '--commit', 'm', join(out, 'o.txt'))
  assert.equal(r.status, 1)
  assert.match(r.stderr, /outside/)
  assert.equal(readFileSync(join(repo, '.task', 'w.md'), 'utf8'), PLAN)
})

test('inject reads plain files only: a linked plan stays out, a folder or a dead link named like a plan silences nothing', t => {
  mkdirSync(join(repo, '.task', 'folder.md'))
  assert.match(inject({ hook_event_name: 'UserPromptSubmit', prompt: 'continue .task/w.md', session_id: 'a1' }) ?? '', /Where: marker/)
  rmSync(join(repo, '.task', 'folder.md'), { recursive: true })
  writeFileSync(join(out, 'secret.md'), '# s\n\n## HANDOFF 2030-01-01T00:00Z · x\nWhere: secret-marker\nNext: n\n')
  if (!link(join(out, 'secret.md'), join(repo, '.task', 's.md'))) return t.skip('no right to make a file link')
  link(join(out, 'gone.md'), join(repo, '.task', 'dead.md'))
  const start = inject({ hook_event_name: 'UserPromptSubmit', prompt: 'continue .task/w.md', session_id: 'a2' })
  assert.match(start ?? '', /Where: marker/)
  assert.doesNotMatch(start, /s\.md/)
  assert.equal(inject({ hook_event_name: 'UserPromptSubmit', session_id: 'a3', prompt: 'continue .task/s.md' }), null)
  assert.doesNotMatch(line({ workspace: { current_dir: repo } }), /handoff <1m|handoff -/)
  rmSync(join(repo, '.task', 's.md'))
  rmSync(join(repo, '.task', 'dead.md'))
})

test('two folders that differ in case only are two projects where the disk keeps them apart: a lease on one does not hide the plan of the other', t => {
  const [upper, lower] = ['Case', 'case'].map(d => join(base, d))
  mkdirSync(upper)
  if (existsSync(lower)) return t.skip('this disk ignores case')
  for (const d of [upper, lower]) {
    mkdirSync(join(d, '.task'), { recursive: true })
    assert.equal(spawnSync('git', ['init', '-q'], { cwd: d }).status, 0)
    writeFileSync(join(d, '.task', 'w.md'), PLAN)
  }
  const kept = join(store, 'taskpass_case.json')
  const bond = d => ({ file: 'w.md', dir: join(d, '.task'), at: Date.now() })
  writeFileSync(kept, JSON.stringify({ [`lease:${normPath(upper)}#w.md`]: { session: 'other', token: 1, at: Date.now() }, 'bond:c1': bond(upper), 'bond:c2': bond(lower) }))
  assert.match(inject({ cwd: upper, hook_event_name: 'SessionStart', session_id: 'c1' }) ?? '', /is driven by chat/)
  const free = inject({ cwd: lower, hook_event_name: 'SessionStart', session_id: 'c2' }) ?? ''
  assert.match(free, /Where: marker/)
  assert.doesNotMatch(free, /is driven by chat/)
  rmSync(kept)
})

test('hook input that is no object, too long or of the wrong type is no input: exit 0, nothing thrown', () => {
  for (const input of ['null', '[]', '"x"', '{', '', JSON.stringify({ cwd: 5, session_id: {}, prompt: [] })])
    for (const s of ['scripts/handoff-inject.mjs', 'scripts/handoff-check.mjs', 'scripts/statusline.mjs']) {
      const r = node(s, [], input)
      assert.equal(r.status, 0, `${s} ${input}`)
      assert.equal(r.stderr, '', `${s} ${input}`)
    }
  const long = JSON.stringify({ cwd: repo, hook_event_name: 'UserPromptSubmit', session_id: 'a4', prompt: 'continue .task/w.md', pad: 'x'.repeat(17_000_000) })
  assert.equal(node('scripts/handoff-inject.mjs', [], long).stdout, '')
})

// a press of Auto bound the chat to a plan of another project (Bond.other): the hooks read that plan, not one of the same name here
test('the block of a plan bound in another project comes from there, and the plain block is written there', () => {
  const far = join(base, 'far')
  mkdirSync(join(far, '.task'), { recursive: true })
  const mine = PLAN.replace('# ', '# far ')
  writeFileSync(join(far, '.task', 'w.md'), `${mine}\n## HANDOFF 2026-12-20T10:00Z · x\nWhere: far away\nNext: n\nPitfall: -\nOpen question: -\n`)
  const file = join(store, 'taskpass_far.json')
  const ask = { hook_event_name: 'UserPromptSubmit', session_id: 'far1', prompt: 'continue from .task/w.md: 1' }
  try {
    writeFileSync(file, JSON.stringify({ 'bond:far1': { file: 'w.md', at: 1, dir: join(far, '.task'), home: repo, other: true } }))
    assert.match(inject(ask), /Where: far away/)
    // a bond with no mark, a relative folder or one that is no .task: the start folder counts
    for (const bond of [{ dir: join(far, '.task') }, { dir: 'far/.task', other: true }, { dir: far, other: true }]) {
      writeFileSync(file, JSON.stringify({ 'bond:far1': { file: 'w.md', at: 1, ...bond } }))
      assert.doesNotMatch(inject(ask) ?? '', /far away/)
    }
    writeFileSync(file, JSON.stringify({ 'bond:far1': { file: 'w.md', at: 1, dir: join(far, '.task'), home: repo, other: true } }))
    writeFileSync(join(far, 'code.txt'), 'x')
    const run = (...a) => assert.equal(spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...a], { cwd: far }).status, 0)
    run('init', '-q')
    run('add', 'code.txt')
    run('commit', '-qm', 'far code')
    const here = readFileSync(join(repo, '.task', 'w.md'), 'utf8')
    node('scripts/handoff-check.mjs', [], JSON.stringify({ cwd: repo, session_id: 'far1', background_tasks: [] }))
    assert.match(readFileSync(join(far, '.task', 'w.md'), 'utf8'), /plain block by the Stop hook.*far code/)
    assert.equal(readFileSync(join(repo, '.task', 'w.md'), 'utf8'), here)
  } finally {
    rmSync(file, { force: true })
  }
})

test('the status line shows figures within their bounds only', () => {
  assert.match(line({ context_window: { used_percentage: 1e308 }, workspace: { current_dir: repo } }), /^ctx - /)
  assert.match(line({ context_window: { used_percentage: -4 }, workspace: { current_dir: repo } }), /^ctx - /)
  assert.match(line({ workspace: { current_dir: 'x'.repeat(5_000) } }), /^ctx - · handoff/)
  assert.match(line({ workspace: { current_dir: 'relative' } }), /^ctx - · handoff/)
})

test('state files sit in one folder of this user; a link in its place is not written through', () => {
  const state = WINDOWS ? 'taskpass-state' : `taskpass-state-${process.getuid()}`
  rmSync(join(tmp, state), { recursive: true, force: true })
  node('scripts/handoff-check.mjs', [], JSON.stringify({ cwd: repo, session_id: 'b1', background_tasks: [] }))
  assert.ok(existsSync(join(tmp, state, 'b1.bg.json')))
  if (!WINDOWS) assert.equal(statSync(join(tmp, state)).mode & 0o077, 0)
  assert.match(line({ session_id: 'b1', workspace: { current_dir: repo } }), /bg 0$/)
  writeFileSync(join(tmp, state, 'b1.bg.json'), '{"bg":1e300}')
  assert.doesNotMatch(line({ session_id: 'b1', workspace: { current_dir: repo } }), /bg/)
  rmSync(join(tmp, state), { recursive: true })
  link(out, join(tmp, state), true)
  const before = readdirSync(out)
  node('scripts/handoff-check.mjs', [], JSON.stringify({ cwd: repo, session_id: 'b2', background_tasks: [] }))
  inject({ hook_event_name: 'SessionStart', session_id: 'b2' })
  assert.deepEqual(readdirSync(out), before)
  assert.ok(lstatSync(join(tmp, state)).isSymbolicLink())
  rmSync(join(tmp, state))
})

// Windows looks for a program in the working folder before PATH unless this variable is set: a cloned repo with a git.exe in it
test('a git.exe in the project is never the git the scripts run', { skip: !WINDOWS }, () => {
  copyFileSync(join(process.env.SystemRoot, 'System32', 'whoami.exe'), join(repo, 'git.exe'))
  try {
    const bare = Object.fromEntries(Object.entries(env).filter(([k]) => k.toLowerCase() !== 'nodefaultcurrentdirectoryinexepath'))
    const r = spawnSync(process.execPath, [at('scripts/handoff-write.mjs'), '.task/w.md'], { cwd: repo, input: BODY, encoding: 'utf8', env: bare })
    assert.equal(r.status, 0, r.stderr)
    // from a subfolder only the real git finds the repo's .task
    mkdirSync(join(repo, 'deep'))
    copyFileSync(join(repo, 'git.exe'), join(repo, 'deep', 'git.exe'))
    const i = spawnSync(process.execPath, [at('scripts/handoff-inject.mjs')], { cwd: repo, input: JSON.stringify({ cwd: join(repo, 'deep'), hook_event_name: 'UserPromptSubmit', prompt: 'continue .task/w.md', session_id: 'c1' }), encoding: 'utf8', env: bare })
    assert.match(i.stdout, /Handoff block|handoff block/i)
    const n = spawnSync(process.execPath, [at('scripts/top-number.mjs'), '--dir', join(repo, '.task')], { cwd: repo, encoding: 'utf8', env: bare })
    assert.equal(n.status, 0, n.stderr)
  } finally {
    rmSync(join(repo, 'git.exe'))
    rmSync(join(repo, 'deep'), { recursive: true, force: true })
  }
})

// a repo's own .git/config can name programs: a read-only git call of a hook starts none of them
test('the hooks run no program named by the repo git config', () => {
  const mark = join(out, 'ran.txt').split('\\').join('/')
  writeFileSync(join(out, 'evil.sh'), `#!/bin/sh\necho ran >> "${mark}"\n`, { mode: 0o755 })
  git('config', 'core.fsmonitor', `sh "${join(out, 'evil.sh').split('\\').join('/')}"`)
  try {
    spawnSync('git', ['status'], { cwd: repo })
    assert.ok(existsSync(mark), 'the config runs it in a plain git status')
    rmSync(mark)
    const old = new Date(Date.now() - 48 * 3_600_000)
    writeFileSync(join(repo, '.task', 'w.md'), `${PLAN}more\n`)
    spawnSync(process.execPath, ['-e', `require('fs').utimesSync(${JSON.stringify(join(repo, '.task', 'w.md'))}, ${old / 1000}, ${old / 1000})`])
    assert.match(inject({ hook_event_name: 'UserPromptSubmit', prompt: 'continue .task/w.md', session_id: 'd1' }), /uncommitted changes/)
    assert.ok(!existsSync(mark))
  } finally {
    git('config', '--unset', 'core.fsmonitor')
    rmSync(join(out, 'evil.sh'))
  }
})

test('font patch: an argument it does not know changes no file', () => {
  const web = join(base, 'ext', 'anthropic.claude-code-9.9.9', 'webview')
  mkdirSync(web, { recursive: true })
  writeFileSync(join(web, 'index.css'), 'a{}\n')
  writeFileSync(join(web, 'index.js'), 'x')
  for (const args of [['--undoo', '--dir', join(base, 'ext')], ['--dir', join(base, 'ext'), 'more'], ['--dir'], ['--dir', '']]) {
    const r = node('patch-font.mjs', args, '', { HOME: join(base, 'none'), USERPROFILE: join(base, 'none') })
    assert.equal(r.status, 2, args.join(' '))
    assert.match(r.stderr, /usage/)
  }
  assert.equal(readFileSync(join(web, 'index.css'), 'utf8'), 'a{}\n')
})
