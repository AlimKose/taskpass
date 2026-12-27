// Makes one page of the board: scans, keeps the cache for the next scan and hands the page to the helper that asked.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { scan, json } from './scan.mjs'
import { tracker } from './tracker.mjs'
import { hoursView, readHours } from './hours.mjs'
import { projectMaps, readBranches } from './tree.mjs'
import { personalPage } from './taskpass.mjs'

const LIMIT = 64*1024*1024
function put(file,data) {
  const tmp = file+'.'+process.pid+'.tmp'
  fs.writeFileSync(tmp,JSON.stringify(data),{mode:0o600,flag:'wx'})
  fs.renameSync(tmp,file)
}
export function makePage(out,access,{config = path.dirname(out),root = path.join(os.homedir(),'Documents'),now = Date.now()} = {}) {
  const cache = path.join(out,'board-cache.json')
  const old = json(cache,LIMIT)
  const all = scan(config,root,old)
  const view = tracker(all,old?.observed)
  const branchFile = path.join(out,'branches.json')
  const branches = readBranches(json(branchFile,64*1024) ?? (fs.existsSync(branchFile) ? null : undefined))
  if (!branches) view.warnings.push('branches.json in the board folder is not valid. Its branches are not used.')
  const hoursFile = path.join(out,'hours.json')
  const time = readHours(config,json(hoursFile,LIMIT),{now})
  if (time.left) view.warnings.push('The hours are not complete yet: '+time.left+' transcripts are read at the next loads.')
  if (time.failed) view.warnings.push(time.failed+' transcripts could not be read for the hours.')
  const hours = hoursView(time.state,root,all.found.map(p => p.name))
  const html = personalPage({...view,maps:projectMaps(all,branches ?? new Map(),now),hours,access},now)
  put(hoursFile,time.state)
  put(cache,{...all.cache,observed:view.observed})
  return {html,projects:all.found.map(({dir,name}) => ({dir,name}))}
}

if (process.send) process.once('message',({out,access}) => process.send(makePage(out,access),() => process.disconnect()))
