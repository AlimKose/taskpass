import test from 'node:test'
import assert from 'node:assert/strict'
import { page } from './testpage.mjs'

const chat=(id,more)=>({id,name:id+' chat',at:5,open:true,busy:false,commands:[],...more})
const plan=(name,...chats)=>({id:'plan:'+name,project:'shop',file:name+'.md',title:name,pending:true,at:5,open:chats.length>0,chats,items:[{g:'free',title:'go on',id:'1',m:'do',key:1}],boxes:{steps:[1,1],findings:[0,0],modes:{do:1,tell:0,ask:0,hold:0}}})
const some=()=>[plan('writes',chat('w',{busy:true})),plan('open',chat('o')),plan('quiet')]
const marks=e=>e.querySelectorAll('.works')

test('a chat that writes has the mark of nine squares on Now and Work, an open or missing chat has none',async()=>{
  const p=await page(some(),{hash:''})
  assert.equal(marks(p.$('running')).length,1)
  assert.equal(marks(p.$('running'))[0].children.length,9)
  const q=await page(some(),{hash:'#work'});q.tab('All').onclick()
  assert.deepEqual(q.rows().map(r=>[r.querySelector('.pick').textContent,marks(r).length,r.querySelectorAll('.dot').length]).sort(),[['o chat',0,1],['quiet',0,0],['w chat',1,0]])
  assert.equal(marks(q.$('list'))[0].at['aria-label'],'A chat writes now')
})
test('the motion can be stopped and started again from the bar of every page, and is not offered when no chat writes',async()=>{
  const p=await page(some(),{hash:''}),still=()=>p.$('edCounts').querySelector('.still')
  assert.equal(still().textContent,'Pause motion')
  still().onclick();assert.equal(p.root.dataset.still,'');assert.equal(still().textContent,'Play motion')
  still().onclick();assert.equal(p.root.dataset.still,undefined);assert.equal(still().textContent,'Pause motion')
  assert.equal((await page([plan('quiet')],{hash:''})).$('edCounts').querySelector('.still'),null)
})
test('a step on Now carries its whole title, since a long one is cut to one line',async()=>{
  const long='count the orders of every shop '.repeat(5).trim(),row=plan('long',chat('l'))
  row.items=[{g:'due',title:long,id:'1',m:'hold',day:'1970-01-01',hold:'a day',key:1}]
  assert.equal((await page([row],{hash:''})).$('groups').querySelector('.step').title,long)
})
