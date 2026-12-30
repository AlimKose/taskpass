// The Work page says how much of a plan is open, and what it waits for: a yes to prod, a day
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { scan } from './scan.mjs'
import { tracker } from './tracker.mjs'
import { page } from './testpage.mjs'
import * as waits from '../src/waits.ts'
import { LATEST, MONTHS, OLD_LIVE } from '../src/legacy.mjs'

const NOON=Date.parse('2026-12-28T12:00:00')
const block=(next,question='-')=>'\n## HANDOFF 2026-12-27T10:00Z · abc\nWhere: here\nNext: '+next+'\nPitfall: -\nOpen question: '+question+'\n'
function root(t,files){
  const base=fs.mkdtempSync(path.join(os.tmpdir(),'board-waits-'))
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}))
  const task=path.join(base,'root','shop','.task')
  fs.mkdirSync(task,{recursive:true})
  for(const [f,text] of Object.entries(files))fs.writeFileSync(path.join(task,f),text)
  return old=>scan(path.join(base,'config'),path.join(base,'root'),old)
}
// the row of one plan with this text
const row=(t,text,now=NOON)=>tracker(root(t,{'a.md':text})(),{},now).rows.find(r=>r.file==='a.md')

test('the count is open of all, outermost steps and findings together, and each apart',t=>{
  const r=row(t,'# a\n\n## Steps\n- [x] 1. a\n- [ ] 2. b\n  - [ ] sub\n- [ ] 3. c (on hold: a key)\n\n## Findings\n- [ ] F1. d\n- [x] F2. e\n\n```\n- [ ] in a fence\n```\n'+block('go'))
  assert.deepEqual(r.boxes,{open:3,total:5,steps:[2,3],findings:[1,2],modes:{do:2,tell:0,ask:0,hold:1}})
})
test('a day a text waits for is read in each form it is written in',()=>{
  const day=text=>waits.dayOf(waits.daysIn(text),'2026-12-28')
  for(const [text,want] of [
    ['2026-12-30 08:21 UTC the measure','2026-12-30'],['from 2027-01-05 and by hand','2027-01-05'],['the count on 28.12.2026','2026-12-28'],
    ['after 2026-12-29T17:04Z','2026-12-29'],['31 December 2026 end of day','2026-12-31'],['4 Jan 2027','2027-01-04'],
    ['promotion ends 2026-12-31, ask again from 2027-01-01','2027-01-01'],['date: 2026-12-30 10:05Z','2026-12-30'],
  ])assert.equal(day(text),want,text)
})
test('a day that came still counts where the text waits for it, not where it tells what was',()=>{
  const day=text=>waits.dayOf(waits.daysIn(text),'2026-12-28')
  for(const text of ['after 2026-12-16 09:30 UTC run the check','2026-12-16 the measure','due 2026-12-16','not before 2026-12-16','~2026-12-16 look at it'])assert.equal(day(text),'2026-12-16',text)
  for(const text of ['put off on 2026-12-24','the person, 2026-12-24: dropped','asked 2026-10-30, yes'])assert.equal(day(text),null,text)
  assert.equal(day('put off on 2026-12-24, from 2027-01-05'),'2027-01-05')
})
test('a day inside a name, a path, an address or code is no day, nor is one the calendar does not have',()=>{
  for(const text of ['read audit-2027-01-02.md','go on in .task/x-2027-01-02.md','2027-01-02-shop/ is the folder','open 2027-01-02.log','https://a.example/2027-01-02','run `after 2027-01-02`','after 2027-02-30','31.02.2027','after 2019-01-01','12027-01-02','2027-01-021'])
    assert.deepEqual(waits.daysIn(text),[],text)
  assert.ok(waits.daysIn('2027-01-02 '.repeat(500)).length<=8)
})
test('a day with no year is the one nearest to when the text was written, and only where the text waits for it',()=>{
  const at=(text,wrote='2026-12-28')=>waits.daysIn(text,wrote)
  for(const [text,want] of [
    ['30 December: measure','2026-12-30'],['from 30 Dec','2026-12-30'],['after 4 Jan 08:21 UTC','2027-01-04'],['24 Dec the count','2026-12-24'],['due 3 May','2027-05-03'],
    ['until 9 Sept.','2026-09-09'],['before 30 december','2026-12-30'],['28 '+MONTHS[11]+"'x the run",'2026-12-28'],['on it, '+LATEST+' 1 '+MONTHS[0],'2027-01-01'],
  ])assert.deepEqual(at(text),[{day:want,sure:true}],text)
  // written in January, the same words mean the December before
  assert.deepEqual(at('after 30 Dec','2027-01-03'),[{day:'2026-12-30',sure:true}])
  // only named: it may be what was, and no year says so
  for(const text of ['asked 3 May, yes','put off on 24 December','the person, 30 Dec: dropped','the run of 29 Oct failed'])assert.deepEqual(at(text),[],text)
  // no day at all, a year of its own, or a day no near year has
  for(const text of ['after 3 markets','from 3 decisions','after 3 may be','after 31 Feb','after 29 Feb','read 30 Dec-list.md','after 30 Dec.md','after 30 Dec 2019','after 30 Dec, 2025','after 30 Dec 20261','run `after 30 Dec`'])assert.deepEqual(at(text),[],text)
  // with no day it was written on, there is no year to take
  for(const wrote of [undefined,'','2026-13-01'])assert.deepEqual(waits.daysIn('from 30 Dec',wrote),[])
})
test('the scan takes the year from the last change of the plan, so that it stays the same however late the board is read',t=>{
  const read=root(t,{'a.md':'# a\n- [ ] 1. measure (on hold: from 30 December)\n'})
  const file=Object.keys(read().cache.files)[0]
  fs.utimesSync(file,new Date('2026-12-20T12:00:00Z'),new Date('2026-12-20T12:00:00Z'))
  const all=read()
  for(const now of [NOON,Date.parse('2027-08-01T12:00:00')])assert.equal(tracker(all,{},now).rows.find(r=>r.file==='a.md').day,'2026-12-30')
})
test('a row says prod and the day, from the question first, then the next step',t=>{
  const steps='# a\n- [ ] 1. a\n'
  const of=(next,question)=>{const {prod,day}=row(t,steps+block(next,question));return [prod,day]}
  assert.deepEqual(of('go','ship it to prod now?'),[true,undefined])
  assert.deepEqual(of('after 2026-12-30 measure','is 2027-01-03 right?'),[undefined,'2027-01-03'])
  assert.deepEqual(of('after 2026-12-30 deploy it','which colour?'),[true,'2026-12-30'])
  assert.deepEqual(of('read docs/prod-x.md and audit-2027-01-02.md'),[undefined,undefined])
  assert.deepEqual(of('go on'),[undefined,undefined])
})
test('a tool or a plan named after prod, or a word that says what is live, gives no chip',()=>{
  for(const text of ['first command node tools/prod-pending/index.mjs --status','step 4 of .task/prod-batch-prep.md','a read-only prod-watch sweep',OLD_LIVE[0]+' panel'])assert.equal(waits.asksProd(text,'a.md'),false,text)
  for(const text of ['ship it with the prod batch','the prod question, first command node tools/prod-pending/index.mjs','deploy it',OLD_LIVE[1]])assert.equal(waits.asksProd(text,'a.md'),true,text)
})
test('a row keeps which text said it',t=>{
  assert.deepEqual(row(t,'# a\n- [ ] 1. a\n'+block('after 2026-12-30 go','to prod?')).from,{prod:'the open question',day:'the next step'})
  assert.deepEqual(row(t,'# a\n- [ ] 1. measure (on hold: from 2026-12-30)\n').from,{day:'a step on hold: 1. measure'})
})
test('with no handoff the step itself speaks',t=>{
  const r=row(t,'# a\n- [ ] 1. deploy it after 2026-12-30\n')
  assert.deepEqual([r.prod,r.day],[true,'2026-12-30'])
})
test('held steps speak when nothing else can go on, the nearest day first',t=>{
  const held='- [ ] 2. b (on hold: from 2027-01-05)\n- [ ] 3. c (on hold: from 2026-12-30)\n- [ ] 4. d (on hold: a yes to prod)\n'
  const stuck=row(t,'# a\n- [x] 1. a\n'+held+block('-'))
  assert.deepEqual([stuck.prod,stuck.day],[true,'2026-12-30'])
  const free=row(t,'# a\n- [ ] 1. a\n'+held+block('-'))
  assert.deepEqual([free.prod,free.day],[undefined,undefined])
})
test('a held step that ships waits for a yes, unless its hold says it waits for a day or another step',t=>{
  const prod=hold=>row(t,'# a\n- [ ] 1. deploy it (on hold: '+hold+')\n').prod
  assert.equal(prod('the person says when'),true)
  assert.equal(prod('from 2027-01-05'),undefined)
  assert.equal(prod('after s4 F-1'),undefined)
})
test('the scan keeps the open steps with their mode and reason, and an older cache is read again',t=>{
  const read=root(t,{'a.md':'# a\n- [ ] 1. a (on hold: from 2027-01-05)\n- [ ] 2. b [tell]\n\n## Findings\n- [ ] F1. '+'x'.repeat(900)+' (on hold: a yes to prod)\n'})
  const first=read(),plan=Object.values(first.cache.files)[0].plan
  assert.deepEqual(plan.list.map(h=>[h.text.slice(0,5),h.tile,h.hold,h.finding,h.live,h.days?.[0]?.day]),[['1. a','hold','from 2027-01-05',undefined,undefined,'2027-01-05'],['2. b','tell',undefined,undefined,undefined,undefined],['F1. x','hold','a yes to prod',true,true,undefined]])
  assert.ok(plan.list[2].text.length<=300)
  const old=structuredClone(first.cache);old.boardVersion--
  for(const f of Object.values(old.files))delete f.plan.list
  assert.deepEqual(read(old).cache.files,first.cache.files)
})
test('beside the count stands what the plan says of itself: a yes to prod, its day, or that it is done',async()=>{
  const plan=more=>({id:'plan:a',project:'shop',dir:'C:/shop',file:'a.md',title:'a',at:1,chats:[],pending:true,prompt:'x',next:'measure',recent:true,...more})
  const cell=async more=>{const p=await page([plan(more)],{now:NOON});return p.rows()[0].querySelector('.open')}
  const badges=async more=>(await cell(more)).querySelectorAll('.badge').map(b=>[b.textContent,b.dataset.tone])
  const p=await page([plan({prod:true,day:'2026-12-24',from:{prod:'the open question',day:'the next step'},question:'go?',boxes:{open:34,total:67,steps:[30,60],findings:[4,7]}})],{now:NOON})
  assert.equal(p.rows()[0].querySelector('.now').textContent,'go?Question')
  const open=p.rows()[0].querySelector('.open'),marks=open.querySelectorAll('.badge')
  assert.equal(open.querySelector('.count').textContent,'34/67')
  assert.match(open.querySelector('.count').title,/30 of 60 steps.*4 of 7 findings/)
  assert.deepEqual(marks.map(b=>[b.textContent,b.dataset.tone]),[['Waiting prod','red'],['Due 24 Dec','red']])
  assert.deepEqual(marks.map(b=>b.title),['Waits for your yes to go to prod, by the open question','Waits for 2026-12-24, by the next step'])
  assert.deepEqual(await badges({day:'2026-12-28'}),[['Due today','red']])
  assert.deepEqual(await badges({day:'2027-01-05'}),[['Next 5 Jan','orange']])
  assert.deepEqual(await badges({pending:false,closed:true,prod:true,day:'2026-12-24'}),[['Done','green']])
  // no plan, a plan that could not be read, and one that is free to go on say nothing
  for(const more of [{},{pending:false},{pending:false,file:undefined}])assert.deepEqual(await badges(more),[])
  assert.equal((await cell({})).textContent,'–')
})
test('a plan is done when its last box is closed, not when one is open or it has none',t=>{
  const chat=text=>{
    const all=root(t,{'a.md':text})()
    all.chats.push({sid:'s1',cwd:all.found[0].dir,name:'',at:NOON,busy:false});all.bonds.set('s1',{file:'a.md',at:NOON})
    return tracker(all,{},NOON).rows.find(r=>r.file==='a.md')?.closed
  }
  assert.equal(chat('# a\n- [x] 1. a\n- [x] 2. b\n'),true)
  assert.equal(chat('# a\n- [x] 1. a\n- [ ] 2. b (on hold: a key)\n'),undefined)
  assert.equal(chat('# a\n- [x] 1. a\n\n## Findings\n- [ ] F1. b\n'),undefined)
  assert.equal(chat('# a\n\nno box\n'),undefined)
})
