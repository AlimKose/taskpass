import test from 'node:test'
import assert from 'node:assert/strict'
import * as personal from './personal.mjs'
import * as scan from './scan.mjs'
import { personalPage } from './taskpass.mjs'
import { statuses, oldStatuses } from './state.mjs'
import { page } from './testpage.mjs'

const block=question=>'- [ ] 1. a\n\n## HANDOFF 2026-12-27T10:00Z · abc\nWhere: here\nNext: go\nPitfall: -\nOpen question: '+question+'\n'
test('a question field that says there is none is no question',()=>{
  for(const none of ['-','none','none.','-  (approved)'])assert.equal(scan.handoff(block(none)).question,null,none)
  assert.equal(scan.handoff(block('ship it now?')).question,'ship it now?')
  assert.equal(scan.handoff(block('x'.repeat(900))).question.length,600)
  assert.equal(scan.handoff('no block').question ?? null,null)
})
test('Needs me holds the open plans with a question, not a closed plan nor one the person put away',()=>{
  const row={pending:true,question:'ship it?'}
  assert.equal(personal.needsMe(row,''),true)
  assert.equal(personal.needsMe(row,'Blocked'),true)
  assert.equal(personal.needsMe({...row,pending:false},''),false)
  assert.equal(personal.needsMe({pending:true,next:'go'},''),false)
  assert.equal(personal.needsMe({chats:[]},''),false)
  for(const away of ['Done','On hold'])assert.equal(personal.needsMe(row,away),false,away)
})
test('a row says its question, else its next step, and nothing of a closed plan',()=>{
  assert.deepEqual(personal.saysNow({pending:true,question:'ship it?',next:'go'}),{ask:true,text:'ship it?'})
  assert.deepEqual(personal.saysNow({pending:true,next:'go',step:'box'}),{ask:false,text:'go'})
  assert.deepEqual(personal.saysNow({pending:true,step:'box'}),{ask:false,text:'box'})
  assert.deepEqual(personal.saysNow({pending:true,wait:'a key'}),{ask:false,text:'On hold: a key'})
  assert.deepEqual(personal.saysNow({pending:true,next:'go',wait:'a key'}),{ask:false,text:'go'})
  assert.deepEqual(personal.saysNow({pending:false,wait:'a key'}),{ask:false,text:''})
  assert.deepEqual(personal.saysNow({pending:false,question:'old?',next:'old'}),{ask:false,text:''})
  assert.deepEqual(personal.saysNow({chats:[]}),{ask:false,text:''})
})
test('a status is one of five words, and a mark set before reads as one of them and stays as it was on disk',async()=>{
  assert.deepEqual(statuses,['','In progress','In review','Blocked','On hold','Done'])
  for(const [old,now] of Object.entries(oldStatuses))assert.ok(statuses.includes(now)&&now&&!statuses.includes(old),old)
  assert.deepEqual(['Continue','Follow up','Prod','Release hold','Snoozed','Deployed'].map(s=>oldStatuses[s]),['In progress','In review','In review','Blocked','On hold','Done'])
  const item=(n,status)=>({id:'plan:'+n,note:'',pin:true,status}),items=[item('a','Continue'),item('b','Snoozed'),item('c','In review')]
  const rows=['a','b','c'].map(n=>({id:'plan:'+n,project:'shop',dir:'C:/shop',file:n+'.md',title:n,at:1,chats:[],pending:true,question:'go?',prompt:'x'}))
  const p=await page(rows,{items})
  assert.deepEqual(p.rows().map(r=>r.querySelector('select').value),['In progress','On hold','In review'])
  assert.deepEqual(p.$('filter').kids.map(o=>o.textContent),['All statuses','In progress','In review','Blocked','On hold','Done'])
  assert.equal(p.tab('Needs me').textContent,'Needs me2')
  p.type('filter','In progress','onchange');assert.equal(p.rows().length,1)
})
test('the page has the tab first, the column, and every function they call',()=>{
  const html=personalPage({rows:[],warnings:[]},0)
  assert.match(html,/<span>Question \/ next step<\/span>/)
  const script=html.slice(html.lastIndexOf('<script>')+8,html.lastIndexOf('</script>'))
  assert.ok(script.indexOf("'Needs me':")>0&&script.indexOf("'Needs me':")<script.indexOf("'My work':"))
  for(const name of ['needsMe','saysNow','putAway'])assert.ok(script.includes('function '+name+'('),name)
})
