// Sets the mode of one step: writes its mark into the plan when the person presses it on the board, and gives back what the plan says
// then. It runs in a process of its own (inChild in local.mjs), so it is always the code that is on the disk
import fs from 'node:fs'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { MAX_PLAN_BYTES, planStat, taskDir } from '../scripts/guard.mjs'
import { withMode } from '../src/plan.ts'
import { isPlanFile } from '../src/plans.ts'
import { anyPlan } from '../src/tree.ts'
import { readPlan } from './scan.mjs'
import { saidBy } from './tracker.mjs'

// the plans of the folder, for the one that waits for another
const plansOf = task => fs.readdirSync(task).filter(isPlanFile).slice(0,5000).flatMap(name => {
  try { const p = path.join(task,name), tree = planStat(p) && anyPlan(name,fs.readFileSync(p,'utf8')); return tree ? [tree] : [] } catch { return [] }
})
// null = refused: no open step has this key any more, the plan is not plain UTF-8, or another program wrote it meanwhile.
// before = for the tests, called between the look and the write
export function setMode(dir,file,key,mode,{before,now = Date.now()} = {}) {
  const task = taskDir(dir), p = task && isPlanFile(file) && path.join(task,file), st = p && planStat(p)
  if (!st) throw Error('Bad plan')
  const bytes = fs.readFileSync(p), text = bytes.toString('utf8')
  const done = Buffer.from(text).equals(bytes) ? withMode(text,key,mode) : null
  if (!done || Buffer.byteLength(done.text) > MAX_PLAN_BYTES) return null
  if (done.text !== text) {
    const tmp = path.join(task,'.mode-'+randomBytes(12).toString('hex')+'.tmp')
    try {
      fs.writeFileSync(tmp,done.text,{flag:'wx',mode:st.mode,flush:true})
      before?.()
      const last = planStat(p)
      if (!last || last.ino !== st.ino || last.size !== st.size || last.mtimeMs !== st.mtimeMs) return null
      fs.renameSync(tmp,p)
    } finally { fs.rmSync(tmp,{force:true}) }
  }
  const read = readPlan(file,done.text,fs.statSync(p))
  return {key:done.key,row:saidBy(read,() => read.tree?.waits.length ? plansOf(task) : [],now)}
}

if (process.send) process.once('message',({dir,file,step,mode}) => process.send({done:setMode(dir,file,step,mode)},() => process.disconnect()))
