// Runs the plugin tests side by side: `claude plugin test` takes a folder and runs its files one after another. Each test file,
// or each share of a large one, gets its own copy of the plugin under a .claude folder, as an installed plugin has.
// Usage: node tools/test-parallel.mjs [name part ...]
import { spawn } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { availableParallelism, tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const parts = process.argv.slice(2)
const files = readdirSync(path.join(root, 'tests')).filter(f => /\.test\.tsx?$/.test(f) && (parts.length === 0 || parts.some(p => f.includes(p))))
if (files.length === 0) {
  console.error('no test file matches')
  process.exit(1)
}
// the long form: a short Windows name (RUNNER~1) has a ~, which the tests take for an unexpanded home folder
const work = mkdtempSync(path.join(realpathSync.native(tmpdir()), 'plugin-test-'))
// a third of the cores, {1..4}: more of them side by side stall each other
const lanes = Math.min(4, Math.max(1, Math.floor(availableParallelism() / 3)))
// a file is cut into shares of about this many tests; every test lands in exactly one share, by its registration order
const SHARE = 35
// ms a test may take, unless it names its own `timeoutMs`. The kit gives 5000, and a stall of a loaded machine ate that whole in tests
// that take 0.4 s; one that hangs still fails
const LIMIT = 15_000
const KIT = /^import \{ expect, test \} from 'claude-code\/testing'$/m
const jobs = files.flatMap(file => {
  const text = readFileSync(path.join(root, 'tests', file), 'utf8')
  const tests = (text.match(/\btest\(/g) ?? []).length
  const of = KIT.test(text) ? Math.max(1, Math.round(tests / SHARE)) : 1
  return Array.from({ length: of }, (_, k) => ({ file, k, of, n: tests / of, name: of > 1 ? `${file} ${k + 1}/${of}` : file }))
})

function run({ file, k, of, name }) {
  const dir = path.join(work, `${file.replace(/\W+/g, '-')}-${k}`, '.claude', 'plugins', 'plugin')
  for (const d of ['.claude-plugin', 'hooks', 'src', 'scripts', 'types', 'sounds'])
    if (existsSync(path.join(root, d))) cpSync(path.join(root, d), path.join(dir, d), { recursive: true, filter: s => !/\.test\.\w+$/.test(s) })
  cpSync(path.join(root, 'tests'), path.join(dir, 'tests'), { recursive: true, filter: s => !/\.test\.tsx?$/.test(s) || path.basename(s) === file })
  // on one line, so the line numbers of a failure stay those of the file
  const p = path.join(dir, 'tests', file)
  const wrap = `import { expect, test as kitTest } from 'claude-code/testing'; let kitN = 0; const test: any = (name: string, ...a: any[]) => { if (kitN++ % ${of} === ${k}) (kitTest as any)(name, { timeoutMs: ${LIMIT}, ...(a.length > 1 ? a[0] : {}) }, a.at(-1)) }`
  writeFileSync(p, readFileSync(p, 'utf8').replace(KIT, () => wrap))
  return new Promise(done => {
    const t0 = Date.now()
    const child = process.platform === 'win32' ? spawn('claude plugin test .', { cwd: dir, shell: true }) : spawn('claude', ['plugin', 'test', '.'], { cwd: dir })
    let out = ''
    child.stdout.on('data', d => (out += d))
    child.stderr.on('data', d => (out += d))
    child.on('error', e => done({ name, code: 1, pass: 0, fail: 0, out: String(e), s: 0 }))
    child.on('close', code => {
      const n = re => Number(re.exec(out)?.[1] ?? 0)
      done({ name, code, pass: n(/^\s*(\d+) pass$/m), fail: n(/^\s*(\d+) fail$/m), out, s: (Date.now() - t0) / 1000 })
    })
  })
}

// the longest first, or a long share starts last and runs alone at the end
const queue = [...jobs].sort((a, b) => b.n - a.n)
const results = []
await Promise.all(
  Array.from({ length: Math.min(lanes, jobs.length) }, async () => {
    for (let f = queue.shift(); f !== undefined; f = queue.shift()) results.push(await run(f))
  }),
)
// a loaded machine times tests out: a share whose every failure is a timeout runs once more, alone, and the line says so
const TIMEOUT = /^\s*Error: timed out after \d+ ms$/gm
for (const [i, r] of results.entries()) {
  if (r.fail === 0 || (r.out.match(TIMEOUT) ?? []).length !== r.fail) continue
  const again = await run(jobs.find(j => j.name === r.name))
  results[i] = { ...again, name: `${r.name} (rerun alone, ${r.fail} timed out before)` }
}
for (const r of results) {
  console.log(`${r.name}: ${r.pass} pass, ${r.fail} fail, exit ${r.code}, ${r.s.toFixed(1)} s`)
  if (r.code !== 0) console.log(r.out.split('\n').filter(l => !l.startsWith('(pass)')).join('\n').slice(-6000))
}
const sum = k => results.reduce((a, r) => a + r[k], 0)
console.log(`total: ${sum('pass')} pass, ${sum('fail')} fail`)
rmSync(work, { recursive: true, force: true })
process.exit(results.every(r => r.code === 0 && r.pass > 0) ? 0 : 1)
