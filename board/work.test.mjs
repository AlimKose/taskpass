import test from 'node:test'
import assert from 'node:assert/strict'
import { page } from './testpage.mjs'

const plan=(name,more={})=>({id:'plan:'+name,project:'shop',dir:'C:/shop',file:name+'.md',title:name,at:1,chats:[],pending:true,prompt:'long',...more})
const some=()=>[plan('red',{question:'go?'}),plan('green',{recent:true}),plan('grey',{project:'other'})]

test('the shared menu names Taskpass beside the decorative logo and keeps Work selected',async()=>{
  const p=await page(some()),menu=p.$('menubar'),brand=menu.querySelector('h1')
  assert.equal(brand?.textContent,'Taskpass')
  assert.equal(brand.querySelector('.logo').getAttribute('aria-hidden'),'true')
  assert.equal(menu.querySelector('[aria-current]'),p.$('toWork'))
})
test('the page has its filters, tabs and pinned projects in one tool bar, and no radar',async()=>{
  const p=await page(some()),head=p.$('workHead')
  for(const id of ['find','project','filter','clear','pinProject','shortcuts','tabs'])assert.ok(head.contains(p.$(id)),id)
  assert.equal(p.$('radar'),null)
})
test('a search and the two filters stay in the tab the person chose',async()=>{
  const p=await page(some())
  assert.equal(p.chosen(),'My work')
  p.tab('Needs me').onclick()
  for(const [id,value,event] of [['find','red'],['project','shop','onchange'],['filter','','onchange']]){
    p.type(id,value,event)
    assert.equal(p.chosen(),'Needs me',id)
    assert.equal(p.rows().length,1,id)
  }
})
test('with no hit in the tab the page offers the hits of All in one press',async()=>{
  const p=await page(some())
  p.type('find','grey')
  assert.equal(p.chosen(),'My work')
  assert.equal(p.rows().length,0)
  const more=p.$('list').querySelector('button')
  assert.equal(more.textContent,'Show 1 in All')
  more.onclick()
  assert.equal(p.chosen(),'All')
  assert.equal(p.rows().length,1)
  p.type('find','nowhere')
  assert.equal(p.$('list').querySelector('button'),null)
})
test('the short and the long text to copy have names of their own',async()=>{
  const p=await page(some())
  const copies=root=>root.querySelectorAll('button').map(b=>b.textContent).filter(t=>/^Copy (?!URL)/.test(t))
  assert.deepEqual(copies(p.rows()[0]),['Copy line'])
  p.rows()[0].querySelector('.pick').onclick()
  assert.deepEqual(copies(p.$('detail')),['Copy full prompt'])
})
test('the details show what waits before the note, and go on in a terminal by the main button, or open the plan when a chat has it',async()=>{
  const plan=more=>({id:'plan:a',project:'shop',dir:'C:/shop',file:'a.md',title:'a',at:1,chats:[],pending:true,prompt:'x',code:'vscode://file/x',question:'which?',next:'go',left:'half',...more})
  const of=async more=>{const p=await page([plan(more)]);p.rows()[0].querySelector('.pick').onclick();return p.$('detail')}
  const d=await of()
  assert.deepEqual(d.querySelectorAll('h3').map(h=>h.textContent),['Open question','Next step','Last handoff','Private note','PowerShell · read-only'])
  assert.deepEqual(d.querySelectorAll('.primary').map(b=>b.textContent),['Continue in terminal'])
  assert.deepEqual((await of({open:true})).querySelectorAll('.primary').map(b=>b.textContent),['Open in VS Code'])
})
test('a note typed in the details reaches the row and does not build the table again',async()=>{
  const p=await page(some()),before=p.rows()
  before[0].querySelector('.pick').onclick()
  for(const text of ['a','ab','abc'])p.type('note',text)
  assert.ok(p.rows().every((r,i)=>r===before[i]))
  assert.equal(before[0].querySelector('.inline-note').value,'abc')
  assert.equal(p.tab('Notes').textContent,'Notes1')
})
