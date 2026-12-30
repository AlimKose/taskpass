// The board's helper on this machine alone: it serves the page at one fixed address, keeps the personal state and opens what a
// button names. The directories come from the scan, never from a web request.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createServer } from 'node:http'
import { createServer as createTcp } from 'node:net'
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { spawn, execFile, fork } from 'node:child_process'
import { promisify } from 'node:util'
import { MAX_PLAN_BYTES, planStat, taskDir } from '../scripts/guard.mjs'
import { openLines } from '../src/plan.ts'
import { askAt, nextAt } from '../src/block.ts'
import { isPlanFile } from '../src/plans.ts'
import { wordsOf } from './steps.mjs'
import { validateBackup } from './state.mjs'
import { door } from './door.mjs'

// Fixed, so a bookmark works and the browser finds its own copy of the edits again. Under the ports Windows hands out by itself
export const PORT = 4747
export const originAt = port => 'http://localhost:'+port
const MAX = 16 * 1024 * 1024
const BUILD_MS = 60_000
const MODE_MS = 9000
const MODES = ['do','tell','ask']
// from the launcher to the browser it opens, which may have to start first
const TICKET_MS = 120_000
// what this process runs. The launcher replaces a helper that runs an older text of it
export function helperCode() {
  const files = new Set([import.meta.url]), hash = createHash('sha256')
  // a Set gives what is added while it is walked too: each file, then those it imports
  for (const file of files) {
    const text = fs.readFileSync(new URL(file),'utf8')
    hash.update(text)
    for (const m of text.matchAll(/^(?:import|export)\b[^'\n]*'(\.[^'\n]+\.(?:mjs|ts))'/gm)) files.add(new URL(m[1],file).href)
  }
  return hash.digest('hex')
}
export const ownVersion = () => JSON.parse(fs.readFileSync(new URL('../.claude-plugin/plugin.json',import.meta.url),'utf8')).version
const exec = promisify(execFile)
const fresh = () => randomBytes(24).toString('hex')
const exact = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).sort().join(',') === keys
const safe = file => {
  const stat = fs.lstatSync(file, { throwIfNoEntry:false })
  if (stat && (!stat.isFile() || stat.size > MAX + 2048)) throw Error('Unsafe file')
  return !!stat
}
function atomic(file, bytes) {
  safe(file)
  const tmp = file + '.' + fresh() + '.tmp'
  fs.writeFileSync(tmp, bytes, {flag:'wx', mode:0o600, flush:true})
  fs.renameSync(tmp,file)
}

const KEY = /^[0-9a-f]{48}$/
// how the helper shows the launcher that it has the key, without sending it
export const proofOf = (key,nonce) => createHmac('sha256',key).update('taskpass board '+nonce).digest('hex')
export const same = (a,b) => { const [x,y] = [typeof a === 'string' ? a : '',b].map(v => Buffer.from(v)); return x.length === y.length && timingSafeEqual(x,y) }
// What the page shows to be allowed to change something, kept so that an open page lives through a restart of the helper
export function boardKey(dir) {
  const file = path.join(dir,'key')
  if (safe(file)) { const key = fs.readFileSync(file,'utf8'); if (KEY.test(key)) return key }
  const key = fresh()
  atomic(file,key)
  return key
}

export function storage(dir) {
  const main = path.join(dir,'personal.json')
  const backup = path.join(dir,'personal.backup.json')
  const previous = path.join(dir,'personal.previous.json')
  function read() {
    let damaged = false
    for (const f of [main,backup,previous]) {
      try {
        if (!safe(f)) continue
        const doc = JSON.parse(fs.readFileSync(f,'utf8'))
        if (!exact(doc,'data,revision') || !/^[0-9a-f]{48}$/.test(doc.revision)) throw Error()
        validateBackup(doc.data)
        return { ...doc, recovered: f !== main }
      } catch { damaged = true }
    }
    if (damaged) throw Error('Damaged state')
    return {revision:'',data:{version:1,items:[]},recovered:false}
  }
  function write(revision, data) {
    validateBackup(data)
    const lock = main + '.lock'
    const fd = fs.openSync(lock,'wx',0o600)
    try {
      const current = read()
      if (revision !== current.revision) return { conflict:true }
      if (revision) atomic(previous, JSON.stringify({revision,data:current.data}))
      const doc = { revision:fresh(), data }
      const bytes = JSON.stringify(doc)
      atomic(main, bytes)
      atomic(backup, bytes)
      return {revision:doc.revision}
    } finally { fs.closeSync(fd); fs.unlinkSync(lock) }
  }
  return {read,write}
}

const system = path.join(process.env.SystemRoot || 'C:\\Windows','System32')
const powershell = path.join(system,'WindowsPowerShell','v1.0','powershell.exe')
const commands = new Map([
  ['location','(Get-Location).Path'],
  ['plans',"Get-ChildItem -LiteralPath .task -Filter *.md -File | Sort-Object LastWriteTime -Descending | Select-Object -First 15 LastWriteTime,Name | Format-Table -AutoSize | Out-String -Width 160"],
  ['time','Get-Date -Format "yyyy-MM-dd HH:mm:ss K"']
])
// A plan the project really has: a plain file in its own .task, by a name that needs no quoting
export function planFile(dir,file) {
  if (!isPlanFile(file) || !planStat(path.join(dir,'.task',file))) throw Error('Bad plan')
  return file
}
// The text of a plan for the page, and where its open steps stand in that very text. A step whose key the page does not find here
// changed since the page was made. The same for the lines of the last handoff that name its open
// question and its next step, which have no key: the title tells each from a newer one
export function planText(dir,file) {
  const task = taskDir(dir)
  if (!task) throw Error('Bad plan')
  const bytes = fs.readFileSync(path.join(task,planFile(dir,file)))
  if (bytes.length > MAX_PLAN_BYTES) throw Error('Bad plan') // it grew since the look at its size
  const text = bytes.toString('utf8')
  const named = (as,at) => at ? {[as]:{line:at.line,title:wordsOf(at.said).title}} : {}
  return {text,open:openLines(text),...named('ask',askAt(text)),...named('next',nextAt(text))}
}
const find = list => list.find(p => p && fs.lstatSync(p,{throwIfNoEntry:false}))
const claudeExe = () => find([path.join(os.homedir(),'.local','bin','claude.exe'),...(process.env.PATH ?? '').split(';').filter(p => path.isAbsolute(p)).map(p => path.join(p,'claude.exe'))])
const codeExe = () => find([process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA,'Programs','Microsoft VS Code','Code.exe'),process.env.ProgramFiles && path.join(process.env.ProgramFiles,'Microsoft VS Code','Code.exe')])
// A console program started straight from this helper gets its empty input, reads the end of it and closes at once. Start-Process
// gives it a console of its own. The host is the classic one: every Windows Terminal window is one process, so a crash there
// would close the chats already open in it. The script never changes, what differs travels in the environment.
const START = "$ErrorActionPreference = 'Stop'; Start-Process -FilePath $env:BOARD_HOST -ArgumentList $env:BOARD_ARGS -WorkingDirectory $env:BOARD_DIR"
// what the chat or editor that ran the launcher left behind would make the new one think it is part of it
const INHERITED = /^(?:CLAUDECODE$|CLAUDE_CODE_|CLAUDE_PID$|CLAUDE_EFFORT$|ELECTRON_RUN_AS_NODE$|VSCODE_)/i
export function launch(action,dir,file,{claude,code,env = process.env} = {}) {
  const clean = Object.fromEntries(Object.entries(env).filter(([k]) => !INHERITED.test(k)))
  if (action === 'plan') return {exe:code,args:[dir,path.join(dir,'.task',file)],env:clean}
  const inside = action === 'continue' ? `"${claude}" "continue from .task/${file}"` : `"${powershell}" -NoLogo -NoProfile -NoExit`
  return {exe:powershell,args:['-NoLogo','-NoProfile','-NonInteractive','-Command',START],
    env:{...clean,BOARD_HOST:path.join(system,'conhost.exe'),BOARD_ARGS:inside,BOARD_DIR:dir}}
}
const opened = {terminal:'PowerShell opened',continue:'Claude opened on the plan',plan:'Opened in VS Code'}
export async function runTool(action,dir,file) {
  if (!path.isAbsolute(dir) || !fs.lstatSync(dir).isDirectory() || !fs.lstatSync(path.join(dir,'.task')).isDirectory()) throw Error('Bad directory')
  if (Object.hasOwn(opened,action)) {
    const tools = {claude:claudeExe(),code:codeExe()}
    if ((action === 'continue' && !tools.claude) || (action === 'plan' && !tools.code)) throw Error('Not installed')
    const {exe,args,env} = launch(action,dir,action === 'terminal' ? undefined : planFile(dir,file),tools)
    if (action === 'plan') {
      const child = spawn(exe,args,{cwd:dir,env,detached:true,stdio:'ignore',shell:false})
      await new Promise((ok,fail) => {child.once('spawn',ok); child.once('error',fail)})
      child.unref()
    } else await exec(exe,args,{cwd:dir,env,windowsHide:true,timeout:9000,maxBuffer:32768,shell:false})
    return opened[action]
  }
  if (!commands.has(action)) throw Error('Unknown command')
  const script = "[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false); $ErrorActionPreference = 'Stop'; " + commands.get(action)
  const {stdout} = await exec(powershell,['-NoLogo','-NoProfile','-NonInteractive','-Command',script],{cwd:dir,windowsHide:true,timeout:6000,maxBuffer:32768,shell:false})
  return stdout.trim()
}

// A piece of work in a process of its own: one message to it, one back. The helper stays small and answers meanwhile
export function inChild(file,msg,limit,what) {
  return new Promise((ok,fail) => {
    const child = fork(file,[],{windowsHide:true,stdio:['ignore','ignore','pipe','ipc']})
    let said = ''
    const timer = setTimeout(() => { fail(Error(what+' took longer than '+limit/1000+' seconds.')); child.kill() },limit)
    child.stderr.on('data',d => { said = (said+d).slice(-4000) })
    child.once('error',e => { clearTimeout(timer); fail(e) })
    child.once('close',code => { clearTimeout(timer); fail(Error(said.trim() || what+' stopped with code '+code+'.')) })
    child.once('message',answer => { clearTimeout(timer); ok(answer) })
    child.send(msg,() => {}) // a child that is gone already is told by close
  })
}
export const buildPage = (out,access,{file = new URL('./page.mjs',import.meta.url),limit = BUILD_MS} = {}) => inChild(file,{out,access},limit,'The scan')
const markStep = async (dir,file,step,mode) => (await inChild(new URL('./mode.mjs',import.meta.url),{dir,file,step,mode},MODE_MS,'The write')).done

export async function companion(out,{key,port = PORT,invoke = runTool,mark = markStep,build = access => buildPage(out,access)}) {
  const db = storage(out)
  const code = helperCode(), version = ownVersion()
  let access, dirs, building, ticket
  let lastTool = 0, running = false
  const stop = () => { server.close(); twin.close(); server.closeIdleConnections() }
  // loads at the same time wait for one build
  const load = () => building ??= build(access).then(page => {
    if (typeof page?.html !== 'string' || !Array.isArray(page.projects)) throw Error('The scan gave no page.')
    dirs = new Map(page.projects.map(p => [p.name,p.dir]))
    return page.html
  }).finally(() => { building = undefined })
  const server = createServer({requestTimeout:10000,headersTimeout:5000,maxHeaderSize:16384}, async (req,res) => {
    const send = (status,type,body) => {
      res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cross-Origin-Resource-Policy':'same-origin','Cross-Origin-Opener-Policy':'same-origin','Content-Security-Policy':"frame-ancestors 'none'"})
      res.end(body)
    }
    const reply = (status,data = {}) => send(status,'application/json',JSON.stringify(data))
    // The door is for a tab of its own: not for a site that embeds or reads it (https://www.w3.org/TR/fetch-metadata/), and not
    // under a foreign name that was made to point here. Any program can send these headers, so the door has no secret in it
    const {host,port:at} = new URL(access.origin)
    const page = req.method === 'GET' && req.url === '/' && req.headers['sec-fetch-dest'] === 'document'
    if (page && req.headers.host === '127.0.0.1:'+at) { res.setHeader('Location',access.origin+'/'); return send(302,'text/plain','') }
    if (req.headers.host !== host) return reply(403)
    if (page) return send(200,'text/html; charset=utf-8',door)
    // No cookie and no CORS header: only who shows the key may read or act. A ticket buys the key, once.
    if (req.url !== '/board' || req.headers.origin !== access.origin) return reply(403)
    const nonce = req.headers['x-prove']
    if (req.method === 'POST' && KEY.test(nonce)) return reply(200,{proof:proofOf(key,nonce)})
    const opens = !!ticket && Date.now() < ticket.until && same(req.headers['x-board'],ticket.word)
    if (opens) ticket = undefined
    if (req.method !== 'POST' || !(opens || same(req.headers['x-board'],key)) || req.headers['content-type'] !== 'application/json') return reply(403)
    if (!(Number(req.headers['content-length']) > 0 && Number(req.headers['content-length']) <= MAX)) return reply(413)
    let msg
    try {
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      msg = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    } catch { return reply(400) }
    if (opens) return exact(msg,'action') && msg.action === 'open' ? reply(200,{key}) : reply(400)
    if (exact(msg,'action') && msg.action === 'ping') return reply(200,{ok:true,code,version})
    if (exact(msg,'action') && msg.action === 'stop') { res.setHeader('Connection','close'); reply(200,{ok:true}); return stop() }
    if (exact(msg,'action') && msg.action === 'ticket') {
      ticket = {word:fresh(),until:Date.now()+TICKET_MS}
      return reply(200,{ticket:ticket.word})
    }
    if (exact(msg,'action') && msg.action === 'page') {
      req.socket.setTimeout(BUILD_MS+5000)
      try { return send(200,'text/html; charset=utf-8',await load()) }
      catch (e) { return send(503,'text/plain; charset=utf-8','The board could not be made. Reload to try again.\n\n'+e.message) }
    }
    try {
      if (exact(msg,'action') && msg.action === 'read') return reply(200,db.read())
      if (exact(msg,'action,data,revision') && msg.action === 'save' && typeof msg.revision === 'string' && /^(?:[a-f0-9]{48})?$/.test(msg.revision)) {
        try { validateBackup(msg.data) } catch { return reply(400) }
        const result = db.write(msg.revision,msg.data)
        return reply(result.conflict ? 409 : 200,result)
      }
      const marks = msg?.action === 'mode'
      const onPlan = marks || msg?.action === 'text' || msg?.action === 'plan' || msg?.action === 'continue'
      if (marks && !(MODES.includes(msg.mode) && Number.isInteger(msg.step) && msg.step >= 0 && msg.step < 2**32)) return reply(400)
      if (!exact(msg,marks ? 'action,file,mode,project,step' : onPlan ? 'action,file,project' : 'action,project') || !(onPlan || commands.has(msg.action) || msg.action === 'terminal')) return reply(400)
      // a page that was open before this helper started
      if (!dirs) { req.socket.setTimeout(BUILD_MS+5000); await load() }
      if (!dirs.has(msg.project)) return reply(400)
      const dir = dirs.get(msg.project)
      if (onPlan) try { planFile(dir,msg.file) } catch { return reply(400) }
      if (msg.action === 'text') return reply(200,planText(dir,msg.file))
      if (running || (!marks && Date.now()-lastTool < 1000)) return reply(429)
      running = true
      if (marks) {
        try { const done = await mark(dir,msg.file,msg.step,msg.mode); return reply(done ? 200 : 409,done ?? {}) }
        finally { running = false }
      }
      lastTool = Date.now()
      try { return reply(200,{output:await invoke(msg.action,dir,...(onPlan ? [msg.file] : []))}) }
      finally { running = false }
    } catch { return reply(503) }
  })
  // A browser may take ::1 for localhost, so the port is held there too: another program could answer in place of the board
  const twin = createTcp(socket => server.emit('connection',socket))
  server.once('close',() => twin.close())
  server.maxConnections = twin.maxConnections = 8
  server.setTimeout(12000, socket => socket.destroy())
  await new Promise((ok,fail) => {server.once('error',fail);server.listen(port,'127.0.0.1',ok)})
  access = {origin:originAt(server.address().port),token:key}
  try { await new Promise((ok,fail) => {twin.once('error',fail);twin.listen(server.address().port,'::1',ok)}) }
  catch (e) {
    // a machine without IPv6 has no ::1 for anybody
    if (e.code !== 'EADDRNOTAVAIL' && e.code !== 'EAFNOSUPPORT') { stop(); throw e }
  }
  return {server,access}
}

if (process.send && process.argv[2] === 'serve') process.once('message',async ({out,port}) => {
  let said
  try { await companion(out,{key:boardKey(out),port}); said = {ok:true} } catch (e) { said = {error:e.code ?? e.message} }
  process.send(said,() => process.disconnect())
})
