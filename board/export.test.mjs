import test from 'node:test'
import assert from 'node:assert/strict'
import { tableCSV } from './personal.mjs'
import { personalPage } from './taskpass.mjs'
import { byDate } from './personal.mjs'
import { readFileSync } from 'node:fs'

test('a whole filtered set as CSV: a single line per record, quotes and commas kept, no spreadsheet formulas',()=>{
  const r={project:'Test, one',file:'a.md',chats:[{name:'a\tb'}],left:'=1+1',step:'next\nstep "now"',url:'file:///a.md'}
  const result=tableCSV([...Array(64).fill(r),{chats:[],title:'Unlinked'}],
    ()=>({pin:true,note:'  @action\r\nline\t2'}),()=> 'In progress')
  assert.equal(result.charCodeAt(0),0xfeff)
  const rows=result.slice(1).trimEnd().split('\r\n')
  assert.equal(rows.length,66)
  assert.equal(rows[0],'Pinned,Project,Session,Plan,Status,Private note,Last handoff,Next step,Plan URL,Continue')
  assert.equal(rows[1],`Yes,"Test, one",a b,.task/a.md,In progress,'@action line 2,'=1+1,"next step ""now""",file:///a.md,continue from .task/a.md`)
  assert.equal(rows[65],'Yes,,Unlinked,,In progress,\'@action line 2,,,,')
})
test('a plan with no free step says in the CSV that it is on hold, not that the reason is its next step',()=>{
  const line=more=>tableCSV([{project:'p',chats:[],title:'t',url:'u',...more}],()=>({pin:false,note:''}),()=>'').trimEnd().split('\r\n')[1]
  assert.equal(line({wait:'a key'}),'No,p,t,,,,,On hold: a key,u,')
  assert.equal(line({wait:'a key',next:'go'}),'No,p,t,,,,,go,u,')
})
test('no formula in a spreadsheet that splits at a semicolon either, where quotes in the middle of a field do not hold it together',()=>{
  const left=text=>tableCSV([{project:'p',chats:[],title:'t',left:text,step:'n',url:'u'}],()=>({pin:false,note:''}),()=>'').trimEnd().split('\r\n')[1]
  for(const text of ['a;=1+1;b','a;+1+1;b','a;-1+1;b','a;@SUM(1,1);b','x, y;=1+1;b',';;=1+1;b','"";=1+1;b','a; =1+1;b','a;"=1+1";b','a;＝1+1;b'])
    for(const field of left(text).split(';'))assert.doesNotMatch(field,/^[\s"]*[=+\-@＝＋－＠]/u,text)
  assert.equal(left('a;=1+1;b'),"No,p,t,,,,a;'=1+1;b,n,u,")
  assert.equal(left('one; two;b=1'),'No,p,t,,,,one; two;b=1,n,u,')
})
test('one Export menu holds JSON and CSV, and the look button stands last in the top bar',()=>{
  const html=personalPage({rows:[],warnings:[]},0)
  assert.match(html,/<details class="menu"[^>]*><summary>Export<\/summary><div>(?:<button id="(?:export|csv)"[^>]*>(?:JSON|CSV)<\/button>){2}<\/div><\/details>/)
  assert.match(html,/<button class="theme"><\/button><\/div>\s*<div id="stats"/)
})
test('uses the red brand asset and only the current board interface',()=>{
  const html=personalPage({rows:[],warnings:[]},0)
  assert.ok(html.includes(readFileSync(new URL('../brand/taskpass-logo.svg',import.meta.url)).toString('base64')))
  assert.ok(!html.includes('href="index.html"'))
  for(const text of ['Export JSON','Copy line']) assert.ok(html.includes(text))
})


test('rows go by date, newest or oldest first; pinned ones stay on top in both, one with no date is last',()=>{
  const rows=[{id:'old',at:1},{id:'open',at:2,open:true},{id:'none'},{id:'pin-old',at:0},{id:'new',at:9},{id:'pin-new',at:5}]
  const meta=r=>({pin:r.id.startsWith('pin')})
  const ids=oldest=>[...rows].sort(byDate(meta,oldest)).map(r=>r.id)
  assert.deepEqual(ids(false),['pin-new','pin-old','new','open','old','none'])
  assert.deepEqual(ids(true),['pin-old','pin-new','old','open','new','none'])
  assert.match(personalPage({rows:[],warnings:[]},0),/<button id="byDate"[^>]*>Date/)
})
