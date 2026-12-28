import test from 'node:test'
import assert from 'node:assert/strict'
import * as map from './map-view.mjs'
import { graphForces } from './graph.mjs'
import { page } from './testpage.mjs'

// a middle, ten branches with 3 to 36 plans, two branches inside one
function graph(){
  const root={kind:'root',x:0,y:0,r:17,wide:90,size:16},dots=[root],links=[]
  const hang=(parent,kind,r,wide,length,turn)=>{const n={kind,parent,r,wide,size:kind==='branch'?14:12,x:parent.x+Math.cos(turn)*80,y:parent.y+Math.sin(turn)*80};dots.push(n);links.push({a:parent,b:n,length});return n}
  const plans=(b,count)=>{for(let i=0;i<count;i++)hang(b,'plan',5,110,b.r+31,i*2*Math.PI/count)}
  ;[11,13,9,36,3,5,19,11,13,13].forEach((count,i)=>{
    const b=hang(root,'branch',13,70+i*6,125,i*.63);plans(b,count)
    if(i===3||i===6)plans(hang(b,'sub',10,80,80,i*.63),8)
  })
  const sim=graphForces(dots,links);while(sim.step());
  return dots
}
const box=(n,p)=>({x0:n.x+p.x,x1:n.x+p.x+n.wide,y0:n.y+p.y-n.size*.8,y1:n.y+p.y+n.size*.25})
const onDot=(b,d)=>Math.hypot(Math.max(b.x0-d.x,0,d.x-b.x1),Math.max(b.y0-d.y,0,d.y-b.y1))<d.r
const at=(dots,k)=>dots.map(n=>({...n,x:n.x*k,y:n.y*k,r:n.r*k,ring:n.kind==='plan'?0:60*k,out:!!n.parent&&n.x<n.parent.x}))
const weigh=list=>[...list].sort((a,b)=>(a.kind==='plan')-(b.kind==='plan'))
test('every branch has its name, on no dot and on no other name, far and near',()=>{
  const all=graph()
  for(const k of [.6,.8,1,1.6,2.4]){
    const dots=weigh(at(all,k)),names=k<1.2?dots.filter(n=>n.kind!=='plan'):dots,places=map.placeNames(names,dots)
    names.forEach((n,i)=>{
      if(n.kind!=='plan')assert.ok(places[i],'no place at '+k)
      if(!places[i])return
      const b=box(n,places[i])
      assert.ok(!dots.some(d=>onDot(b,d)),n.kind+' on a dot at '+k)
      names.forEach((m,j)=>{if(j<i&&places[j]){const c=box(m,places[j]);assert.ok(b.x1<=c.x0||c.x1<=b.x0||b.y1<=c.y0||c.y1<=b.y0,'on a name at '+k)}})
    })
  }
})
test('a name stays where it was while there is room, and the one pointed at is always shown',()=>{
  const n={kind:'branch',x:0,y:0,r:10,wide:60,size:14,ring:50}
  const above=map.placeNames([n],[n,{x:0,y:26,r:8}])[0]
  assert.ok(above.y<0||above.x>0||above.x+60<0)
  assert.deepEqual({...map.placeNames([{...n,last:above.spot}],[n])[0]},{...above})
  const crowd=Array.from({length:400},(_,i)=>({x:(i%20-10)*12,y:(Math.floor(i/20)-10)*12,r:8}))
  assert.equal(map.placeNames([{...n,kind:'plan'}],crowd)[0],null)
  assert.ok(map.placeNames([{...n,kind:'plan',first:true}],crowd)[0])
})
// from the edge of the dot to the nearest edge of its name
const gap=(n,p)=>{const b=box(n,p);return Math.hypot(Math.max(b.x0-n.x,0,n.x-b.x1),Math.max(b.y0-n.y,0,n.y-b.y1))-n.r}
test('a name that had to stand far off comes back to its dot once there is room, and does not jump for a little',()=>{
  const n={kind:'branch',x:0,y:0,r:19,wide:68,size:14,ring:80}
  const ways=Array.from({length:12},(_,i)=>({x:Math.cos(i*Math.PI/6)*50,y:Math.sin(i*Math.PI/6)*50,r:14}))
  const far=map.placeNames([n],[n,...ways])[0]
  assert.ok(gap(n,far)>40,'the crowd pushes it out')
  const back=map.placeNames([{...n,last:far.spot}],[n,...ways.slice(0,2)])[0]
  assert.ok(gap(n,back)<=12,'stands '+Math.round(gap(n,back))+' px off')
  const next=map.placeNames([n],[n,{x:0,y:30,r:8},{x:0,y:-30,r:8},{x:40,y:0,r:8},{x:-40,y:0,r:8}])[0]
  assert.deepEqual({...map.placeNames([{...n,last:next.spot}],[n])[0]},{...next})
})
test('a name near the edge stands on the side that is in view, and is not lost when none is',()=>{
  const n={kind:'branch',x:20,y:100,r:10,wide:90,size:14,ring:50},view={x0:0,y0:0,x1:400,y1:400}
  const p=map.placeNames([n],[n],view)[0]
  assert.ok(n.x+p.x>=0&&n.x+p.x+n.wide<=400)
  assert.ok(map.placeNames([{...n,x:-500}],[],view)[0])
})
const nodes=[{id:'root',kind:'root',label:'s0',name:'shop',tone:'open',state:'open',file:'s0.md',row:'plan:s0',at:1},
  ...['a','b'].flatMap(b=>[{id:b,kind:'branch',parent:'root',name:'branch '+b},{id:b+1,kind:'plan',parent:b,name:'plan '+b,tone:'open',state:'open',file:b+'1.md',done:1,total:2,at:1}])]
async function opened(){
  const p=await page([],{maps:[{project:'shop',nodes:structuredClone(nodes),older:0}]})
  p.$('treeOpen').onclick()
  const name=text=>p.$('mapNodes').querySelectorAll('text').find(t=>t.textContent===text)
  return {...p,seen:text=>+name(text).at.opacity,press:id=>p.$('mapTree').querySelectorAll('.line').find(l=>l.dataset.id===id).onclick?.()??p.$('mapNodes').kids.find(g=>g.at['aria-label'].startsWith(nodes.find(n=>n.id===id).name)).onclick()}
}
test('names outside the selection are hidden, not faint; while a dot is pointed at the branches keep theirs',async()=>{
  const p=await opened()
  assert.equal(p.seen('branch b'),1)
  p.press('a')
  assert.equal(p.seen('branch a'),1)
  assert.equal(p.seen('branch b'),0)
  assert.equal(p.seen('plan b'),0)
  p.$('mapFit').onclick()
  const root=p.$('mapNodes').kids[0];root.onclick()
  assert.equal(p.seen('branch b'),1)
  const dot=p.$('mapNodes').kids.find(g=>g.at['aria-label'].startsWith('plan a'))
  dot.onmouseenter()
  assert.equal(p.seen('plan a'),1)
  assert.equal(p.seen('branch b'),1)
  assert.equal(p.seen('plan b'),0)
})
test('Fit all brings every dot into view and keeps the selection',async()=>{
  const p=await opened(),view=()=>p.$('mapView').at.transform,all=view()
  p.press('a')
  assert.notEqual(view(),all)
  p.$('mapFit').onclick()
  assert.equal(view(),all)
  assert.equal(p.$('mapSide').querySelector('h2').textContent,'branch a')
})
test('the details have one main button',async()=>{
  const p=await opened()
  assert.deepEqual(p.$('mapSide').querySelectorAll('.primary').map(b=>b.textContent),['Continue in terminal'])
})
test('a dot says with a sign too that its plan waits for the person',async()=>{
  const p=await page([],{maps:[{project:'shop',nodes:structuredClone(nodes).map(n=>n.id==='b1'?{...n,tone:'ask',state:'waits for an answer'}:n),older:0}]})
  p.$('treeOpen').onclick()
  const g=p.$('mapNodes').kids
  for(const n of g)if(n.dataset.tone)assert.equal(n.querySelectorAll('.sign').length,n.dataset.tone==='ask'?1:0,n.at['aria-label'])
  assert.ok(g.some(n=>n.dataset.tone==='ask'))
})
// the name a person knows is the chat's, as the Work list shows it. The file's name often differs
const found=p=>p.$('mapTree').querySelectorAll('.line').filter(l=>{for(let e=l;e;e=e.up)if(e.hidden)return false;return true}).map(l=>l.dataset.id)
test('the map finds a plan by the name of any of its chats, in the tree and on the graph',async()=>{
  const chats=['Night-Prices-2','night-prices-1'].map((name,i)=>({id:'c'+i,name,at:1}))
  const p=await page([{id:'plan:a1',project:'shop',title:'t',file:'a1.md',at:1,chats}],{maps:[{project:'shop',nodes:structuredClone(nodes).map(n=>n.id==='a1'?{...n,row:'plan:a1'}:n),older:0}]})
  p.$('treeOpen').onclick()
  for(const q of ['night-prices-2','NIGHT-prices-1']){
    p.type('mapFind',q)
    assert.deepEqual(found(p),['a','a1'],q)
    assert.deepEqual(p.$('mapNodes').kids.filter(g=>!g.className.split(' ').includes('dim')).map(g=>g.at['aria-label']),['plan a, open'],q)
  }
  p.type('mapFind','a1.md')
  assert.deepEqual(found(p),['a','a1'])
})
test('a search with no hit says so, and the words go with the search',async()=>{
  const p=await opened(),says=()=>p.$('mapNone')?.textContent??''
  assert.equal(says(),'')
  p.type('mapFind','nowhere')
  assert.deepEqual(found(p),[])
  assert.match(says(),/^No match on this map/)
  p.type('mapFind','plan a')
  assert.equal(says(),'')
  // the main plan is the middle dot alone, it has no line in the tree
  p.type('mapFind','s0.md')
  assert.equal(says(),'')
  p.type('mapFind','nowhere')
  p.type('mapFind','')
  assert.equal(says(),'')
})
test('the map says how many plans with open work it leaves out',async()=>{
  const said=async more=>{const p=await page([],{maps:[{project:'shop',nodes:structuredClone(nodes),older:0,...more}]});p.$('treeOpen').onclick();return p.$('mapSide').textContent}
  assert.match(await said({unplaced:3}),/3 plans with open work not shown: they have no Parent line/)
  assert.match(await said({unplaced:1}),/1 plan with open work not shown: it has no Parent line/)
  assert.doesNotMatch(await said({unplaced:0}),/not shown/)
})
