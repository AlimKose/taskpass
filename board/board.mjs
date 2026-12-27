#!/usr/bin/env node
// Starts the board's helper, or finds the one that runs, and opens its address.
import { fork, spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { boardKey, helperCode, originAt, PORT } from './local.mjs'

const out = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(),'.claude'),'board')
fs.mkdirSync(out,{recursive:true,mode:0o700})
if (!fs.lstatSync(out).isDirectory()) throw Error('Invalid board folder')
const key = boardKey(out)
const origin = originAt(PORT)

// null = nothing answers there
async function ask(action) {
  let res
  try {
    res = await fetch(origin+'/board',{method:'POST',headers:{'Content-Type':'application/json','X-Board':key,Origin:origin},body:JSON.stringify({action}),redirect:'error',signal:AbortSignal.timeout(4000)})
  } catch (e) {
    if (e.cause?.code === 'ECONNREFUSED') return null
    throw Error('Port '+PORT+' is taken by a program that does not answer as the board does.',{cause:e})
  }
  if (!res.ok) throw Error('Port '+PORT+' is taken by another program, or by a board with another key.')
  return res.json()
}
const start = () => new Promise((ok,fail) => {
  const child = fork(new URL('./local.mjs',import.meta.url),['serve'],{detached:true,windowsHide:true,stdio:['ignore','ignore','ignore','ipc']})
  const limit = setTimeout(() => fail(Error('The helper did not start in time.')),10000)
  child.once('error',fail)
  child.once('exit',() => fail(Error('The helper stopped at once.')))
  child.once('message',msg => { clearTimeout(limit); child.unref(); ok(msg) })
  child.send({out})
})

let live = await ask('ping')
if (live && live.code !== helperCode()) {
  await ask('stop')
  for (let i = 0; i < 30 && (live = await ask('ping').catch(() => true)); i++) await new Promise(r => setTimeout(r,100))
  if (live) throw Error('The older helper did not stop.')
}
if (!live) {
  const {error} = await start()
  // two starts at once: the other one's helper is as good
  if (error && !(error === 'EADDRINUSE' && await ask('ping'))) throw Error('The helper could not start: '+error)
}
// The browser gets a ticket and not the key: an address stays in its history. It lies behind the #, which is sent to no server
const {ticket} = await ask('ticket') ?? {}
if (!/^[0-9a-f]{48}$/.test(ticket)) throw Error('The helper gave no ticket.')
const url = origin+'/#open-'+ticket
const open = process.argv.includes('--open')
console.log(open ? origin+'/' : url)
if (open) spawn(path.join(process.env.SystemRoot,'explorer.exe'),[url],{detached:true,stdio:'ignore'}).unref()
