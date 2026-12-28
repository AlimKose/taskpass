// The mode of a step, set on the board: what is written into the plan, and when it is not
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { openBoxes } from '../src/plan.ts'
import { setMode } from './mode.mjs'
import { boardKey, companion, inChild } from './local.mjs'

const PLAN='# a\n\n- [x] 1. a\n- [ ] 2. b\n- [ ] 3. c (on hold: from 2026-12-26)\n'
function project(t,text=PLAN){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'board-mode-')),task=path.join(dir,'.task'),file=path.join(task,'a.md')
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  fs.mkdirSync(task);fs.writeFileSync(file,text)
  return {dir,task,file,read:()=>fs.readFileSync(file,'utf8'),key:(n=0)=>openBoxes(fs.readFileSync(file,'utf8'))[n].key}
}
test('the mark is written into the plan and comes back in the row of the plan, and Do takes it out',t=>{
  const p=project(t),done=setMode(p.dir,'a.md',p.key(),'ask')
  assert.equal(p.read(),PLAN.replace('2. b','2. b [ask]'))
  assert.equal(done.key,p.key())
  assert.deepEqual(done.row.boxes.modes,{do:0,tell:0,ask:1,hold:1})
  assert.deepEqual(done.row.items.map(i=>[i.id,i.m,i.g,i.key]),[['2','ask','word',p.key()],['3','hold','due',p.key(1)]])
  assert.equal(done.row.wait,'your yes, it is marked [ask]')
  const back=setMode(p.dir,'a.md',done.key,'do')
  assert.equal(p.read(),PLAN);assert.equal(back.row.step,'2. b')
  setMode(p.dir,'a.md',p.key(1),'tell')
  assert.equal(p.read(),PLAN.replace('3. c','3. c [tell]'))
  assert.deepEqual(fs.readdirSync(p.task),['a.md'])
})
test('a plan that waits for another one keeps its steps on hold in that row',t=>{
  const p=project(t,'# a\n\nBlocked-by: s4\n\n- [ ] 1. a\n')
  fs.writeFileSync(path.join(p.task,'s4·b.md'),'# s4\n- [ ] 1. x\n')
  const {row}=setMode(p.dir,'a.md',p.key(),'tell')
  assert.deepEqual([row.wait,row.boxes.modes.hold,row.items[0].m],['Blocked-by s4',1,'hold'])
})
test('a step that changed since the page was made is refused and the plan stays as it is',t=>{
  const p=project(t),key=p.key()
  fs.writeFileSync(p.file,PLAN.replace('2. b','2. b, all of it'))
  assert.equal(setMode(p.dir,'a.md',key,'ask'),null)
  assert.equal(p.read(),PLAN.replace('2. b','2. b, all of it'))
})
test('a plan another chat writes between the look and the write is left to it',t=>{
  const p=project(t)
  assert.equal(setMode(p.dir,'a.md',p.key(),'ask',{before:()=>fs.writeFileSync(p.file,PLAN+'more\n')}),null)
  assert.equal(p.read(),PLAN+'more\n')
  assert.deepEqual(fs.readdirSync(p.task),['a.md'])
})
test('no link is followed, no other file is written, and a plan that is not plain text stays',t=>{
  const p=project(t),key=p.key(),far=project(t)
  for(const bad of ['../a.md','gone.md','a.txt','',null])assert.throws(()=>setMode(p.dir,bad,key,'ask'),String(bad))
  const other=fs.mkdtempSync(path.join(os.tmpdir(),'board-link-'))
  t.after(()=>fs.rmSync(other,{recursive:true,force:true}))
  fs.symlinkSync(far.task,path.join(other,'.task'),'junction')
  assert.throws(()=>setMode(other,'a.md',key,'ask'))
  assert.equal(far.read(),PLAN)
  const bytes=Buffer.concat([Buffer.from(PLAN),Buffer.from([0xff,0x0a])])
  fs.writeFileSync(p.file,bytes)
  assert.equal(setMode(p.dir,'a.md',key,'ask'),null)
  assert.deepEqual(fs.readFileSync(p.file),bytes)
})
async function serve(t,dir,mark){
  const out=fs.mkdtempSync(path.join(os.tmpdir(),'board-mode-api-'))
  const {server,access}=await companion(out,{key:boardKey(out),port:0,mark,build:async()=>({html:'',projects:[{name:'demo',dir}]})})
  t.after(()=>{server.close();server.closeAllConnections();fs.rmSync(out,{recursive:true,force:true})})
  return (body,token=access.token)=>fetch(access.origin+'/board',{method:'POST',headers:{'content-type':'application/json','x-board':token,origin:access.origin},body:JSON.stringify(body)})
}
test('the helper takes a mode only with the key, in the exact form, for a plan of a listed project',async t=>{
  const p=project(t),calls=[]
  const post=await serve(t,p.dir,async(...args)=>{calls.push(args);return calls.length>1?null:{key:1,row:{}}})
  const good={action:'mode',project:'demo',file:'a.md',step:7,mode:'ask'}
  assert.equal((await post(good,'0'.repeat(48))).status,403)
  for(const bad of [{mode:'go'},{mode:['ask']},{step:-1},{step:1.5},{step:'7'},{step:2**32},{step:null},{file:'../a.md'},{file:'gone.md'},{project:'other'},{line:1},{mode:undefined}])
    assert.equal((await post({...good,...bad})).status,400,JSON.stringify(bad))
  assert.deepEqual(calls,[])
  const res=await post(good)
  assert.deepEqual([res.status,await res.json()],[200,{key:1,row:{}}])
  assert.deepEqual(calls,[[p.dir,'a.md',7,'ask']])
  assert.equal((await post(good)).status,409)
})
test('the helper writes by a process of its own, one at a time',async t=>{
  const p=project(t),post=await serve(t,p.dir)
  const both=await Promise.all(['ask','ask'].map(mode=>post({action:'mode',project:'demo',file:'a.md',step:p.key(),mode})))
  assert.deepEqual(both.map(r=>r.status).sort(),[200,429])
  assert.equal(p.read(),PLAN.replace('2. b','2. b [ask]'))
  assert.equal(typeof inChild,'function')
})
