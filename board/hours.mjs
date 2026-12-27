// Where the time went: in which quarters of an hour a person wrote to a project's chats, and in which its chats were at work.
// Only the time stamps of the transcripts are read, never their text. What is kept is which quarters of a UTC day, per folder.
import fs from 'node:fs'
import path from 'node:path'
import { folderOf } from './chats.mjs'

const QUARTER = 900_000, DAY = 86_400_000
const KEEP_DAYS = 400
const READ_MS = 30_000
const CHUNK = 8*1024*1024, MAX_LINE = 64*1024*1024, MAX_FILES = 50_000
// Inside a text these stand with escaped quotes, so the raw bytes name only real fields
const STAMP = Buffer.from('"timestamp":"'), PERSON = Buffer.from('"origin":{"kind":"human"')
const dirs = dir => { try { return fs.readdirSync(dir,{withFileTypes:true}) } catch { return [] } }
const isObject = o => o !== null && typeof o === 'object' && !Array.isArray(o)
const isDay = s => /^20\d\d-\d\d-\d\d$/.test(s)

// { version, files: { path: [bytes read, time of change, size] }, days: { folder: { day: [person, Claude] } } }, a day's 96 quarters as hex
function readState(old) {
  const days = new Map()
  if (!isObject(old) || old.version !== 1 || !isObject(old.files) || !isObject(old.days)) return {files:{},days}
  for (const [folder,list] of Object.entries(old.days)) {
    if (!isObject(list)) return {files:{},days:new Map()}
    const mine = new Map()
    for (const [day,v] of Object.entries(list)) {
      if (!isDay(day) || !Array.isArray(v) || v.length !== 2 || !v.every(h => typeof h === 'string' && /^[0-9a-f]{1,24}$/.test(h))) return {files:{},days:new Map()}
      mine.set(day,v.map(h => BigInt('0x'+h)))
    }
    days.set(folder,mine)
  }
  return {files:old.files,days}
}

let buffer = Buffer.allocUnsafe(CHUNK)
// Whole lines only: one that is still being written is read at the next load
function readLines(file,from,size,mark) {
  const fd = fs.openSync(file,'r')
  try {
    let at = from
    while (at < size) {
      const n = fs.readSync(fd,buffer,0,Math.min(buffer.length,size-at),at)
      if (n === 0) break
      const end = buffer.lastIndexOf(10,n-1)
      if (end < 0) {
        if (at+n >= size) break
        if (buffer.length < MAX_LINE) buffer = Buffer.allocUnsafe(buffer.length*2)
        else at += n
        continue
      }
      const lines = buffer.subarray(0,end+1)
      const quarterAt = i => { const s = lines.toString('latin1',i+STAMP.length,i+STAMP.length+30), z = s.indexOf('Z"'); return z < 0 ? NaN : Math.floor(Date.parse(s.slice(0,z+1))/QUARTER) }
      for (let i = lines.indexOf(STAMP); i >= 0; i = lines.indexOf(STAMP,i+STAMP.length)) mark(quarterAt(i),1)
      for (let i = lines.indexOf(PERSON); i >= 0; i = lines.indexOf(PERSON,i+PERSON.length)) {
        const start = i === 0 ? 0 : lines.lastIndexOf(10,i)+1
        let s = lines.lastIndexOf(STAMP,i)
        if (s < start) { s = lines.indexOf(STAMP,i); if (s > lines.indexOf(10,i)) s = -1 }
        if (s >= 0) mark(quarterAt(s),0)
      }
      at += end+1
    }
    return at
  } finally { fs.closeSync(fd) }
}

// left = files that wait for the next load, failed = files that could not be read
export function readHours(config,old,{now = Date.now(),limit = READ_MS} = {}) {
  const {files:known,days} = readState(old)
  const first = Math.floor((now-KEEP_DAYS*DAY)/QUARTER), last = Math.floor((now+DAY)/QUARTER)
  const files = {}, todo = []
  const base = path.join(config,'projects')
  let count = 0, failed = 0, left = 0, bytes = 0
  for (const d of dirs(base)) {
    if (!d.isDirectory()) continue
    for (const f of dirs(path.join(base,d.name))) {
      if (!f.isFile() || !f.name.endsWith('.jsonl') || ++count > MAX_FILES) continue
      const file = path.join(base,d.name,f.name), st = fs.lstatSync(file,{throwIfNoEntry:false})
      if (!st?.isFile()) continue
      const was = known[file], sane = Array.isArray(was) && Number.isSafeInteger(was[0]) && was[0] >= 0 && was[0] <= st.size
      if (sane) files[file] = was
      if (sane && was[1] === st.mtimeMs && was[2] === st.size) continue
      todo.push({file,folder:d.name.toLowerCase(),from:sane ? was[0] : 0,size:st.size,at:st.mtimeMs})
    }
  }
  const begun = performance.now()
  todo.sort((a,b) => b.at-a.at)
  for (const [i,t] of todo.entries()) {
    if (i > 0 && performance.now()-begun >= limit) { left = todo.length-i; break }
    const mine = days.get(t.folder) ?? new Map()
    try {
      const to = readLines(t.file,t.from,t.size,(q,who) => {
        if (!(q >= first && q <= last)) return
        const day = new Date(q*QUARTER).toISOString().slice(0,10), bit = 1n << BigInt(q%96)
        const v = mine.get(day) ?? [0n,0n]
        v[who] |= bit
        mine.set(day,v)
      })
      files[t.file] = [to,t.at,t.size]
      bytes += to-t.from
    } catch { failed++ }
    if (mine.size > 0) days.set(t.folder,mine)
  }
  const out = {}, oldest = new Date(first*QUARTER).toISOString().slice(0,10)
  for (const [folder,mine] of [...days].sort((a,b) => (a[0] < b[0] ? -1 : 1))) {
    const list = [...mine].filter(([day]) => day >= oldest).sort((a,b) => (a[0] < b[0] ? -1 : 1))
    if (list.length > 0) out[folder] = Object.fromEntries(list.map(([day,v]) => [day,v.map(x => x.toString(16))]))
  }
  return {state:{version:1,files,days:out},left,failed,bytes}
}

// { zone, since, projects: [{ name, plans, days: { day: [minutes of the person, minutes of Claude] } }] }, the most time first.
// plans = the board has the project. A quarter the person shared between projects is divided, so the sum is never above the clock
export function hoursView(state,root,withPlans,{zone = Intl.DateTimeFormat().resolvedOptions().timeZone} = {}) {
  const names = new Map(dirs(root).filter(d => d.isDirectory()).map(d => [folderOf(path.join(root,d.name)),d.name]))
  const plans = new Set(withPlans)
  const quarters = new Map()
  for (const [folder,list] of Object.entries(state.days)) {
    // a worktree lies in the project's own .claude folder
    const name = names.get(folder.replace(/--claude-worktrees-.*$/,'')) ?? 'elsewhere'
    const mine = quarters.get(name) ?? [new Set(),new Set()]
    quarters.set(name,mine)
    for (const [day,v] of Object.entries(list)) {
      const start = Date.parse(day)/QUARTER
      v.forEach((hex,who) => { const bits = BigInt('0x'+hex); for (let i = 0; i < 96; i++) if (bits >> BigInt(i) & 1n) mine[who].add(start+i) })
    }
  }
  const sharers = new Map()
  for (const [person] of quarters.values()) for (const q of person) sharers.set(q,(sharers.get(q) ?? 0)+1)
  const format = new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}), seen = new Map()
  const dayOf = q => seen.get(q) ?? seen.set(q,format.format(q*QUARTER)).get(q)
  const projects = [...quarters].map(([name,[person,claude]]) => {
    const days = {}
    for (const q of [...claude].sort((a,b) => a-b)) {
      const day = days[dayOf(q)] ??= [0,0]
      day[1] += 15
      if (person.has(q)) day[0] += 15/sharers.get(q)
    }
    for (const day of Object.values(days)) day[0] = Math.round(day[0]*10)/10
    return {name,plans:plans.has(name),days}
  })
  const all = projects.flatMap(p => Object.keys(p.days))
  const total = p => Object.values(p.days).reduce((s,d) => s+d[0]*1000+d[1],0)
  return {zone,since:all.length > 0 ? all.reduce((a,b) => (a < b ? a : b)) : null,projects:projects.sort((a,b) => total(b)-total(a))}
}
