// The first page: what is due, what waits for the person, what comes, and what runs
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { scan } from './scan.mjs'
import { tracker } from './tracker.mjs'
import { page } from './testpage.mjs'
import { wordsOf } from './steps.mjs'

const NOON=Date.parse('2026-12-28T12:00:00')
const block=(next,question='-')=>'\n## HANDOFF 2026-12-27T10:00Z · abc\nWhere: here\nNext: '+next+'\nPitfall: -\nOpen question: '+question+'\n'
function row(t,text,more={}){
  const base=fs.mkdtempSync(path.join(os.tmpdir(),'board-now-'))
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}))
  const task=path.join(base,'root','shop','.task')
  fs.mkdirSync(task,{recursive:true})
  for(const [f,s] of Object.entries({'a.md':text,...more}))fs.writeFileSync(path.join(task,f),s)
  return tracker(scan(path.join(base,'config'),path.join(base,'root')),{},NOON).rows.find(r=>r.file==='a.md')
}
const every=(t,text)=>row(t,text)?.items??[]
const items=(t,text)=>every(t,text).filter(i=>i.g!=='free')
const brief=list=>list.map(i=>[i.g,i.id,i.day])

test('a held step is due when its day came, coming when it did not, a decision when it waits for a yes, else on hold',t=>{
  assert.deepEqual(brief(items(t,'# a\n- [ ] 1. a\n- [ ] 2. b (on hold: from 2026-12-26)\n- [ ] 3. c (on hold: from 2026-12-28)\n- [ ] 4. d (on hold: from 2027-01-05)\n- [ ] 5. e (on hold: a yes to prod)\n- [ ] 6. f (on hold: after s4 F-1)\n\n## Findings\n- [ ] F1. g (on hold: a key)\n')),
    [['due','2','2026-12-26'],['due','3','2026-12-28'],['next','4','2027-01-05'],['word','5',undefined],['hold','6',undefined],['hold','F1',undefined]])
})
test('a day of today that is only named makes nothing due',t=>{
  assert.deepEqual(brief(items(t,'# a\n- [ ] 1. a (on hold: until a seller is live, 0 on 2026-12-28)\n')),[['hold','1',undefined]])
})
test('an open question is a decision, and a next step with a day is due or coming',t=>{
  const of=(next,question,more='')=>brief(items(t,'# a\n- [ ] 1. a\n'+more+block(next,question)))
  assert.deepEqual(of('go','which colour?'),[['word',undefined,undefined]])
  assert.deepEqual(of('after 2026-12-26 measure'),[['due',undefined,'2026-12-26']])
  assert.deepEqual(of('after 2027-01-03 measure','which colour?'),[['word',undefined,undefined],['next',undefined,'2027-01-03']])
  assert.deepEqual(of('deploy it'),[['word',undefined,undefined]])
  assert.deepEqual(of('go on'),[])
})
test('what the next step and a held step both say stands once',t=>{
  const of=(next,hold)=>brief(items(t,'# a\n- [ ] 1. a\n- [ ] 2. b (on hold: '+hold+')\n'+block(next)))
  assert.deepEqual(of('from 2027-01-05 measure','from 2027-01-05'),[['next','2','2027-01-05']])
  assert.deepEqual(of('deploy it','a yes to prod'),[['word','2',undefined]])
})
test('a step marked [ask] is a decision with no hold too, unless it waits for another step; a day goes first, and the mark leaves its name',t=>{
  const list=items(t,'# a\n- [ ] 1. a [ask]\n- [ ] 2. b [ask] (on hold: the word of the person)\n- [ ] 3. c [ask] (on hold: after s4 F-1)\n- [ ] 4. d [tell] (on hold: from 2027-01-05)\n- [ ] 5. e [ask] (on hold: from 2026-12-26)\n- [ ] 6. f\n- [ ] 7. g\n  - [ ] 7a. h [ask]\n')
  assert.deepEqual(list.map(i=>[i.g,i.id,i.title,i.mode]),[['word','1','a','ask'],['word','2','b','ask'],['hold','3','c','ask'],['next','4','d','tell'],['due','5','e','ask'],['word','7','g','ask']])
})
test('every open step is in the list of its mode once, and a free one says so',t=>{
  const list=every(t,'# a\n- [ ] 1. a\n- [ ] 2. b [tell]\n- [ ] 3. c [ask]\n- [ ] 4. d [tell] (on hold: a key)\n- [ ] 5. e (on hold: from 2026-12-26)\n- [x] 6. f\n\n## Findings\n- [ ] F1. g\n')
  assert.deepEqual(list.map(i=>[i.id,i.m,i.g,typeof i.key]),[['1','do','free','number'],['2','tell','free','number'],['3','ask','word','number'],['4','hold','hold','number'],['5','hold','due','number'],['F1','do','free','number']])
})
test('a next step with a day or a yes to prod that is a step of the plan stands once, as that step',t=>{
  const of=(next)=>every(t,'# a\n- [ ] 1. a\n- [ ] 2. b\n'+(next?block(next):'')).map(i=>[i.g,i.id,i.m,i.step])
  assert.deepEqual(of('2. deploy b'),[['free','1','do',undefined],['word','2','do',true]])
  assert.deepEqual(of('2. b, after 2027-01-03'),[['free','1','do',undefined],['next','2','do',true]])
  assert.deepEqual(of('deploy it'),[['free','1','do',undefined],['free','2','do',undefined],['word',undefined,undefined,true]])
  assert.deepEqual(of(''),[['free','1','do',true],['free','2','do',undefined]])
})
test('a closed plan lists nothing',t=>assert.deepEqual(items(t,'# a\n- [x] 1. a\n'+block('go','which colour?')),[]))
test('a step is said by its first sentence, without its number and marks; its check stands apart',()=>{
  assert.deepEqual(wordsOf('16b. **Read** the `log` of the run. It ran at noon. Check: each item has its result.'),
    {id:'16b',title:'Read the log of the run.',full:'It ran at noon.',check:'each item has its result.'})
  assert.deepEqual(wordsOf('F-30 (step 27 review). reported-stock.ts drops rows'),{id:'F-30',title:'reported-stock.ts drops rows',full:'(step 27 review)'})
  assert.deepEqual(wordsOf('Ship it?'),{title:'Ship it?'})
  for(const text of ['767 the fee','2026-12-26 08:00 measure','PROD is measured'])assert.equal(wordsOf(text).title,text)
  const long=wordsOf('word '.repeat(80))
  assert.ok(long.title.length<=100&&long.title.endsWith('…'))
  assert.equal(long.full,'word '.repeat(80).trim())
})

const plan=(name,more={})=>({id:'plan:'+name,project:'shop',dir:'C:/shop',file:name+'.md',title:name,at:1,chats:[],pending:true,prompt:'x',code:'vscode://file/x',...more})
const item=(g,title,more={})=>({g,title,...more})
const tiled=(m,title,more={})=>item(m==='ask'?'word':m==='hold'?'hold':'free',title,{m,key:title.length,...more})
const some=()=>[
  plan('late',{items:[item('due','the late one',{m:'hold',day:'2026-12-26',hold:'from 2026-12-26'})]}),
  plan('today',{items:[item('due','the one of today',{m:'hold',day:'2026-12-28',hold:'from 2026-12-28'})]}),
  plan('ask',{at:5,question:'q',items:[item('word','which colour?',{ask:true})]}),
  plan('prod',{project:'other',at:9,items:[item('word','ship it',{m:'hold',key:1,live:true,hold:'a yes to prod'}),item('next','count it',{m:'hold',day:'2027-01-05',hold:'from 2027-01-05'}),item('hold','wait',{m:'hold',hold:'a key'})]}),
  plan('runs',{open:true,chats:[{id:'c1',name:'runs-1',at:2,open:true,busy:true}]}),
  {id:'chat:c2',title:'free chat',project:'other',dir:'C:/other',at:2,chats:[{id:'c2',name:'free chat',at:2,open:true,busy:true}]}
]
const open=(rows=some())=>page(rows,{now:NOON,hash:''})
const heads=p=>p.$('groups').querySelectorAll('h2').map(h=>h.textContent)
const names=p=>p.$('groups').querySelectorAll('.name').map(h=>h.textContent)
const press=(p,id,text)=>p.$(id).querySelectorAll('button').find(b=>b.textContent.includes(text)).onclick()
const buttons=p=>p.$('step').querySelectorAll('.actions')[0]?.kids.map(b=>b.textContent)??[]

test('the first page is Now, the hours are a page of their own',async()=>{
  for(const [hash,want,tab] of [['','now','toNow'],['#hours','hours','toHours'],['#work','work','toWork'],['#map=shop','work','toWork']]){
    const p=await page(some(),{now:NOON,hash})
    assert.equal(p.root.dataset.page,want,hash)
    assert.deepEqual(['toNow','toHours','toWork'].filter(id=>p.$(id).getAttribute('aria-current')),[tab])
  }
})
test('the lists, the modes, the search and the project stand in the side bar, each list with its count, the days as tabs over the steps',async()=>{
  const p=await open(),left=p.$('now').querySelector('.left')
  for(const id of ['nowFind','nowProject','views','stats','modes'])assert.ok(left.contains(p.$(id)),id)
  assert.deepEqual(p.$('stats').querySelectorAll('button').map(b=>b.textContent),['Due now2','Decisions2','Running2'])
  assert.deepEqual(p.$('days').querySelectorAll('button').map(b=>b.textContent),['26 Dec1 step','Today1 step','5 Jan1 step'])
  const marked=()=>p.$('days').querySelectorAll('button').filter(b=>b.at['aria-pressed']==='true').map(b=>b.textContent)
  assert.deepEqual(marked(),[]);press(p,'days','5 Jan');assert.deepEqual(marked(),['5 Jan1 step'])
  press(p,'views','Focus');assert.deepEqual(marked(),[])
})
test('Focus starts with decisions, a question before a yes, and separates overdue from today',async()=>{
  const p=await open()
  assert.deepEqual(heads(p),['Top decisions','Overdue','Due today'])
  assert.deepEqual(names(p),['which colour?','ship it','the late one','the one of today'])
  assert.equal(p.$('step').querySelector('h2').textContent,'which colour?')
  assert.deepEqual(p.$('stats').querySelectorAll('strong').map(s=>s.textContent),['2','2','2'])
  assert.equal(p.$('groups').querySelectorAll('.bad .when').length+p.$('groups').querySelectorAll('.when.bad').length,1)
})
test('Focus previews three overdue steps and opens only the overdue list, even with work due today',async()=>{
  const p=await open([plan('old',{items:['2026-10-27','2026-12-26','2026-11-22','2026-12-04','2026-12-28'].map(day=>item('due',day,{day,hold:day}))})])
  assert.deepEqual(names(p),['2026-12-26','2026-12-04','2026-11-22','2026-12-28'])
  assert.deepEqual(p.$('days').querySelectorAll('.late').map(b=>b.textContent),['4 Dec1 step','26 Dec1 step'])
  press(p,'groups','View all 4')
  assert.deepEqual(heads(p),['Overdue'])
  assert.deepEqual(names(p),['2026-12-26','2026-12-04','2026-11-22','2026-10-27'])
  press(p,'stats','Due now');assert.deepEqual(heads(p),['Overdue','Due today'])
  press(p,'days','Today');assert.deepEqual(names(p),['2026-12-28'])
})
test('Focus shows the first three decisions in order and links to the rest in the same project',async()=>{
  const p=await open([...some(),...['a','b','c','d'].map((name,at)=>plan(name,{at,items:[item('word',name,{ask:true})]}))])
  p.type('nowProject','shop','onchange')
  assert.deepEqual(names(p).slice(0,4),['which colour?','d','c','the late one'])
  press(p,'groups','View all 5');assert.deepEqual(names(p),['which colour?','d','c','b','a'])
  press(p,'groups','Back to Focus');assert.equal(p.$('nowProject').value,'shop')
})
test('Now keeps project counts, links, active chats and the empty search in the same project',async()=>{
  const p=await open()
  p.type('nowProject','shop','onchange')
  assert.deepEqual(p.$('stats').querySelectorAll('strong').map(s=>s.textContent),['2','1','1'])
  assert.equal(p.$('running').querySelectorAll('.chat').length,1)
  press(p,'stats','Decisions');assert.deepEqual(names(p),['which colour?'])
  press(p,'running','runs-1');assert.deepEqual(names(p),['runs-1'])
  assert.equal(p.$('running').hidden,true)
  press(p,'stats','Due now');assert.deepEqual(names(p),['the late one','the one of today'])
  press(p,'running','View all');assert.deepEqual(names(p),['runs-1'])
  p.type('nowFind','free chat');assert.deepEqual(names(p),[])
  press(p,'groups','Show Focus');assert.equal(p.$('nowProject').value,'shop')
  assert.deepEqual(names(p),['which colour?','the late one','the one of today'])
})
test('two chats on one project each select their own details and an idle chat stays out',async()=>{
  const p=await open([plan('runs',{chats:['first','second','idle'].map(name=>({name,open:true,busy:name!=='idle'}))})])
  assert.equal(p.$('running').querySelectorAll('.chat').length,2)
  press(p,'running','second')
  assert.equal(p.$('step').querySelector('h2').textContent,'second')
  assert.equal(p.$('step').querySelector('.open').textContent,'Open now in the chat second.')
  assert.deepEqual(names(p),['first','second'])
})
test('a view shows its own steps, All every one, and a day of the line only its own',async()=>{
  const p=await open()
  press(p,'views','Upcoming');assert.deepEqual(names(p),['count it'])
  press(p,'modes','On hold');assert.deepEqual(names(p),['ship it','count it','wait','the late one','the one of today'])
  press(p,'views','All steps');assert.equal(names(p).length,8)
  press(p,'stats','Running');assert.deepEqual(names(p),['free chat','runs-1'])
  press(p,'days','26 Dec');assert.deepEqual(names(p),['the late one'])
  press(p,'days','5 Jan');assert.deepEqual(names(p),['count it'])
})
test('a search goes over all views, and a project filter stays',async()=>{
  const p=await open()
  p.type('nowFind','COUNT');assert.deepEqual(names(p),['count it'])
  p.type('nowFind','nowhere');assert.match(p.$('groups').textContent,/No matches/)
  p.type('nowFind','')
  p.type('nowProject','other','onchange');assert.deepEqual(names(p),['ship it'])
})
test('there is no button without an act: a plan opens, goes on in a terminal when no chat has it, and gives its line',async()=>{
  const p=await open()
  assert.deepEqual(buttons(p),['Continue in terminal','Open plan','Copy line'])
  assert.doesNotMatch(p.$('now').textContent,/Approve|Start now|Later|Agent mode|Mark as read/)
  press(p,'stats','Running');assert.deepEqual(buttons(p),[])
  p.$('groups').querySelectorAll('.step')[1].onclick();assert.deepEqual(buttons(p),['Open plan','Copy line'])
})
// seen 2026-12-30: from Work to Now by the bar below, a look at a day, and back. The pop-up stood at the top left of Work
test('the pop-up of a day goes with its page and does not open on another one',async()=>{
  const p=await open(),peek=p.$('peek');let up=false
  peek.showPopover=()=>{up=true};peek.hidePopover=()=>{up=false}
  const day=p.$('days').querySelectorAll('button')[0]
  day.onpointerenter();assert.equal(up,true)
  p.location.hash='#work';p.turn();assert.equal(up,false)
  day.onpointerenter();day.onfocus();assert.equal(up,false)
})
test('a plan the person put away asks nothing on the first page either',async()=>{
  const p=await open()
  p.location.hash='#work';p.turn()
  p.tab('All').onclick()
  const state=p.rows().find(r=>r.textContent.includes('.task/ask.md')).querySelectorAll('select')[0]
  state.value='On hold';state.onchange()
  p.location.hash='';p.turn()
  assert.ok(!names(p).includes('which colour?'))
})
test('a step shows its mode, a yes to prod before it, and the card says what the mode means',async()=>{
  const p=await open([plan('m',{items:[item('word','pick one',{mode:'ask',hold:'your yes'}),item('word','ship it',{mode:'ask',live:true,hold:'a yes'}),item('hold','count',{mode:'tell',hold:'a key'}),item('hold','wait',{hold:'a key'})]})])
  press(p,'views','All steps')
  assert.deepEqual(p.$('groups').querySelectorAll('.mode').map(m=>m.textContent),['Ask','Prod','Tell',''])
  assert.match(p.$('step').textContent,/Ask.*until you say yes/)
})
test('four buttons say on every view how many open steps have each mode, of the project chosen and without the plans put away',async()=>{
  const count=(d,t,a,h)=>({open:d+t+a+h,total:99,steps:[0,0],findings:[0,0],modes:{do:d,tell:t,ask:a,hold:h}})
  const p=await open([plan('a',{boxes:count(5,1,2,3)}),plan('b',{project:'other',boxes:count(10,0,1,0)}),plan('c',{pending:false,boxes:count(7,7,7,7)})])
  const said=()=>p.$('modes').kids.map(x=>x.textContent)
  assert.deepEqual(said(),['Do15','Tell1','Ask3','On hold3'])
  p.type('nowProject','other','onchange');assert.deepEqual(said(),['Do10','Tell0','Ask1','On hold0'])
  press(p,'views','All steps');assert.deepEqual(said(),['Do10','Tell0','Ask1','On hold0'])
  assert.deepEqual(p.$('views').querySelectorAll('button').map(b=>b.textContent),['Focus','All steps','Upcoming'])
})
const marks=p=>p.$('step').querySelectorAll('.set button')
const plans=()=>[
  plan('new',{at:9,items:[tiled('do','n one',{step:true}),tiled('do','n three'),tiled('tell','n tell',{mode:'tell'})]}),
  plan('older',{at:5,items:[tiled('do','o one one'),tiled('ask','o ask it',{mode:'ask'}),tiled('hold','o wait',{hold:'a key'})]}),
]
test('a mode lists its steps, the first of each plan before the second of any, and a second press goes back',async()=>{
  const p=await open(plans())
  press(p,'modes','Do');assert.deepEqual(names(p),['n one','o one one','n three'])
  assert.deepEqual(p.$('modes').kids.map(b=>b.getAttribute('aria-pressed')),['true','false','false','false'])
  assert.deepEqual(p.$('groups').querySelectorAll('.mode').map(m=>m.textContent),['Do','Do','Do'])
  press(p,'modes','Do');assert.deepEqual(heads(p),['Top decisions'])
  press(p,'modes','Tell');assert.deepEqual(names(p),['n tell'])
  press(p,'modes','Ask');assert.deepEqual(names(p),['o ask it'])
  press(p,'views','All steps');assert.equal(names(p).length,6)
  p.type('nowFind','one');assert.equal(names(p).length,2)
})
test('a mode no step has says how to give it',async()=>{
  const p=await open([plan('a',{items:[tiled('do','a')]})])
  press(p,'modes','Tell');assert.match(p.$('groups').textContent,/No step.*press Tell/)
})
test('the card has the three modes for a step of a plan, none for a question, a yes to prod or a step with no key',async()=>{
  const p=await open(plans())
  press(p,'modes','Do')
  assert.deepEqual(marks(p).map(b=>[b.textContent,b.getAttribute('aria-pressed')]),[['Do','true'],['Tell','false'],['Ask','false']])
  for(const it of [item('word','which?',{ask:true}),tiled('hold','ship',{live:true}),tiled('ask','sub',{mode:'ask',key:undefined})])
    assert.equal(marks(await open([plan('x',{items:[it]})])).length,0)
})
test('a press sends the step by its key and shows what the plan says then; the step stays in sight, to take it back',async()=>{
  const sent=[]
  const back={do:tiled('do','n one',{key:5,step:true}),ask:tiled('ask','n one',{key:77,mode:'ask'})}
  const p=await page(plans(),{now:NOON,hash:'',call:msg=>{sent.push(msg);return {key:back[msg.mode].key,row:{boxes:undefined,items:[back[msg.mode],tiled('do','n three')]}}}})
  press(p,'modes','Do');p.$('groups').querySelectorAll('.step')[0].onclick()
  await marks(p)[2].onclick()
  assert.deepEqual(sent,[{action:'mode',project:'shop',file:'new.md',step:5,mode:'ask'}])
  assert.deepEqual(names(p),['n one','o one one','n three'])
  assert.deepEqual(marks(p).map(b=>b.getAttribute('aria-pressed')),['false','false','true'])
  await marks(p)[0].onclick()
  assert.deepEqual(sent[1],{action:'mode',project:'shop',file:'new.md',step:77,mode:'do'})
  press(p,'modes','Ask');assert.deepEqual(names(p),['o ask it'])
})
test('a press that is refused changes nothing on the page and says why',async()=>{
  const p=await page(plans(),{now:NOON,hash:'',call:()=>{throw Error('409')}})
  press(p,'modes','Do');await marks(p)[2].onclick()
  assert.equal(marks(p)[0].getAttribute('aria-pressed'),'true')
  assert.match(p.$('toast').textContent,/changed.*Reload/)
})
test('the reason of a hold is no next step: the row keeps it apart, and only while no step is free',t=>{
  const of=(text)=>{const {step,wait}=row(t,text);return [step,wait]}
  assert.deepEqual(of('# a\n- [ ] 1. a (on hold: from 2026-12-26)\n- [ ] 2. b (on hold: a key)\n'),[undefined,'from 2026-12-26'])
  assert.deepEqual(of('# a\n- [ ] 1. a [ask]\n'),[undefined,'your yes, it is marked [ask]'])
  assert.deepEqual(of('# a\n- [ ] 1. a (on hold: a key)\n- [ ] 2. b\n'),['2. b',undefined])
})
test('a plan that waits for another plan has no next step on the board, whatever its handoff says, until that one has no open step',t=>{
  const text='# a\n\nBlocked-by: s4\n\n## Steps\n- [ ] 1. a\n- [ ] 2. b [tell]\n- [ ] 3. c [ask]\n- [ ] 4. d (on hold: from 2026-12-26)\n'
  const of=(other,next='after 2027-01-03 deploy it',question='-')=>{const r=row(t,text+block(next,question),{'s4·first.md':other});return [r.step,r.next,r.wait,r.boxes.modes,brief(r.items),[r.day,r.prod]]}
  const held=[['hold','1',undefined],['hold','2',undefined],['word','3',undefined],['due','4','2026-12-26']],free=[['free','1',undefined],['free','2',undefined],...held.slice(2)],modes={do:0,tell:0,ask:1,hold:3}
  assert.deepEqual(of('# s4\n- [ ] 1. x\n'),[undefined,undefined,'Blocked-by s4',modes,held,[undefined,undefined]])
  assert.deepEqual(of('# s4\n- [ ] 1. x\n','go','after 2027-01-05 to prod?').at(-1),['2027-01-05',true])
  assert.deepEqual(of('# s4\n- [x] 1. x\n','go'),['1. a','go',undefined,{do:1,tell:1,ask:1,hold:1},free,[undefined,undefined]])
  assert.equal(row(t,text).wait,'Blocked-by s4 (not found)')
  assert.equal(row(t,text.replace('s4','the first plan')).wait,'its Blocked-by line cannot be read')
})
test('the card says what a plan with no free step waits for, never as its next step, and not twice',async()=>{
  const facts=async(more,it)=>{const p=await open([plan('w',{items:[item('due','count',{day:'2026-12-26',...it})],...more})]);return p.$('step').querySelectorAll('dt').map((name,i)=>name.textContent+': '+p.$('step').querySelectorAll('dd')[i].textContent)}
  assert.deepEqual(await facts({wait:'a key'},{hold:'from 2026-12-26'}),['Waiting for: from 2026-12-26','The plan waits for: a key'])
  assert.deepEqual(await facts({wait:'from 2026-12-26'},{hold:'from 2026-12-26'}),['Waiting for: from 2026-12-26'])
  assert.deepEqual(await facts({wait:'a key',next:'go'},{hold:'from 2026-12-26'}),['Waiting for: from 2026-12-26','Next step of the plan: go'])
  assert.deepEqual(await facts({step:'2. b'},{hold:'from 2026-12-26'}),['Waiting for: from 2026-12-26','Next step of the plan: 2. b'])
})
const hours={zone:'UTC',since:'2026-11-21',projects:[
  {name:'shop',plans:true,days:{'2026-12-26':[180,0]}},{name:'other',plans:true,days:{'2026-12-27':[60,0]}},{name:'elsewhere',plans:false,days:{'2026-12-20':[30,0]}},{name:'claude only',plans:true,days:{'2026-12-20':[0,60]}}]}
const circle=p=>p.$('groups').querySelector('.around'),dots=p=>circle(p).querySelectorAll('.project')
test('with hours available Now opens on Focus and keeps the project circle under Overview',async()=>{
  const p=await page(some(),{now:NOON,hash:'',hours}),marked=()=>p.$('now').querySelector('.left').querySelectorAll('button').filter(b=>b.at['aria-pressed']==='true').map(b=>b.textContent)
  assert.deepEqual(marked(),['Focus'])
  press(p,'views','Overview')
  assert.deepEqual(dots(p).map(g=>g.dataset.name),['shop','other','elsewhere'])
  assert.match(circle(p).textContent,/You/);assert.equal(p.$('groups').querySelectorAll('.step').length,0);assert.equal(p.$('step').hidden,true)
  assert.deepEqual(marked(),['Overview'])
  assert.match(p.$('groups').textContent,/your time in 30 days/)
  press(p,'views','Focus');assert.equal(circle(p),null);assert.equal(names(p).length,4);assert.equal(p.$('step').hidden,false)
  press(p,'views','Overview');assert.ok(circle(p))
  press(p,'stats','Decisions');assert.equal(circle(p),null)
  p.$('toNow').onclick();assert.deepEqual(marked(),['Focus'])
  press(p,'views','Overview')
  p.type('nowFind','count');assert.deepEqual(names(p),['count it']);p.type('nowFind','');assert.ok(circle(p))
})
test('a press on a project of the circle lists its steps, one with no step on this page is no button',async()=>{
  const p=await page(some(),{now:NOON,hash:'',hours}),dot=name=>dots(p).find(g=>g.dataset.name===name)
  press(p,'views','Overview')
  assert.equal(dot('elsewhere').at.role,undefined);dot('elsewhere').onclick();assert.ok(circle(p))
  assert.match(dot('other').at['aria-label'],/^other, 1 h\. Show its steps/)
  dot('other').onclick();assert.equal(p.$('nowProject').value,'other');assert.deepEqual(names(p),['ship it','free chat','count it','wait'])
  p.$('toNow').onclick();assert.equal(p.$('nowProject').value,'other');assert.deepEqual(names(p),['ship it'])
  press(p,'views','Overview');assert.equal(dots(p).length,3)
  p.type('nowProject','other','onchange');assert.equal(circle(p),null);assert.equal(names(p).length,4)
})
test('with no hours read the first page opens on Focus',async()=>{
  const p=await open()
  assert.equal(circle(p),null);assert.deepEqual(p.$('views').querySelectorAll('button').map(b=>b.textContent),['Focus','All steps','Upcoming'])
})
test('with nothing to show the page says so',async()=>{
  const p=await open([])
  assert.match(p.$('groups').textContent,/Nothing/)
  assert.equal(p.$('days').querySelectorAll('button').length,1)
})
test('a list is cut at 200 steps and says so',async()=>{
  const p=await open([plan('big',{items:Array.from({length:230},(_,i)=>item('hold','step '+i,{m:'hold',hold:'a key'}))})])
  press(p,'modes','On hold')
  assert.equal(names(p).length,200)
  assert.match(p.$('groups').textContent,/200 of 230/)
})
