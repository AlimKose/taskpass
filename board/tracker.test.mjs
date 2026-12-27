import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import { keyOf, planOfTitle } from './chats.mjs'
import { nextAt } from './scan.mjs'
import { tracker } from './tracker.mjs'
import { personalPage } from './taskpass.mjs'
import { validateBackup } from './personal.mjs'

function fixture(){
  const dir = path.resolve('project A')
  const names = ['first-plan.md','other-plan.md']
  const files = Object.fromEntries(names.map(n => [path.join(dir,'.task',n), { m:1,plan:null,handoff:{ left:'here',next:'go' } }]))
  const chats = ['s1','s2'].map(sid => ({sid,name:'aa-first-plan-1',cwd:dir,at:2}))
  const bonds = new Map(chats.map(({sid},i) => [sid,{ dir:path.join(dir,'.task'),file:names[i],at:1 }]))
  return {found:[{ dir,names,name:'project A' }],windows:new Map([[keyOf(dir),3]]),bonds,cache:{files,talks:{}},chats,stats:{failed:[],talks:0}}
}
test('two identical titles, two bonds, no open boxes, one conflict, both survive close',()=>{
  const a = fixture()
  const {rows,observed} = tracker(a)
  assert.deepEqual(rows.map(r => r.file),a.found[0].names)
  assert.equal(rows[0].chats[0].warning,'')
  assert.match(rows[1].chats[0].warning,/first-plan.md/)
  assert.match(rows[1].url,/project%20A\/.task\/other-plan.md$/)
  assert.match(rows[1].prompt,/continue from .task\/other-plan.md/i)
  assert.match(rows[1].chats[0].chat,/session=s2&windowId=3/)
  a.chats=[]
  const closed = tracker(a,observed).rows
  assert.equal(closed.length,2)
  assert.equal(closed[0].chats[0].open,false)
  assert.equal(closed[0].chats[0].name,'aa-first-plan-1')
  assert.equal(closed[1].id,rows[1].id)
})
test('same plan, several sessions, no title required and only a valid session id',()=>{
  const a = fixture()
  a.bonds.set('s2',a.bonds.get('s1'))
  a.chats[0].name = ''
  a.chats.push({...a.chats[1],sid:'x;bad'})
  const t=tracker(a)
  assert.equal(t.rows.length,1)
  assert.equal(t.rows[0].chats.length,2)
  assert.equal(t.warnings.length,1)
})
test('no guessed plan for a missing bond target, no terminal arguments or markup from names',()=>{
  const a=fixture()
  a.chats[0].name='</script><img src=x>'
  a.bonds.get('s1').file='../bad.md'
  const t=tracker(a)
  const r=t.rows.find(r=>r.id==='chat:s1')
  assert.equal(r.prompt,undefined)
  const html=personalPage(t,0)
  assert.ok(!html.includes('<img'))
  assert.match(html,/default-src 'none'/)
  assert.match(html,/script-src 'sha256-/)
})
test('title-only match is labelled, missing chats remain separate',()=>{
  const a=fixture()
  a.bonds.clear()
  a.chats[1].name='different'
  const t=tracker(a)
  assert.equal(t.rows[0].chats[0].match,'Title only')
  assert.equal(t.rows[1].chats[0].match,'No plan linked')
})
test('a title of the new form names the plan of the same name and no other',()=>{
  const names=['s36·local.md','s36·local·sweep.md','s0.md','local.md']
  assert.equal(planOfTitle('s36·local·12',names),'s36·local.md')
  assert.equal(planOfTitle('s36·local·sweep·1',names),'s36·local·sweep.md')
  assert.equal(planOfTitle('s0·3',names),'s0.md')
  assert.equal(planOfTitle('s3·local·1',names),null)
})
test('latest handoff step by date, no unrelated markdown section',()=>{
  assert.equal(nextAt('## HANDOFF 2026-12-24\nNext: first\n## HANDOFF 2026-12-23\nNext: old'),'first')
  assert.equal(nextAt('## HANDOFF 2026-12-25\nNext: latest\n## Other\nNext: wrong'),'latest')
  assert.equal(nextAt('Next: not a block'),null)
})
test('personal backup has a strict schema and bounded notes, statuses and count',()=>{
  const x = {id:'chat:s1',pin:true,status:'Follow',note:'a'.repeat(1000)}
  const restore = items => validateBackup({version:1,items})
  assert.deepEqual(restore([x]).get(x.id),x)
  for (const patch of [{status:'foo'},{pin:1},{note:x.note+'b'},{extra:true},{id:'bad'}]) assert.throws(()=>restore([{...x,...patch}]))
  assert.throws(()=>restore([x,x]))
  assert.throws(()=>restore(Array(2001).fill(x)))
})
