#!/usr/bin/env node
// Which plans of a Blocked-by line still hold the plan that has it: one JSON line, [] when none does. The plugin runs it each time it reads
// a bound plan with such a line and a free step (blockedBy in src/place.ts). It reads only and follows no link.
//   node scripts/blocked-by.mjs --dir <project>/.task s4 s6   ->   ["s4","s6 (not found)"]
// A new plan's ID is in its name, so of those only the named ones are opened; every file with an old name is, for its ID line. The caps
// and the Node.js are those of open-plans.mjs: 22.18 or newer.
// Exit 0 with the line, 1 when the folder is none or was not read to its end, 2 on a bad argument.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { MAX_WAITS, PLAN_ID } from '../src/plans.ts'
import { nameId } from '../src/text.ts'
import { anyPlan, blockers } from '../src/tree.ts'
import { walkPlans } from './open-plans.mjs'

const MAX_PATH_CHARS = 1_024

export function readBlockers({ dir, ids, ...caps }) {
  const plans = []
  const only = (name) => {
    const id = nameId(name)
    return id === null || ids.includes(id)
  }
  const { cut } = walkPlans({ dir, only, ...caps }, (name, text) => {
    const p = anyPlan(name, text)
    if (p !== null) plans.push(p)
  })
  // a second plan with the ID could be among those left out
  if (cut) throw new Error('not every plan was read')
  return blockers(ids, plans)
}

// run as a program only: the tests may import readBlockers()
if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [flag, dir, ...ids] = process.argv.slice(2)
  if (flag !== '--dir' || typeof dir !== 'string' || dir === '' || dir.length > MAX_PATH_CHARS || ids.length === 0 || ids.length > MAX_WAITS || !ids.every((id) => PLAN_ID.test(id))) {
    console.error(`blocked-by: --dir <folder> and {1..${MAX_WAITS}} plan IDs are required, and nothing else`)
    process.exit(2)
  }
  try {
    console.log(JSON.stringify(readBlockers({ dir, ids })))
  } catch (e) {
    console.error(`blocked-by: ${e instanceof Error ? e.message.split('\n')[0] : 'failed'}`)
    process.exit(1)
  }
}
