#!/usr/bin/env node
// The plan codes one .task folder holds, for the next free one: a JSON list of the distinct values of its Code: lines. It runs when
// the store holds no counter for the folder: the first plan of a project, or a store that was lost. Reads only, follows no link.
//   node scripts/top-code.mjs --dir <project>/.task
// Why a program and not $.fs: scripts/open-plans.mjs says it. Of each file only the head is read, where taskpass writes the line.
// It loads no TypeScript, so any Node.js the other scripts run on will do.
// Exit 0 with the line, 1 when the folder is none or was not read to its end (a code missed is a code given twice), 2 on a bad argument.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { SAFE_FILE, saidCode, SANE_CODE } from '../src/names.mjs'
import { planStat } from './guard.mjs'

// names {0..10,000}, bytes of one head {1..8,192}, wall time 10 s, under the 15 s the plugin gives the process
const MAX_NAMES = 10_000
const HEAD_BYTES = 8_192
const MAX_MS = 10_000
const MAX_PATH_CHARS = 1_024

function readHead(file, buf) {
  const fd = fs.openSync(file, 'r')
  try {
    return buf.toString('utf8', 0, fs.readSync(fd, buf, 0, buf.length, 0))
  } finally {
    fs.closeSync(fd)
  }
}

// a file that is gone, a link, too big or unreadable holds no code taskpass gave; a folder past a cap throws
export function readCodes({ dir, maxNames = MAX_NAMES, maxMs = MAX_MS }) {
  const at = Date.now()
  if (path.basename(dir) !== '.task' || !fs.lstatSync(dir).isDirectory()) throw new Error('not a .task folder')
  const names = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile() && SAFE_FILE.test(e.name)).map((e) => e.name)
  if (names.length > maxNames) throw new Error('too many files')
  const buf = Buffer.alloc(HEAD_BYTES)
  const codes = new Set()
  for (const name of names) {
    if (Date.now() - at > maxMs) throw new Error('out of time')
    const file = path.join(dir, name)
    if (planStat(file) === null) continue
    let said
    try {
      said = saidCode(readHead(file, buf))
    } catch {
      continue
    }
    if (said !== undefined && SANE_CODE.test(said)) codes.add(said)
  }
  return [...codes].sort()
}

// run as a program only: the tests import readCodes()
if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [flag, dir, ...rest] = process.argv.slice(2)
  if (flag !== '--dir' || typeof dir !== 'string' || dir === '' || dir.length > MAX_PATH_CHARS || rest.length > 0) {
    console.error('top-code: --dir <folder> is required, and nothing else')
    process.exit(2)
  }
  try {
    console.log(JSON.stringify(readCodes({ dir })))
  } catch (e) {
    console.error(`top-code: ${e instanceof Error ? e.message : 'failed'}`)
    process.exit(1)
  }
}
