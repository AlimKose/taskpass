// The forces of the plan map: dots push each other away, a line pulls its two ends to its length, a weak pull keeps all of it
// together. The same scheme as d3-force (https://d3js.org/d3-force). It is put into the page as text, so it uses nothing from
// outside its own body. nodes { x, y, r, hold? }, links { a, b, length }. hold = the place a pointer keeps the dot at
export function graphForces(nodes,links,heat=1){
  const ties=new Map(nodes.map(n=>[n,0]))
  for(const {a,b} of links){ties.set(a,ties.get(a)+1);ties.set(b,ties.get(b)+1)}
  for(const n of nodes){n.vx=0;n.vy=0;n.push=45+n.r*7}
  return {
    warm(to){heat=Math.max(heat,to)},
    // one step of time. false = at rest
    step(){
      heat*=.98
      for(const {a,b,length} of links){
        const dx=b.x+b.vx-a.x-a.vx||.01,dy=b.y+b.vy-a.y-a.vy||.01,d=Math.hypot(dx,dy)
        const f=(d-length)/d*heat/Math.min(ties.get(a),ties.get(b)),share=ties.get(a)/(ties.get(a)+ties.get(b))
        b.vx-=dx*f*share;b.vy-=dy*f*share;a.vx+=dx*f*(1-share);a.vy+=dy*f*(1-share)
      }
      for(let i=0;i<nodes.length;i++)for(let j=i+1;j<nodes.length;j++){
        const a=nodes[i],b=nodes[j]
        let dx=b.x-a.x,dy=b.y-a.y,q=dx*dx+dy*dy
        // two on one place: apart in a direction of their own, the same one each time
        if(q<.01){dx=Math.cos(i+j*2.4)*.1;dy=Math.sin(i+j*2.4)*.1;q=.01}
        const far=q<490000?heat/Math.max(q,100):0,d=Math.sqrt(q),near=a.r+b.r+7
        const hit=d<near?(near-d)/d*.4:0
        a.vx-=dx*(b.push*far+hit);a.vy-=dy*(b.push*far+hit)
        b.vx+=dx*(a.push*far+hit);b.vy+=dy*(a.push*far+hit)
      }
      for(const n of nodes){
        if(n.hold){n.x=n.hold.x;n.y=n.hold.y;n.vx=n.vy=0;continue}
        n.vx=(n.vx-n.x*.045*heat)*.6;n.vy=(n.vy-n.y*.045*heat)*.6
        n.x+=n.vx;n.y+=n.vy
      }
      return heat>.012
    }
  }
}
