import test from 'node:test'
import assert from 'node:assert/strict'
import * as home from './home.mjs'
import { page } from './testpage.mjs'
import { personalPage } from './taskpass.mjs'

const SUMS=[186,62,45,16,15,3.7,2.6,1.9,1.8,1.3,1,.9,.6,.5,.4,.3]
const NAMES=['web-shop','price-watch','photo-library','travel','recipe-app','budget','mail-tool','game-notes','site-search','music-room','weather-station','elsewhere','home-server','fitness-log','a','a-very-long-name-of-a-folder-that-goes-on']
const list=(n,sums=SUMS)=>Array.from({length:n},(_,i)=>({name:NAMES[i],sum:sums[i]}))
// does the line from the middle to (x,y) meet the box
function meets(x,y,b){
  let from=0,to=1
  for(const [d,low,high] of [[x,b.x0,b.x1],[y,b.y0,b.y1]]){
    if(Math.abs(d)<1e-9){if(low>0||high<0)return false;continue}
    const [p,q]=[low/d,high/d].sort((a,b)=>a-b)
    from=Math.max(from,p);to=Math.min(to,q)
  }
  return from<to
}
const disc=(x,y,r,b)=>Math.hypot(Math.max(b.x0-x,0,x-b.x1),Math.max(b.y0-y,0,y-b.y1))<r
test('no line runs through a name, and no name lies on another, on a dot or on the middle',()=>{
  for(const [n,sums] of [[1],[2],[3],[7],[14],[16],[16,Array(16).fill(5)],[16,[900,...Array(15).fill(.3)]]]){
    const dots=home.placesAround(list(n,sums))
    assert.equal(dots.length,n)
    for(const a of dots){
      const what=n+' '+a.p.name
      assert.ok(!disc(0,0,30,a.box),what+' on the middle')
      assert.ok(Math.hypot(a.x,a.y)>30+a.size,what+' dot on the middle')
      for(const b of dots){
        assert.ok(!meets(b.x,b.y,a.box),what+' under the line of '+b.p.name)
        assert.ok(!disc(b.x,b.y,b.size,a.box),what+' on the dot of '+b.p.name)
        if(a!==b){
          assert.ok(a.box.x1<=b.box.x0||b.box.x1<=a.box.x0||a.box.y1<=b.box.y0||b.box.y1<=a.box.y0,what+' on '+b.p.name)
          assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>a.size+b.size,what+' dots')
        }
      }
    }
  }
})
test('more time is larger and nearer',()=>{
  const dots=home.placesAround(list(14)),far=d=>Math.hypot(d.x,d.y)-d.size
  assert.ok(dots[0].size>dots[1].size&&dots[1].size>dots[13].size)
  assert.ok(far(dots[0])<far(dots[2])&&far(dots[2])<far(dots[13]))
})
const now=Date.UTC(2026,11,27,12)
const hours={zone:'UTC',since:'2026-11-21',projects:[
  {name:'shop',plans:true,days:{'2026-11-21':[60,0],'2026-12-26':[120,60]}},{name:'other',plans:false,days:{'2026-12-20':[60,0]}}]}
const press=(p,text)=>p.$('home').querySelectorAll('button').find(b=>b.textContent===text).onclick()
const title=p=>p.$('home').querySelector('h2').textContent
test('the title says the days there are records for, not the days asked for',async()=>{
  const p=await page([],{hours,now,hash:'#hours'})
  assert.equal(title(p),'3 h of your time in 30 days')
  press(p,'90 days')
  assert.equal(title(p),'4 h of your time in the 37 days since 21 November')
  press(p,'Claude')
  assert.equal(title(p),'1 h of work by Claude in the 37 days since 21 November')
})
test('the heads of the days name the month, and mark those a narrow table leaves out',async()=>{
  const p=await page([],{hours,now,hash:'#hours'})
  const heads=()=>p.$('home').querySelectorAll('thead th').slice(1,-1)
  const at=text=>heads().find(h=>h.at.title===text||h.title===text)
  assert.equal(heads().length,30)
  assert.equal(at('Tue 1 Dec').textContent,'Dec')
  assert.equal(at('Wed 2 Dec').textContent,'2')
  const shown=heads().filter(h=>h.className!=='thin').map(h=>h.textContent)
  assert.deepEqual(shown,['28','Dec','4','7','10','13','16','19','22','25'])
  press(p,'90 days')
  assert.deepEqual(heads().map(h=>h.textContent).filter(Boolean),['23 Nov','30','7 Dec','14','21'])
})
test('a project pointed at or focused lights up in the circle and in the table',async()=>{
  const p=await page([],{hours,now,hash:'#hours'})
  const lit=()=>p.$('home').querySelectorAll('.lit').map(e=>e.tagName+' '+e.dataset.name)
  const dot=p.$('home').querySelector('.around').querySelectorAll('.project').find(g=>g.dataset.name==='shop'),row=p.$('home').querySelectorAll('tbody tr').find(r=>r.dataset.name==='shop')
  for(const [on,go,leave] of [[dot,'onmouseenter','onmouseleave'],[dot,'onfocusin','onfocusout'],[row,'onmouseenter','onmouseleave'],[row,'onfocusin','onfocusout']]){
    on[go]();assert.deepEqual(lit().sort(),['g shop','tr shop'],go)
    on[leave]();assert.deepEqual(lit(),[],leave)
  }
})
test('the circle of the page Hours fits between the two bars, so the page has no scroll bar of its own',()=>{
  const css=personalPage({rows:[],warnings:[],maps:[]},now),px=re=>Number(re.exec(css)[1])
  // the bars with a line of 1 px each and the padding of the section: at 648 px of height Chrome had 570 px in 566
  const taken=px(/#menubar\{[^}]*min-height:(\d+)px/)+px(/#edBar\{[^}]*height:(\d+)px/)+2+2*px(/\.both section\{[^}]*padding:(\d+)px/)
  assert.ok(px(/\.around\{[^}]*height:min\(calc\(100vh - (\d+)px\)/)>=taken,'at least '+taken)
})
