import test from 'node:test'
import assert from 'node:assert/strict'
import { graphForces } from './graph.mjs'

// the shape of a real map: a middle, branches of very different sizes, plans under plans
function sample(count){
  const nodes=[{x:0,y:0,r:16}],links=[]
  for(let i=1;i<count;i++){
    const up=i<=12?0:i%3===0?13+(i*7)%Math.max(1,i-13):1+(i*i)%12
    const a=nodes[Math.min(up,i-1)],t=i*2.4
    const n={x:a.x+Math.cos(t)*60,y:a.y+Math.sin(t)*60,r:i<=12?11:4+i%5}
    nodes.push(n);links.push({a,b:n,length:i<=12?120:a.r+n.r+24})
  }
  return {nodes,links}
}
const rest=sim=>{let steps=1;while(sim.step()&&steps<2000)steps++;return steps}
const pairs=(nodes,fn)=>{for(let i=0;i<nodes.length;i++)for(let j=i+1;j<nodes.length;j++)fn(nodes[i],nodes[j])}

test('a map of 250 comes to rest, no dot lies on another and none is far off',()=>{
  const {nodes,links}=sample(250)
  const steps=rest(graphForces(nodes,links))
  assert.ok(steps<400,steps+' steps')
  for(const n of nodes)assert.ok(Number.isFinite(n.x)&&Number.isFinite(n.y))
  pairs(nodes,(a,b)=>assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>=a.r+b.r,'two dots touch'))
  assert.ok(Math.max(...nodes.map(n=>Math.hypot(n.x,n.y)))<1200)
  const long=links.map(l=>Math.hypot(l.a.x-l.b.x,l.a.y-l.b.y)).sort((a,b)=>a-b)
  assert.ok(long[125]<130,'median line '+long[125])
})
test('the same map lands on the same places',()=>{
  const [a,b]=[sample(60),sample(60)]
  rest(graphForces(a.nodes,a.links));rest(graphForces(b.nodes,b.links))
  assert.deepEqual(a.nodes.map(n=>[n.x,n.y]),b.nodes.map(n=>[n.x,n.y]))
})
test('a held dot stays under the pointer and the ones tied to it follow',()=>{
  const {nodes,links}=sample(30)
  const sim=graphForces(nodes,links)
  rest(sim)
  const {a:n,b:near}=links.find(l=>l.a!==nodes[0]),before=Math.hypot(near.x-900,near.y)
  n.hold={x:900,y:0};sim.warm(.4)
  rest(sim)
  assert.deepEqual([n.x,n.y],[900,0])
  assert.ok(Math.hypot(near.x-900,near.y)<before/2)
})
test('dots on one place part, one dot alone stays',()=>{
  const nodes=[0,1,2].map(()=>({x:5,y:5,r:6}))
  rest(graphForces(nodes,[]))
  pairs(nodes,(a,b)=>assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>=12))
  const one=[{x:0,y:0,r:6}]
  rest(graphForces(one,[]))
  assert.deepEqual([one[0].x,one[0].y],[0,0])
})
