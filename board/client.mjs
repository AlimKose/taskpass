// The launcher's side of the talk with the helper. It goes to 127.0.0.1 by number, since the name localhost may lead to ::1, and the
// key is sent only after the listener proved that it has it: while no helper runs, any program can take the port
import { fork } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { request } from 'node:http'
import { helperCode, originAt, ownVersion, PORT, proofOf, same } from './local.mjs'

const MAX = 32 * 1024 * 1024
function call(port,{method = 'POST',path = '/board',headers,body,limit = 4000}) {
  return new Promise((ok,fail) => {
    const {origin,host} = new URL(originAt(port))
    const req = request({host:'127.0.0.1',port,method,path,agent:false,signal:AbortSignal.timeout(limit),
      headers:{Host:host,Origin:origin,...(body && {'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)}),...headers}},async res => {
      try {
        let text = ''
        for await (const part of res.setEncoding('utf8')) if ((text += part).length > MAX) throw Error('The answer is too long.')
        ok({status:res.statusCode,text})
      } catch (e) { fail(e) }
    })
    req.on('error',fail)
    req.end(body)
  })
}
async function proven(key,port) {
  const nonce = randomBytes(24).toString('hex')
  const res = await call(port,{headers:{'X-Prove':nonce}})
  if (res.status === 200) return same(JSON.parse(res.text)?.proof,proofOf(key,nonce))
  // A helper of 0.4.0 or older has no proof to give, but its page has the key in it. It takes a scan. To be removed once nobody
  // updates from those
  return res.status === 403 && (await call(port,{method:'GET',path:'/',headers:{'Sec-Fetch-Dest':'document'},limit:65_000})).text.includes(key)
}

// null = nothing answers there
export async function ask(action,key,port = PORT) {
  const taken = 'Port '+port+' is taken by another program, or by a board with another key.'
  try {
    if (!await proven(key,port)) throw Error('The listener has no proof.')
  } catch (e) {
    if (e.code === 'ECONNREFUSED') return null
    throw Error(taken,{cause:e})
  }
  const res = await call(port,{headers:{'X-Board':key},body:JSON.stringify({action})})
  if (res.status !== 200) throw Error(taken)
  return JSON.parse(res.text)
}

// Its folder is the board's own: Windows holds the folder a process runs in, and that would be the project of the session
export const start = (out,port,run = fork) => new Promise((ok,fail) => {
  const child = run(new URL('./local.mjs',import.meta.url),['serve'],{cwd:out,detached:true,windowsHide:true,stdio:['ignore','ignore','ignore','ipc']})
  const limit = setTimeout(() => fail(Error('The helper did not start in time.')),10000)
  child.once('error',fail)
  child.once('exit',() => fail(Error('The helper stopped at once.')))
  child.once('message',msg => { clearTimeout(limit); child.unref(); ok(msg) })
  child.send({out,port})
})
// {major.minor.patch}, numbers alone. What names no version is not called lower: 0.4.1 and older end by themselves
function lower(version) {
  const [a,b] = [version,ownVersion()].map(v => /^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(v) ? v.split('.').map(Number) : null)
  const i = a && b ? a.findIndex((n,k) => n !== b[k]) : -1
  return i !== -1 && a[i] < b[i]
}
// One helper answers when this is done. The launcher replaces one that runs another code. A session, which nobody asked for a board,
// replaces only one of a lower version: two copies of the plugin would else end each other's helper
export async function ensure(out,key,{again = false,port = PORT,begin = start} = {}) {
  let live = await ask('ping',key,port)
  if (live && (again ? lower(live.version) : live.code !== helperCode())) {
    await ask('stop',key,port)
    for (let i = 0; i < 30 && (live = await ask('ping',key,port).catch(() => true)); i++) await new Promise(r => setTimeout(r,100))
    if (live) throw Error('The older helper did not stop.')
  }
  if (live) return
  const {error} = await begin(out,port)
  // two starts at once: the other one's helper is as good
  if (error && !(error === 'EADDRINUSE' && await ask('ping',key,port))) throw Error('The helper could not start: '+error)
}
