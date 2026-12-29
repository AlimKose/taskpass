// The Plans page: the tree of the plans at the left, the chosen plan with its open steps at the right
import test from 'node:test'
import assert from 'node:assert/strict'
import { page } from './testpage.mjs'
import { pageOf } from './personal.mjs'

const NOON=Date.parse('2026-12-28T12:00:00'),DAY=86400000
const plan=(name,more={})=>({id:'plan:'+name,project:'shop',dir:'C:/shop',file:name+'.md',title:'About '+name,at:NOON-DAY,chats:[],pending:true,prompt:'x',code:'vscode://file/x',boxes:{open:1,total:3,steps:[1,3],findings:[0,0],modes:{do:1,tell:0,ask:0,hold:0}},items:[{g:'free',title:'go on',m:'do',key:1}],...more})
const node=(name,parent,more={})=>({id:'plan:'+name+'.md',kind:'plan',parent,file:name+'.md',row:'plan:'+name,code:'x',name,tone:'open',state:'open',done:0,total:1,...more})
const maps=[{project:'shop',older:0,unplaced:0,nodes:[{id:'root',kind:'root',label:'s0',name:'shop'},
  {id:'branch:sr',kind:'branch',parent:'root',label:'sr',name:'repricer'},node('s1','branch:sr'),node('s2','plan:s1.md'),
  {id:'branch:sk',kind:'branch',parent:'root',label:'sk',name:'catalog'},node('gone','branch:sk',{tone:'done'})]}]
const some=()=>[
  plan('s1',{items:[{g:'word',title:'which colour?',ask:true},{g:'free',title:'paint it',id:'2',full:'Twice.',check:'it is dry',m:'do',key:2,step:true},{g:'hold',title:'sell it',id:'3',m:'hold',hold:'a key',key:3},{g:'word',title:'ship it',m:'hold',live:true,hold:'a yes to prod',key:4},{g:'free',title:'a gap',id:'F1',m:'do',key:5,finding:true}]}),
  plan('s2',{items:[{g:'due',title:'count it',m:'hold',day:'2026-12-26',hold:'from 2026-12-26',key:6}]}),
  plan('loose',{at:NOON,chats:[{id:'c',name:'blue whale',at:1,open:true,busy:true}],open:true}),
  plan('old',{at:NOON-31*DAY}),
  plan('other',{project:'farm',at:NOON-3*DAY})
]
const open=(rows=some(),more={})=>page(rows,{now:NOON,hash:'#plans',maps,...more})
const tree=p=>p.$('edTree').querySelectorAll('.node')
const names=p=>tree(p).map(n=>n.at['aria-level']+' '+n.querySelector('.name').textContent)
const press=(p,name)=>tree(p).find(n=>n.querySelector('.name').textContent===name).onclick({target:{}})
const only=(p,name)=>p.$('edOnly').kids.find(b=>b.textContent.startsWith(name))
const steps=p=>p.$('edPlan').querySelectorAll('.line')

test('the address #plans names the page, and both looks have a way to the other one',async()=>{
  assert.equal(pageOf('#plans'),'plans')
  const p=await open()
  assert.equal(p.root.dataset.page,'plans')
  assert.equal(p.$('toPlans').at.href,'#plans')
  assert.ok(p.$('plans').querySelectorAll('a').some(a=>a.at.href==='#'&&/Old look/.test(a.textContent)))
})
test('the tree has project, branch, plan and the plan under it, and only where something is open',async()=>{
  const p=await open()
  assert.deepEqual(names(p),['1 shop','2 repricer','2 loose','2 Older','1 farm'])
  press(p,'repricer');assert.deepEqual(names(p).slice(0,3),['1 shop','2 repricer','3 s1'])
  press(p,'s1');assert.deepEqual(names(p).slice(0,4),['1 shop','2 repricer','3 s1','4 s2'])
  assert.ok(!names(p).some(n=>/catalog|gone/.test(n)))
})
test('a press on a project folds it and leaves the chosen plan, one on a plan chooses it',async()=>{
  const p=await open(),title=()=>p.$('edPlan').querySelector('h1').textContent
  const was=title()
  press(p,'shop');assert.deepEqual(names(p),['1 shop','1 farm']);assert.equal(title(),was)
  press(p,'farm');press(p,'other');assert.equal(title(),'About other')
  assert.deepEqual(tree(p).filter(n=>n.at['aria-selected']==='true').map(n=>n.querySelector('.name').textContent),['other'])
})
test('a plan of no map stands under its project, one not touched for 30 days or put away under Older',async()=>{
  const p=await open()
  press(p,'Older');assert.deepEqual(names(p).slice(3,5),['2 Older','3 old'])
})
test('a filter keeps the plans that fit with the way to them, all open, and shows the first one with its step',async()=>{
  const p=await open()
  assert.deepEqual(p.$('edOnly').kids.map(b=>b.textContent),['All5','Waits for you1','Due1','Running1'])
  only(p,'Waits').onclick();assert.deepEqual(names(p),['1 shop','2 repricer','3 s1'])
  only(p,'Due').onclick();assert.deepEqual(names(p),['1 shop','2 repricer','3 s1','4 s2'])
  assert.equal(p.$('edPlan').querySelector('h1').textContent,'About s2')
  assert.equal(steps(p).find(l=>l.at['aria-expanded']==='true').querySelector('.said').textContent,'count it')
  only(p,'Running').onclick();assert.deepEqual(names(p),['1 shop','2 loose'])
  only(p,'All').onclick();assert.equal(names(p).at(-1),'1 farm')
})
test('the search reads names, titles, chats and steps, and says when nothing fits',async()=>{
  const p=await open()
  p.type('edFind','BLUE whale');assert.deepEqual(names(p),['1 shop','2 loose'])
  p.type('edFind','count it');assert.deepEqual(names(p).at(-1),'4 s2')
  p.type('edFind','nowhere');assert.match(p.$('edTree').textContent,/No plan/)
})
test('the plan shows its question first, then its steps, its findings and how many are done',async()=>{
  const p=await open()
  press(p,'repricer');press(p,'s1')
  const text=p.$('edPlan').textContent
  assert.match(p.$('edPlan').querySelector('.question').textContent,/which colour\?/)
  assert.deepEqual(steps(p).map(l=>l.querySelector('.said').textContent),['paint it','sell it','ship it','a gap'])
  assert.deepEqual(steps(p).map(l=>l.querySelector('.state').textContent),['Next','On hold','Prod','Do'])
  assert.deepEqual(p.$('edPlan').querySelectorAll('h2').map(h=>h.textContent),['Open steps3','Findings1'])
  assert.match(text,/2 done/)
  assert.doesNotMatch(text,/Twice/)
})
test('a step opens in place and closes again, and one waiting for prod has no mode to press',async()=>{
  const p=await open()
  press(p,'repricer');press(p,'s1')
  steps(p)[0].onclick();assert.match(p.$('edPlan').querySelector('.more').textContent,/Twice\..*it is dry/)
  assert.deepEqual(p.$('edPlan').querySelectorAll('.set button').map(b=>[b.textContent,b.at['aria-pressed']]),[['Do','true'],['Tell','false'],['Ask','false']])
  steps(p)[2].onclick();assert.equal(p.$('edPlan').querySelectorAll('.more').length,1)
  assert.equal(p.$('edPlan').querySelectorAll('.set').length,0)
  steps(p)[2].onclick();assert.equal(p.$('edPlan').querySelectorAll('.more').length,0)
})
test('a long step that is cut in the list has its text once when it is open, and the words of a handoff stand apart from the steps',async()=>{
  const long='word '.repeat(40).trim(),p=await open([plan('one',{items:[{g:'free',title:'word word…',full:long,m:'do',key:1},{g:'word',title:'deploy it',live:true,step:true}]})],{maps:[]})
  assert.deepEqual(p.$('edPlan').querySelectorAll('h2').map(h=>h.textContent),['Next step by the last handoff1','Open steps1'])
  steps(p)[1].onclick()
  assert.equal(p.$('edPlan').textContent.split(long).length,2);assert.doesNotMatch(p.$('edPlan').textContent,/word…/)
})
test('a name in the tree goes without its date',async()=>{
  assert.deepEqual(names(await open([plan('fees-2026-10-22')],{maps:[]})),['1 shop','2 fees'])
})
test('a press on Ask writes the mode of that step, and the step stays open',async()=>{
  const sent=[]
  const p=await open(some(),{call(msg){sent.push(msg);return {key:9,row:{boxes:some()[0].boxes,items:[{g:'word',title:'paint it',id:'2',m:'ask',mode:'ask',key:9}]}}}})
  press(p,'repricer');press(p,'s1');steps(p)[0].onclick()
  await p.$('edPlan').querySelectorAll('.set button')[2].onclick()
  assert.deepEqual(sent.map(({action,file,step,mode})=>({action,file,step,mode})),[{action:'mode',file:'s1.md',step:2,mode:'ask'}])
  assert.equal(steps(p)[0].querySelector('.state').textContent,'Ask')
  assert.equal(p.$('edPlan').querySelectorAll('.set button')[2].at['aria-pressed'],'true')
})
test('a plan has the buttons it can do, and none to start it while a chat has it open',async()=>{
  const p=await open(),buttons=()=>p.$('edPlan').querySelector('.actions').kids.map(b=>b.textContent)
  press(p,'farm');press(p,'other');assert.deepEqual(buttons(),['Continue in terminal','Open plan','Copy line','Details'])
  press(p,'loose');assert.deepEqual(buttons(),['Open plan','Copy line','Details'])
})
test('with no open plan the page says so',async()=>{
  const p=await open([],{maps:[]})
  assert.match(p.$('edPlan').textContent,/No plan/)
})
test('the arrow keys walk the tree and fold it',async()=>{
  const p=await open(),key=k=>p.$('edTree').onkeydown({key:k,preventDefault(){}}),at=()=>tree(p).find(n=>n.tabIndex===0).querySelector('.name').textContent
  press(p,'shop');press(p,'shop');assert.equal(at(),'shop')
  key('ArrowDown');assert.equal(at(),'repricer')
  key('ArrowRight');assert.equal(names(p)[2],'3 s1');assert.equal(at(),'repricer')
  key('ArrowRight');assert.equal(at(),'s1')
  key('ArrowLeft');assert.equal(at(),'repricer')
  key('ArrowLeft');assert.equal(names(p)[2],'2 loose')
  key('End');assert.equal(at(),'farm');key('Home');assert.equal(at(),'shop')
})
