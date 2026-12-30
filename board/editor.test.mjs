// The plan dialog and its entry points on Now and Work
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
const TEXT='# About s1\n- [x] 1. a\n  of old\n- [ ] 2. paint it\n  and once more\n- [ ] 3. sell it\n- [ ] 4. ship it\n\n## Findings\n- [ ] F1 a gap <b>\n\n## HANDOFF 2026-12-28T09:00Z\nWhere: here\nNext: 2. paint it\nPitfall: -\nOpen question: which colour?\n'
const OPEN=[{line:4,end:5,key:2},{line:6,end:6,key:3},{line:7,end:7,key:4},{line:10,end:10,key:5}]
const texts=msg=>msg.file==='s1.md'?{text:TEXT,open:OPEN,ask:{line:16,title:'which colour?'}}:{text:'# '+msg.file+'\r\n\r\n- [ ] go on',open:[{line:3,end:3,key:1}]}
const open=(rows=some(),more={})=>page(rows,{now:NOON,hash:'#plans',maps,...more})
// with a helper that gives the texts
const live=(rows,more={})=>open(rows,{call:texts,...more})
async function until(fits,what){for(let i=0;i<200;i++){if(fits())return;await new Promise(ok=>setTimeout(ok,5))}assert.fail('never: '+what)}
const nodes=p=>p.$('edTree').querySelectorAll('.node')
const nameOf=n=>n.querySelector('.name').textContent
const names=p=>nodes(p).map(n=>n.at['aria-level']+' '+nameOf(n))
const press=(p,name)=>nodes(p).find(n=>nameOf(n)===name).onclick()
const list=(p,g)=>p.$('edLists').querySelectorAll('.list').find(l=>l.dataset.list===g)
const tasks=box=>box.querySelectorAll('.task').map(b=>b.querySelector('.name').textContent)
const title=p=>p.$('edStep').querySelector('h2')?.textContent
const lines=p=>p.$('edText').querySelectorAll('.ln')
const on=p=>lines(p).filter(l=>l.className.split(' ').includes('on')).map(l=>l.dataset.n)
const chosen=p=>nodes(p).filter(n=>n.at['aria-selected']==='true').map(nameOf)
async function s1(p){press(p,'repricer');press(p,'s1');await until(()=>lines(p).length===17,'the text of s1')}
const pressLine=(p,n)=>p.$('edText').onclick({target:lines(p)[n-1]})

test('one menu bar stands at the top of every page and leads to each, the page that shows is marked',async()=>{
  assert.equal(pageOf('#plans'),'now')
  for(const [hash,id] of [['','toNow'],['#plans','toNow'],['#hours','toHours'],['#work','toWork'],['#map','toMap']]){
    const p=await open(some(),{hash}),bar=p.$('menubar'),links=bar.querySelectorAll('a')
    assert.deepEqual(links.map(a=>[a.at.href,a.textContent]),[['#','Now'],['#work','Work'],['#map','Plan map'],['#hours','Hours']])
    assert.deepEqual(links.filter(a=>a.at['aria-current']).map(a=>a.id),[id],hash)
    for(const button of ['export','csv','import'])assert.ok(bar.contains(p.$(button)),button)
    // the pages are named once
    assert.equal(p.$('plans').querySelector('.left').querySelectorAll('a').length,0)
    for(const name of ['now','plans','home','workPage','tree'])assert.ok(!p.$(name).contains(bar)&&!p.$(name).contains(p.$('edBar')),name)
  }
})
test('the old Plans bookmark opens a dialog over Now and closes without a separate page',async()=>{
  const p=await live()
  assert.equal(p.$('plans').tagName,'dialog')
  assert.equal(p.$('plans').open,true)
  assert.equal(p.root.dataset.page,'now')
  p.$('edClose').click()
  assert.equal(p.$('plans').open,false)
  assert.ok(!p.location.hash)
})
test('Work opens the requested file once and keeps its search, tab and page when closed',async()=>{
  const calls=[],p=await live(undefined,{hash:'#work',call:msg=>{calls.push(msg);return texts(msg)}})
  assert.equal(p.$('plans').open,false)
  assert.deepEqual(calls,[])
  p.tab('All').onclick();p.type('find','s1.md')
  const file=p.rows()[0].querySelector('.file')
  assert.equal(file.tagName,'button')
  file.click()
  await until(()=>lines(p).length===17,'the Work plan')
  assert.equal(p.$('plans').open,true)
  assert.deepEqual(chosen(p),['s1'])
  assert.deepEqual(calls,[{action:'text',project:'shop',file:'s1.md'}])
  p.$('edClose').click()
  assert.equal(p.$('find').value,'s1.md')
  assert.equal(p.chosen(),'All')
  assert.equal(p.location.hash,'#work')
  assert.equal(p.rows()[0].querySelector('.file'),file)
})
test('Work can read a finished plan outside the tree and offers no file button for an unlinked chat',async()=>{
  const p=await live([plan('finished',{pending:false,items:[]}),{id:'chat:x',title:'unlinked',project:'shop',chats:[]}],{hash:'#work',maps:[]})
  const files=p.rows().flatMap(r=>r.querySelectorAll('button.file'))
  assert.equal(files.length,1)
  files[0].click()
  await until(()=>lines(p)[0]?.textContent==='# finished.md','finished file')
  assert.equal(p.$('edTabs').querySelector('button').textContent,'finished.md')
  assert.deepEqual(chosen(p),[])
})
test('Now opens the actual selected step, not the first question, and keeps the view',async()=>{
  const p=await live(undefined,{hash:''})
  p.type('nowFind','paint it')
  p.$('step').querySelector('.viewPlan').click()
  await until(()=>lines(p).length===17,'the Now plan')
  assert.deepEqual(on(p),['4','5'])
  assert.equal(title(p),'paint it')
  assert.equal(p.$('plans').open,true)
  assert.equal(p.$('edStep').hidden,false)
  assert.equal(p.$('edStep').querySelector('.actions a').textContent,'Open in VS Code')
  p.$('edClose').click()
  assert.equal(p.$('nowFind').value,'paint it')
  assert.equal(p.$('step').querySelector('h2').textContent,'paint it')
})
test('a mode changed in the plan updates Now and reopening picks the new key',async()=>{
  const sent=[],p=await live(undefined,{hash:'',call:msg=>{
    if(msg.action==='text')return sent.length?{text:TEXT,open:[{line:4,end:5,key:9}]}:texts(msg)
    sent.push(msg)
    return {key:9,row:{boxes:some()[0].boxes,items:[{g:'word',title:'paint it',id:'2',m:'ask',mode:'ask',key:9}]}}
  }})
  p.type('nowFind','paint it')
  p.$('step').querySelector('.viewPlan').click()
  await until(()=>lines(p).length===17,'the plan')
  await p.$('edStep').querySelector('.set .ask').onclick()
  p.$('edClose').click()
  assert.equal(p.$('step').querySelector('.set .ask').at['aria-pressed'],'true')
  p.$('step').querySelector('.viewPlan').click()
  await until(()=>on(p).length===2,'the updated mark')
  assert.equal(p.$('edStep').querySelector('.set .ask').at['aria-pressed'],'true')
  assert.deepEqual(sent,[{action:'mode',project:'shop',file:'s1.md',step:2,mode:'ask'}])
})
test('the plan map can still use the project of the chosen plan when leaving the dialog',async()=>{
  const p=await open(),go=hash=>{p.location.hash=hash;p.turn()}
  assert.equal(p.$('tree').tagName,'main')
  assert.equal(p.$('tree').querySelectorAll('.theme').length+p.$('tree').querySelectorAll('.close').length,0)
  press(p,'farm');press(p,'other');press(p,'repricer');press(p,'s1')
  go('#map');assert.equal(p.root.dataset.page,'map');assert.equal(p.location.hash,'#map=shop');assert.equal(p.$('mapProject').value,'shop')
  assert.equal(p.$('plans').open,false)
  go('#plans');assert.equal(p.root.dataset.page,'now');assert.equal(p.$('plans').open,true)
  assert.equal((await open(some(),{maps:[]})).$('toMap').hidden,true)
})
test('the plan map keeps its project when one comes back to it, and an address names another',async()=>{
  const two=[...maps,{...maps[0],project:'farm'}],p=await page(some(),{now:NOON,maps:two,hash:'#map=farm'}),go=hash=>{p.location.hash=hash;p.turn()}
  assert.equal(p.$('mapProject').value,'farm')
  go('#work');go('#map');assert.equal(p.location.hash,'#map=farm')
  p.$('project').value='shop';go('#map');assert.equal(p.location.hash,'#map=farm','a press on the page that shows')
  go('#work');go('#map');assert.equal(p.location.hash,'#map=shop')
  go('#map=farm');assert.equal(p.$('mapProject').value,'farm')
})
test('Plans opens on the tree alone and the step lists can give the space back without losing the plan',async()=>{
  const p=await open()
  assert.equal(p.$('edLists').hidden,true)
  assert.equal(p.$('edTree').hidden,false)
  const toggle=p.$('edListsToggle')
  toggle.onclick()
  assert.equal(p.$('edTree').hidden,true)
  assert.equal(p.$('edLists').hidden,false)
  list(p,'word').querySelector('.task').onclick()
  assert.equal(p.$('edStep').hidden,false)
  toggle.onclick()
  assert.equal(p.$('edLists').hidden,true)
  assert.deepEqual(chosen(p),['s1'])
  assert.equal(title(p),'which colour?')
})
test('step details open on a step and close without changing the selection or reading the plan again',async()=>{
  const calls=[],p=await live(undefined,{call:msg=>{calls.push(msg.action);return texts(msg)}})
  await s1(p)
  const toggle=p.$('edStepToggle')
  assert.equal(p.$('edStep').hidden,true)
  assert.equal(toggle.at['aria-expanded'],'false')
  pressLine(p,1);assert.equal(p.$('edStep').hidden,true)
  pressLine(p,4);assert.equal(p.$('edStep').hidden,false)
  assert.equal(toggle.at['aria-expanded'],'true')
  assert.equal(title(p),'paint it')
  toggle.onclick();assert.equal(p.$('edStep').hidden,true)
  assert.deepEqual(on(p),['4','5'])
  toggle.onclick();assert.equal(title(p),'paint it')
  assert.deepEqual(calls,['text','text'])
})
test('the optional step lists keep their counts and fold state',async()=>{
  const p=await open([...some(),plan('soon',{items:[{g:'next',title:'look again',m:'hold',day:'2026-12-30',key:9},{g:'next',title:'much later',m:'hold',day:'2027-02-01',key:8}]})])
  p.$('edListsToggle').onclick()
  assert.deepEqual(p.$('edLists').querySelectorAll('.list').map(l=>l.dataset.list),['due','word','next'])
  assert.deepEqual(tasks(list(p,'due')),['count it'])
  assert.deepEqual(tasks(list(p,'word')),['which colour?','ship it'])
  assert.deepEqual(tasks(list(p,'next')),[])
  const fold=()=>list(p,'next').querySelector('.fold')
  assert.equal(fold().at['aria-expanded'],'false')
  fold().onclick();assert.equal(fold().at['aria-expanded'],'true');assert.deepEqual(tasks(list(p,'next')),['look again','much later'])
})
test('a list shows its first rows, what came last first, and all of them on a press, with a way back',async()=>{
  const due=Array.from({length:5},(_,i)=>plan('d'+i,{items:[{g:'due',title:'due '+i,m:'hold',day:'2026-12-2'+i,key:i}]})),p=await open(due,{maps:[]})
  p.$('edListsToggle').onclick()
  assert.deepEqual(tasks(list(p,'due')),['due 4','due 3','due 2'])
  const all=list(p,'due').querySelector('.all');assert.match(all.textContent,/3 of 5/)
  all.onclick();assert.equal(tasks(p.$('edLists')).length,5);assert.equal(p.$('edTree').hidden,true)
  p.type('edFind','due 1');assert.deepEqual(tasks(p.$('edLists')),['due 1'])
  p.$('edLists').querySelector('.back').onclick()
  assert.equal(p.$('edTree').hidden,false);assert.equal(p.$('edFind').value,'')
})
test('what waits is in the order pinned plans, questions, newest, and nothing of a plan put away stands in a list',async()=>{
  const word=(n,more={})=>plan(n,{items:[{g:'word',title:'say '+n,m:'ask',mode:'ask',key:1,...more}]})
  const p=await open([word('a'),{...word('b'),at:NOON},{...word('q',{ask:true}),at:NOON-9*DAY}],{maps:[]}),row=n=>p.rows().find(r=>r.textContent.includes(n+'.md'))
  p.$('edListsToggle').onclick()
  assert.deepEqual(tasks(list(p,'word')),['say q','say b','say a'])
  row('a').querySelector('.star').onclick();p.turn();assert.deepEqual(tasks(list(p,'word')),['say a','say q','say b'])
  const status=row('b').querySelector('select');status.value='On hold';status.onchange();p.turn();assert.deepEqual(tasks(list(p,'word')),['say a','say q'])
})
test('a press on a row of a list chooses its plan and its step, and marks the row',async()=>{
  const p=await live()
  p.$('edListsToggle').onclick()
  list(p,'due').querySelector('.task').onclick()
  assert.equal(title(p),'count it')
  assert.equal(list(p,'due').querySelector('.task').at['aria-pressed'],'true')
  assert.match(p.$('edStep').textContent,/Overdue 26 Dec/)
  p.$('edListsToggle').onclick();assert.deepEqual(chosen(p),['s2'])
})
test('the tree has project, branch, plan and the plan under it, and only where something is open',async()=>{
  const p=await open()
  assert.deepEqual(names(p),['1 shop','2 repricer','2 loose','2 Older','1 farm'])
  press(p,'repricer');assert.deepEqual(names(p).slice(0,3),['1 shop','2 repricer','3 s1'])
  press(p,'s1');assert.deepEqual(names(p).slice(0,4),['1 shop','2 repricer','3 s1','4 s2'])
  assert.ok(!names(p).some(n=>/catalog|gone/.test(n)))
})
test('a press on a project folds it and leaves the chosen plan, one on a plan chooses it',async()=>{
  const p=await open()
  assert.equal(p.$('edStep').querySelector('.way').textContent,'shop / loose.md')
  press(p,'shop');assert.deepEqual(names(p),['1 shop','1 farm']);assert.match(p.$('edStep').textContent,/loose\.md/)
  press(p,'farm');press(p,'other');assert.equal(p.$('edStep').querySelector('.way').textContent,'farm / other.md')
  assert.deepEqual(chosen(p),['other'])
})
test('a plan of no map stands under its project, one not touched for 30 days or put away under Older',async()=>{
  const p=await open()
  press(p,'Older');assert.deepEqual(names(p).slice(3,5),['2 Older','3 old'])
})
test('the search reads names, titles, chats and steps, in the lists too, and says when nothing fits',async()=>{
  const p=await open()
  p.type('edFind','BLUE whale');assert.deepEqual(names(p),['1 shop','2 loose'])
  p.type('edFind','count it');assert.deepEqual(names(p).at(-1),'4 s2')
  p.$('edListsToggle').onclick();assert.deepEqual(tasks(list(p,'due')),['count it']);assert.deepEqual(tasks(list(p,'word')),[])
  p.$('edListsToggle').onclick()
  p.type('edFind','nowhere');assert.match(p.$('edTree').textContent,/No plan/)
  p.$('edFind').onkeydown({key:'Escape',preventDefault(){}});assert.equal(names(p).length,5)
})
test('a name in the tree goes without its date',async()=>{
  assert.deepEqual(names(await open([plan('fees-2026-10-22')],{maps:[]})),['1 shop','2 fees'])
})
test('the arrow keys walk the tree and fold it',async()=>{
  const p=await open(),key=k=>p.$('edTree').onkeydown({key:k,preventDefault(){}}),at=()=>nameOf(nodes(p).find(n=>n.tabIndex===0))
  press(p,'shop');press(p,'shop');assert.equal(at(),'shop')
  key('ArrowDown');assert.equal(at(),'repricer')
  key('ArrowRight');assert.equal(names(p)[2],'3 s1');assert.equal(at(),'repricer')
  key('ArrowRight');assert.equal(at(),'s1')
  key('ArrowLeft');assert.equal(at(),'repricer')
  key('ArrowLeft');assert.equal(names(p)[2],'2 loose')
  key('End');assert.equal(at(),'farm');key('Home');assert.equal(at(),'shop')
})
test('the plan stands as its own text, each line with its number, a done step dim',async()=>{
  const p=await live();await s1(p)
  assert.deepEqual(lines(p).map(l=>l.textContent),TEXT.split('\n'))
  assert.deepEqual(lines(p).map(l=>l.dataset.n),TEXT.split('\n').map((_,i)=>String(i+1)))
  assert.deepEqual(lines(p).filter(l=>/\bdone\b/.test(l.className)).map(l=>l.dataset.n),['2','3'])
  press(p,'loose');await until(()=>lines(p)[0]?.textContent==='# loose.md','the other text');assert.equal(lines(p).length,3)
})
test('a press on a line picks its step, its wrapped line too, and a step picks its lines',async()=>{
  const p=await live();await s1(p)
  assert.equal(title(p),'which colour?');assert.deepEqual(on(p),['16'])
  pressLine(p,5);assert.equal(title(p),'paint it');assert.deepEqual(on(p),['4','5'])
  pressLine(p,10);assert.equal(title(p),'a gap');assert.deepEqual(on(p),['10'])
  pressLine(p,1);assert.equal(title(p),'a gap')
  p.$('edListsToggle').onclick()
  list(p,'word').querySelectorAll('.task')[1].onclick();assert.equal(title(p),'ship it');assert.deepEqual(on(p),['7'])
  p.$('edStep').querySelector('.before').onclick();assert.equal(title(p),'sell it');assert.deepEqual(on(p),['6'])
})
test('an answer that comes after another plan was chosen is dropped',async()=>{
  let give
  const p=await live(some(),{call:msg=>msg.file==='s1.md'?new Promise(ok=>{give=()=>ok(texts(msg))}):texts(msg)})
  press(p,'repricer');press(p,'s1');await until(()=>give,'the question for s1')
  press(p,'loose');await until(()=>lines(p)[0]?.textContent==='# loose.md','the text of loose')
  give();await new Promise(ok=>setTimeout(ok,20));assert.equal(lines(p)[0].textContent,'# loose.md')
})
test('a step that is not in the text any more: the page says the plan changed',async()=>{
  const p=await live(some(),{call:msg=>({...texts(msg),open:OPEN.slice(1)})});await s1(p)
  assert.match(p.$('edNote').textContent,/changed.*Reload/);assert.equal(p.$('edNote').hidden,false)
  pressLine(p,6);assert.equal(title(p),'sell it')
  const q=await live();await s1(q);assert.equal(q.$('edNote').hidden,true)
})
test('the open question is marked in the text from a list and from its line, and a new one is not taken for the old',async()=>{
  const p=await live();await s1(p);pressLine(p,4)
  p.$('edListsToggle').onclick()
  list(p,'word').querySelectorAll('.task')[0].onclick();assert.equal(title(p),'which colour?');assert.deepEqual(on(p),['16'])
  pressLine(p,4);pressLine(p,16);assert.equal(title(p),'which colour?');assert.deepEqual(on(p),['16'])
  assert.ok(lines(p)[15].className.split(' ').includes('todo'))
  assert.equal(p.$('edStep').querySelectorAll('.set').length,0)
  for(const ask of [{line:16,title:'which size?'},undefined]){
    const q=await live(some(),{call:msg=>({...texts(msg),ask})});await s1(q)
    assert.deepEqual(on(q),[]);assert.match(q.$('edNote').textContent,/changed.*Reload/)
    pressLine(q,4);pressLine(q,16);assert.equal(title(q),'paint it')
  }
})
test('a next step in words of its own is marked on the line of its handoff, a newer one is not taken for it, and one that is a step stays with its box',async()=>{
  const text='# n\n- [ ] 1. go on\n\n## HANDOFF 2026-12-28T09:00Z\nWhere: here\nNext: Ali says the word\nPitfall: -\nOpen question: -\n'
  const mine={g:'word',title:'Ali says the word',live:true,step:true},box={g:'free',title:'go on',id:'1',m:'do',key:1}
  const see=async(items,next)=>{const p=await live([plan('n',{items})],{maps:[],call:()=>({text,open:[{line:2,end:2,key:1}],...(next?{next}:{})})});await until(()=>lines(p).length===9,'the text');return p}
  const todo=(p,n)=>lines(p)[n-1].className.split(' ').includes('todo')
  const p=await see([mine,box],{line:6,title:'Ali says the word'})
  assert.equal(title(p),'Ali says the word');assert.deepEqual(on(p),['6']);assert.ok(todo(p,6));assert.equal(p.$('edNote').hidden,true)
  pressLine(p,2);assert.deepEqual(on(p),['2']);pressLine(p,6);assert.equal(title(p),'Ali says the word');assert.deepEqual(on(p),['6'])
  for(const next of [{line:6,title:'another'},undefined]){
    const q=await see([mine,box],next);assert.deepEqual(on(q),[]);assert.ok(!todo(q,6));assert.match(q.$('edNote').textContent,/changed.*Reload/)
  }
  // the next step is the box itself, or a box of two alike, which has no key: no line of the handoff is one to press, and nothing changed
  for(const same of [{...box,step:true},{g:'free',title:'go on',m:'do',step:true}]){
    const q=await see([same],{line:6,title:'go on'});assert.ok(!todo(q,6));assert.equal(q.$('edNote').hidden,true)
  }
})
test('with no helper the open steps stand as a list, with the reason, and Retry asks again',async()=>{
  let down=true
  const p=await live(some(),{call(msg){if(down)throw Error('503');return texts(msg)}})
  press(p,'repricer');press(p,'s1')
  await until(()=>/could not be read/.test(p.$('edNote').textContent),'the reason')
  const steps=p.$('edText').querySelectorAll('.task')
  assert.deepEqual(steps.map(b=>b.querySelector('.name').textContent),['which colour?','paint it','sell it','ship it','a gap'])
  steps[1].onclick();assert.equal(title(p),'paint it')
  down=false;p.$('edNote').querySelector('button').onclick();await until(()=>lines(p).length===17,'the text')
  assert.equal(p.$('edNote').hidden,true)
  const off=await open();await until(()=>/\/taskpass board/.test(off.$('edNote').textContent),'not connected')
})
test('the step has its text, what it waits for, when it is done and the next step of its plan',async()=>{
  const p=await live([plan('s1',{...some()[0],step:'2. paint it'})]);press(p,'s1');await until(()=>lines(p).length===17,'text')
  assert.match(p.$('edStep').textContent,/Waits for.*your answer.*Next step of the plan.*2\. paint it/)
  pressLine(p,4);assert.match(p.$('edStep').textContent,/Twice\..*Done when.*it is dry/);assert.doesNotMatch(p.$('edStep').textContent,/Next step of the plan/)
  assert.deepEqual(p.$('edStep').querySelectorAll('.set button').map(b=>[b.textContent,b.at['aria-pressed']]),[['Do','true'],['Tell','false'],['Ask','false']])
  pressLine(p,7);assert.equal(p.$('edStep').querySelectorAll('.set').length,0);assert.match(p.$('edStep').textContent,/a yes to prod/)
})
test('a long step that was cut has its text once',async()=>{
  const long='word '.repeat(40).trim(),p=await open([plan('one',{items:[{g:'free',title:'word word…',full:long,m:'do',key:1}]})],{maps:[]})
  assert.equal(p.$('edStep').textContent.split(long).length,2);assert.doesNotMatch(p.$('edStep').textContent,/word…/)
})
test('a press on Ask writes the mode of that step, reads the text again and keeps the step',async()=>{
  const sent=[]
  const p=await live(some(),{call(msg){sent.push(msg);return msg.action==='text'?(sent.some(m=>m.action==='mode')?{text:TEXT.replace('paint it','paint it [ask]'),open:[{line:4,end:5,key:9}]}:texts(msg)):{key:9,row:{boxes:some()[0].boxes,items:[{g:'word',title:'paint it',id:'2',m:'ask',mode:'ask',key:9}]}}}})
  await s1(p);pressLine(p,4)
  await p.$('edStep').querySelectorAll('.set button')[2].onclick()
  assert.deepEqual(sent.filter(m=>m.action==='mode').map(({file,step,mode})=>({file,step,mode})),[{file:'s1.md',step:2,mode:'ask'}])
  await until(()=>/\[ask\]/.test(lines(p)[3].textContent),'the new text')
  assert.equal(title(p),'paint it');assert.deepEqual(on(p),['4','5'])
  assert.equal(p.$('edStep').querySelectorAll('.set button')[2].at['aria-pressed'],'true')
  p.$('edListsToggle').onclick();assert.deepEqual(tasks(list(p,'word')),['paint it'])
})
test('a plan has the buttons it can do, and none to start it while a chat has it open',async()=>{
  const p=await open(),buttons=()=>p.$('edStep').querySelector('.actions').kids.map(b=>b.textContent)
  press(p,'farm');press(p,'other');assert.deepEqual(buttons(),['Continue in terminal','Open in VS Code','Copy line','Details'])
  press(p,'loose');assert.deepEqual(buttons(),['Open in VS Code','Copy line','Details'])
})
test('the last plans stand as tabs, each once, and a tab goes back to its plan',async()=>{
  const p=await open([...some(),...'abcdef'.split('').map(n=>plan(n))],{maps:[]}),tabs=()=>p.$('edTabs').kids.map(b=>b.textContent)
  assert.deepEqual(tabs(),['loose.md'])
  for(const n of 'abcdef')press(p,n)
  assert.deepEqual(tabs(),['f.md','e.md','d.md','c.md','b.md'])
  p.$('edTabs').kids[2].onclick();assert.deepEqual(tabs(),['f.md','e.md','d.md','c.md','b.md'])
  assert.deepEqual(chosen(p),['d']);assert.deepEqual(p.$('edTabs').kids.map(b=>b.at['aria-pressed']),['false','false','true','false','false'])
})
test('two plans of one name have their project on the tab',async()=>{
  const p=await open([plan('a'),plan('a',{id:'plan:farm-a',project:'farm'})],{maps:[]})
  press(p,'farm');for(const n of nodes(p).filter(n=>nameOf(n)==='a'))n.onclick()
  assert.deepEqual(p.$('edTabs').kids.map(b=>b.textContent).sort(),['farm / a.md','shop / a.md'])
})
test('the running strip opens plans and individual chats, including unlinked chats, and hides when idle',async()=>{
  const p=await open([...some(),{id:'chat:x',title:'free chat',project:'shop',dir:'C:/shop',at:NOON,chats:[{id:'x',name:'free chat',at:NOON,busy:true,open:true}]}])
  const run=p.$('edRun'),chats=run.querySelectorAll('.chat')
  assert.equal(run.querySelector('table'),null)
  assert.equal(run.hidden,false)
  assert.deepEqual(chats.map(c=>c.querySelector('.chatName').textContent),['free chat','blue whale'])
  assert.equal(chats[0].querySelector('.chatPlan'),null)
  press(p,'farm');chats[1].querySelector('.chatPlan').onclick();assert.deepEqual(chosen(p),['loose'])
  chats[0].querySelector('.chatName').onclick();assert.ok(p.$('panel').open);assert.match(p.$('detail').textContent,/free chat/)
  const none=await open([plan('a')],{maps:[]});assert.equal(none.$('edRun').hidden,true)
})
test('the bar below counts steps and chats and says whether the edits are saved',async()=>{
  const p=await live()
  assert.deepEqual(p.$('edBar').querySelectorAll('button').map(b=>b.textContent),['1 due','2 wait for you','Pause motion'])
  assert.match(p.$('edBar').textContent,/1 running/)
  assert.ok(p.$('edBar').contains(p.$('sync')));assert.match(p.$('sync').textContent,/Connected/)
  p.$('edListsToggle').click();assert.equal(p.$('edTree').hidden,true);assert.deepEqual(tasks(list(p,'word')),['which colour?','ship it'])
  assert.equal(p.$('edLists').hidden,false)
  p.$('edListsToggle').click();assert.equal(p.$('edTree').hidden,false)
})
test('the bar below is there on every page, and a press on a count shows that list on the first page',async()=>{
  const p=await open(some(),{hash:'#work'}),counts=()=>p.$('edBar').querySelectorAll('button').map(b=>b.textContent)
  assert.deepEqual(counts(),['1 due','2 wait for you','Pause motion'])
  p.$('edBar').querySelectorAll('button')[1].onclick();p.turn()
  assert.equal(p.root.dataset.page,'now')
  assert.deepEqual(p.$('groups').querySelectorAll('.name').map(n=>n.textContent),['which colour?','ship it'])
  p.tab('All').onclick()
  const state=p.rows().find(r=>r.textContent.includes('.task/s1.md')).querySelectorAll('select')[0]
  state.value='On hold';state.onchange();assert.deepEqual(counts(),['1 due','0 wait for you','Pause motion'])
})
test('with no open plan the page says so',async()=>{
  const p=await open([],{maps:[]})
  assert.match(p.$('edText').textContent,/No plan/)
  assert.equal(p.$('edStepToggle').disabled,true)
})
