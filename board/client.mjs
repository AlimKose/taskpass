// The launcher's side of the talk with the helper. It goes to 127.0.0.1 by number, since the name localhost may lead to ::1, and the
// key is sent only after the listener proved that it has it: while no helper runs, any program can take the port
import { randomBytes } from 'node:crypto'
import { request } from 'node:http'
import { originAt, PORT, proofOf, same } from './local.mjs'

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
