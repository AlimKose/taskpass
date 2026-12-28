import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { stores, taskDir, planStat, sessionOf } from '../scripts/guard.mjs'
import { isPlanFile, planRow } from '../src/plans.ts'
import { anyPlan, GOALS_FILE, readGoals } from '../src/tree.ts'
import { saidCode, SANE_CODE } from '../src/names.mjs'
import { openAsk } from '../src/block.ts'
import { openBoxes, openWork } from '../src/plan.ts'
import { daysIn, asksProd } from '../src/waits.ts'
import { HEAD, WHERE, NEXT } from '../src/legacy.mjs'
import { readWindows } from './windows.mjs'
import { folderOf } from './chats.mjs'

const header = new RegExp('^## (?:'+HEAD+') (\\d{4}-\\d\\d-\\d\\d(?:T\\d\\d:\\d\\dZ)?).*$', 'gm')
export function handoff(text) {
  let head
  for (const m of text.matchAll(header)) if (!head || m[1]>=head[1]) head=m
  if (!head) return {}
  const body=text.slice(head.index+head[0].length).split(/^#{1,2} /m,1)[0]
  const get = pattern => {
    const s = new RegExp('^(?:'+pattern+'):[ \\t]*(.*)$','m').exec(body)?.[1].trim().slice(0,600)
    return s && s!=='-' ? s : null
  }
  return { left:get(WHERE), next:get(NEXT), question:openAsk(text)?.slice(0,600) ?? null }
}
// one higher when a plan is read in another way, so that no older reading is used
const VERSION = 10
const MAX_LIST = 200
// what a text waits for: live = a yes to prod, days = the days it names. wrote = the day the plan last changed, which gives a day
// with no year its year
const waitOf = (text,file,wrote) => ({...(asksProd(text,file) ? {live:true} : {}),days:daysIn(text,wrote)})
// What a plan waits for by its own words: its question and its next step, and the steps on hold when nothing else can go on.
// A held step that ships waits for a yes to prod unless its hold names a day or another step
function waitsOf(name,text,said,next,wrote) {
  const {steps,findings,modes,held}=openWork(text)
  const list=openBoxes(text).slice(0,MAX_LIST).map(h=>{
    if(h.hold===undefined)return h
    const own=waitOf(h.hold,name,wrote)
    return {...h,...own,...(!own.live && !own.days.length && !/^after /i.test(h.hold) && asksProd(h.text,name) ? {live:true} : {})}
  })
  const step=said.next ?? next
  return {boxes:{open:steps[0]+findings[0],total:steps[1]+findings[1],steps,findings,modes},list,
    waits:[...(said.question ? [{from:'the open question',...waitOf(said.question,name,wrote)}] : []),...(step ? [{from:'the next step',...waitOf(step,name,wrote)}] : []),...(held.length===steps[0]+findings[0] ? list.filter(h=>h.hold!==undefined).map(({text,live,days})=>({from:'a step on hold: '+text.slice(0,80),live,days,held:true})) : [])]}
}
export const nextAt = text => handoff(text).next ?? null
function entries(dir) {
  try { return fs.readdirSync(dir,{withFileTypes:true}) } catch { return [] }
}
export function json(p,limit) {
  try {
    const st=fs.lstatSync(p)
    if (st.isFile() && st.size<=limit) return JSON.parse(fs.readFileSync(p,'utf8'))
  } catch {}
}
function clone(dir) {
  const g=path.join(dir,'.git')
  try {
    if (!fs.lstatSync(g).isDirectory()) return true
    const file=path.join(g,'config')
    return fs.lstatSync(file).size<65536 && /^\s*url = (?:[A-Za-z]:[\\/]|\/|file:)/m.test(fs.readFileSync(file,'utf8'))
  } catch { return false }
}
function talksFor(config,found,old) {
  // Only titles, never a prompt or tool output. Limit uncached reads to the last 64 KiB per transcript.
  const homes = new Set(found.map(p=>folderOf(p.dir)))
  const talks={}
  let count=0
  const base=path.join(config,'projects')
  for(const d of entries(base)) {
    if(!d.isDirectory() || !homes.has(d.name.toLowerCase())) continue
    const dir=path.join(base,d.name)
    for(const f of entries(dir)) {
      if(!f.isFile() || !/^[a-zA-Z0-9-]{1,64}\.jsonl$/.test(f.name)) continue
      if(++count>20000) return talks
      const p=path.join(dir,f.name)
      try {
        const st=fs.lstatSync(p)
        if(!st.isFile()) continue
        const prev=old?.[p]
        const title=s=> typeof s==='string' ? s.slice(0,120) : undefined
        const rec={m:st.mtimeMs,s:st.size,t:title(prev?.t),u:title(prev?.u)}
        talks[p]=rec
        if(prev?.m===rec.m && prev.s===rec.s) continue
        const buf=Buffer.alloc(Math.min(st.size,65536))
        const fd=fs.openSync(p,'r')
        try {fs.readSync(fd,buf,0,buf.length,st.size-buf.length)} finally {fs.closeSync(fd)}
        for(const line of buf.toString().split('\n')) {
          if(!line.includes('-title"')) continue
          try {
            const j=JSON.parse(line)
            if(j.type==='custom-title') rec.t=title(j.customTitle) || rec.t
            if(j.type==='ai-title') rec.u=title(j.aiTitle) || rec.u
          } catch {}
        }
      } catch {}
    }
  }
  return talks
}
function goalsOf(task) {
  const p=path.join(task,GOALS_FILE)
  try { return planStat(p) ? readGoals(fs.readFileSync(p,'utf8')) : [] } catch { return [] }
}
// what the board keeps of a plan file. st = its stat
export function readPlan(name,text,st) {
  const row=planRow(name,text,st.mtimeMs)?.row
  const note=/^Note:[ \t]+(.+)$/m.exec(text.split(/^## /m,1)[0])?.[1]?.slice(0,160)
  const said=handoff(text)
  const plan=row ? {title:text.match(/^# (.+)$/m)?.[1].slice(0,160) || name,next:row.next,wait:row.hold,note,...waitsOf(name,text,said,row.next,new Date(st.mtimeMs).toISOString().slice(0,10))} : null
  const code=saidCode(text)
  return {m:st.mtimeMs,s:st.size,plan,handoff:said,tree:anyPlan(name,text),...(code!==undefined && SANE_CODE.test(code) ? {code} : {})}
}
export function scan(config,root,old) {
  const found=[],files={},failed=[],unread={},chats=[],bonds=new Map()
  for(const d of entries(root)) {
    if(!d.isDirectory() || found.length>=500) continue
    const dir=path.join(root,d.name), task=taskDir(dir)
    if(!task || clone(dir)) continue
    const names=entries(task).filter(f=>f.isFile() && isPlanFile(f.name)).map(f=>f.name)
    found.push({dir,name:d.name,names,goals:goalsOf(task)})
    for(const name of names.slice(0,5000)) {
      const p=path.join(task,name)
      try {
        const st=planStat(p)
        if(!st) throw Error()
        const prev=old?.files?.[p]
        if(prev && prev.s===st.size && prev.m===st.mtimeMs && old.boardVersion===VERSION) {files[p]=prev;continue}
        files[p]=readPlan(name,fs.readFileSync(p,'utf8'),st)
      } catch {failed.push(name);unread[d.name]=(unread[d.name] ?? 0)+1}
    }
  }
  const sessions=path.join(config,'sessions')
  for(const f of entries(sessions).filter(f=>f.isFile() && f.name.endsWith('.json')).slice(0,500)) {
    const p=path.join(sessions,f.name)
    const c=json(p,65536)
    if(!sessionOf(c?.sessionId) || typeof c.cwd!=='string' || c.cwd.length>1024 || !path.isAbsolute(c.cwd)) continue
    chats.push({sid:c.sessionId,cwd:c.cwd,name:typeof c.name==='string'?c.name.slice(0,120):'',busy:c.status==='busy',at:fs.lstatSync(p,{throwIfNoEntry:false})?.mtimeMs ?? Date.now()})
  }
  for(const store of stores()) for(const [key,v] of Object.entries(store.data ?? store.values ?? store)) {
    const id=sessionOf(key.slice(5))
    if(!key.startsWith('bond:') || !id || !isPlanFile(v?.file) || !Number.isFinite(v.at)) continue
    if(v.dir!=null && (typeof v.dir!=='string' || v.dir.length>1024 || !path.isAbsolute(v.dir))) continue
    if(!bonds.has(id) || bonds.get(id).at<v.at) bonds.set(id,{file:v.file,dir:v.dir,at:v.at})
  }
  const talks=talksFor(config,found,old?.talks)
  const windows=readWindows(path.join(os.homedir(),'AppData','Roaming','Code'))
  return {found,chats,bonds,windows,stats:{failed,unread,talks:Object.keys(talks).length},cache:{boardVersion:VERSION,files,talks}}
}

