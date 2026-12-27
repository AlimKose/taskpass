// The launcher's side of the talk with the helper
import { originAt, PORT } from './local.mjs'

// null = nothing answers there
export async function ask(action,key,port = PORT) {
  const origin = originAt(port)
  let res
  try {
    res = await fetch(origin+'/board',{method:'POST',headers:{'Content-Type':'application/json','X-Board':key,Origin:origin},body:JSON.stringify({action}),redirect:'error',signal:AbortSignal.timeout(4000)})
  } catch (e) {
    if (e.cause?.code === 'ECONNREFUSED') return null
    throw Error('Port '+port+' is taken by a program that does not answer as the board does.',{cause:e})
  }
  if (!res.ok) throw Error('Port '+port+' is taken by another program, or by a board with another key.')
  return res.json()
}
