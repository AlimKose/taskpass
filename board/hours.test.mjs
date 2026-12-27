import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { hoursView, readHours } from './hours.mjs'
import { folderOf } from './chats.mjs'

const NOW=Date.parse('2026-12-27T12:00:00Z')
const said=(at,origin)=>JSON.stringify({type:'user',message:{role:'user',content:'a "timestamp":"2020-01-01T00:00:00.000Z" in the text'},timestamp:at,...(origin?{origin:{kind:origin}}:{})})+'\n'
const work=at=>JSON.stringify({type:'assistant',message:{content:'x'},timestamp:at})+'\n'
function setup(t){
  const base=fs.mkdtempSync(path.join(os.tmpdir(),'board-hours-')),config=path.join(base,'config'),root=path.join(base,'root')
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}))
  const file=(project,name='a',more='')=>{
    fs.mkdirSync(path.join(root,project),{recursive:true})
    const dir=path.join(config,'projects',folderOf(path.join(root,project))+more)
    fs.mkdirSync(dir,{recursive:true})
    return path.join(dir,name+'.jsonl')
  }
  const view=(state,zone='UTC',now=NOW)=>hoursView(state,root,['alpha'],{now,zone})
  const days=(state,zone)=>Object.fromEntries(view(state,zone).projects.map(p=>[p.name,p.days]))
  return {config,root,file,view,days,read:(old,opts)=>readHours(config,old && JSON.parse(JSON.stringify(old)),{now:NOW,...opts})}
}
test('a prompt of the person counts for both, one that Auto sent and the work of Claude for Claude only',t=>{
  const {file,read,days}=setup(t)
  fs.writeFileSync(file('alpha'),said('2026-12-26T10:01:00.000Z','human')+work('2026-12-26T10:14:59.000Z')+work('2026-12-26T10:16:00.000Z')+said('2026-12-26T11:00:00.000Z','plugin')+said('2026-12-26T12:00:00.000Z'))
  assert.deepEqual(days(read().state),{alpha:{'2026-12-26':[15,60]}})
})
test('a quarter in which the person wrote to several projects is shared, the work of Claude is not',t=>{
  const {file,read,days}=setup(t)
  fs.writeFileSync(file('alpha'),said('2026-12-26T10:01:00.000Z','human'))
  fs.writeFileSync(file('beta'),said('2026-12-26T10:05:00.000Z','human')+said('2026-12-26T10:20:00.000Z','human'))
  assert.deepEqual(days(read().state),{alpha:{'2026-12-26':[7.5,15]},beta:{'2026-12-26':[22.5,30]}})
})
test('later only what was added is read, and a line that is still being written waits',t=>{
  const {file,read,days}=setup(t),f=file('alpha')
  const half=said('2026-12-26T14:00:00.000Z','human')
  fs.writeFileSync(f,said('2026-12-26T10:00:00.000Z','human')+half.slice(0,-20))
  const one=read()
  assert.deepEqual(days(one.state),{alpha:{'2026-12-26':[15,15]}})
  assert.equal(read(one.state).bytes,0)
  fs.appendFileSync(f,half.slice(-20))
  const two=read(one.state)
  assert.ok(two.bytes>0&&two.bytes<=half.length)
  assert.deepEqual(days(two.state),{alpha:{'2026-12-26':[30,30]}})
})
test('the hours stay when the transcript is gone, for 400 days',t=>{
  const {file,read,days}=setup(t),f=file('alpha')
  fs.writeFileSync(f,said('2026-12-26T10:00:00.000Z','human'))
  const one=read()
  fs.rmSync(f)
  const two=read(one.state)
  assert.deepEqual(days(two.state),{alpha:{'2026-12-26':[15,15]}})
  assert.deepEqual(two.state.files,{})
  assert.deepEqual(read(two.state,{now:NOW+400*86400000}).state.days,{})
})
test('a day begins at midnight of the named zone',t=>{
  const {file,read,days}=setup(t)
  fs.writeFileSync(file('alpha'),said('2026-12-25T21:30:00.000Z','human'))
  assert.deepEqual(Object.keys(days(read().state,'Europe/Istanbul').alpha),['2026-12-26'])
  assert.deepEqual(Object.keys(days(read().state).alpha),['2026-12-25'])
})
test('a worktree counts for its project, a folder outside the projects as elsewhere, one with no plans is named',t=>{
  const {config,file,read,view}=setup(t)
  fs.writeFileSync(file('alpha','a','--claude-worktrees-x'),work('2026-12-26T10:00:00.000Z'))
  fs.writeFileSync(file('beta'),work('2026-12-26T10:00:00.000Z'))
  fs.mkdirSync(path.join(config,'projects','Z--other'));fs.writeFileSync(path.join(config,'projects','Z--other','a.jsonl'),work('2026-12-26T10:00:00.000Z'))
  const v=view(read().state)
  assert.deepEqual(v.projects.map(p=>[p.name,p.plans]).sort(),[['alpha',true],['beta',false],['elsewhere',false]])
  assert.deepEqual([v.zone,v.since],['UTC','2026-12-26'])
})
test('a line longer than the buffer is read, a stamp out of reason is not, a damaged store is read again',t=>{
  const {file,read,days}=setup(t)
  fs.writeFileSync(file('alpha'),JSON.stringify({type:'user',message:{content:'y'.repeat(9_000_000)},timestamp:'2026-12-26T10:00:00.000Z',origin:{kind:'human'}})+'\n'+work('2031-01-01T00:00:00.000Z')+work('2026-99-99T99:00:00.000Z')+work('not a time'))
  const one=read()
  assert.deepEqual(days(one.state),{alpha:{'2026-12-26':[15,15]}})
  for(const bad of [null,7,{},{version:1,files:[],days:{}},{version:1,files:{},days:{x:{'2026-12-26':['zz','0']}}},{version:1,files:{},days:{x:{day:['1','1']}}}])assert.deepEqual(read(bad).state,one.state,JSON.stringify(bad))
})
test('a reading that takes too long stops and goes on at the next load',t=>{
  const {file,read,days}=setup(t)
  for(const n of ['a','b','c'])fs.writeFileSync(file('alpha',n),work('2026-12-26T1'+'abc'.indexOf(n)+':00:00.000Z'))
  const one=read(undefined,{limit:0})
  assert.ok(one.left>0)
  let s=one
  for(let i=0;i<3;i++)s=read(s.state)
  assert.equal(s.left,0)
  assert.deepEqual(days(s.state),{alpha:{'2026-12-26':[0,45]}})
})
