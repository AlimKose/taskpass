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

// Opening the files is nearly all of the time, so 8 are open at once: 1,900 files in 0.8 s, one by one
// 3.9 s (medians of 10 runs in turn on a loaded machine).
// names {0..10,000}, bytes of one head {1..8,192}, files open at once {1..8}, wall time 8 s, under the 10 s the plugin gives the process
const MAX_NAMES = 10_000
const HEAD_BYTES = 8_192
const LANES = 8
const MAX_MS = 8_000
const MAX_PATH_CHARS = 1_024

async function readHead(file, buf) {
  const h = await fs.promises.open(file, 'r')
  try {
    return buf.toString('utf8', 0, (await h.read(buf, 0, buf.length, 0)).bytesRead)
  } finally {
    await h.close()
  }
}

// a link is no plain file in the listing, so it is never opened. A file that is gone or unreadable holds no code taskpass gave; a
// folder past a cap throws
export async function readCodes({ dir, maxNames = MAX_NAMES, maxMs = MAX_MS }) {
  const at = Date.now()
  if (path.basename(dir) !== '.task' || !fs.lstatSync(dir).isDirectory()) throw new Error('not a .task folder')
  const names = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile() && SAFE_FILE.test(e.name)).map((e) => e.name)
  if (names.length > maxNames) throw new Error('too many files')
  const codes = new Set()
  let next = 0
  const lane = async () => {
    const buf = Buffer.alloc(HEAD_BYTES)
    while (next < names.length) {
      if (Date.now() - at > maxMs) throw new Error('out of time')
      const text = await readHead(path.join(dir, names[next++]), buf).catch(() => '')
      const said = saidCode(text)
      if (said !== undefined && SANE_CODE.test(said)) codes.add(said)
    }
  }
  await Promise.all(Array.from({ length: LANES }, lane))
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
    console.log(JSON.stringify(await readCodes({ dir })))
  } catch (e) {
    console.error(`top-code: ${e instanceof Error ? e.message : 'failed'}`)
    process.exit(1)
  }
}
