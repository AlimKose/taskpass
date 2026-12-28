#!/usr/bin/env node
// Starts the board's helper, or finds the one that runs, and opens its address. With --again, which a session of Claude Code sends, it
// only sees to the helper, and only for someone who has opened the board before.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { boardKey, originAt, PORT } from './local.mjs'
import { ask, ensure } from './client.mjs'

const out = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(),'.claude'),'board')
const again = process.argv.includes('--again')
if (again && !fs.existsSync(path.join(out,'key'))) process.exit()
fs.mkdirSync(out,{recursive:true,mode:0o700})
if (!fs.lstatSync(out).isDirectory()) throw Error('Invalid board folder')
const key = boardKey(out)
const origin = originAt(PORT)
await ensure(out,key,{again})
if (again) process.exit()
// The browser gets a ticket and not the key: an address stays in its history. It lies behind the #, which is sent to no server
const {ticket} = await ask('ticket',key) ?? {}
if (!/^[0-9a-f]{48}$/.test(ticket)) throw Error('The helper gave no ticket.')
const url = origin+'/#open-'+ticket
const open = process.argv.includes('--open')
console.log(open ? origin+'/' : url)
if (open) spawn(path.join(process.env.SystemRoot,'explorer.exe'),[url],{detached:true,stdio:'ignore'}).unref()
