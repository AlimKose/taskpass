// Where each project stands around the person, and on which side of its dot the name is: away from the middle, so its own line
// never meets it. Each project has a slice of the circle as wide as its dot and name, so no other line does either.
// The more time a project took, the larger and the nearer it stands; when the slices do not fit, all move out
export function placesAround(list){
  const most=list[0].sum,TURN=2*Math.PI,slot=(a,b)=>{const d=(a-b)%TURN;return d>Math.PI?d-TURN:d<-Math.PI?d+TURN:d}
  const all=list.map((p,i)=>{const part=Math.sqrt(p.sum/most),label=p.name.length>22?p.name.slice(0,21)+'…':p.name;return {p,part,label,size:9+part*29,half:Math.max(label.length*3.8,24)+4,turn:i*2.4%TURN}})
  // neighbours of unlike size, the first one on top
  const order=[...all].sort((a,b)=>a.turn-b.turn)
  const stand=(d,angle,far)=>{
    const l=(75+d.size+(1-d.part)*75)*far
    d.x=Math.cos(angle)*l;d.y=Math.sin(angle)*l
    const up=d.y<0,y=up?d.y-d.size-36:d.y+d.size+2
    d.box={x0:d.x-d.half,x1:d.x+d.half,y0:y,y1:y+34}
    const round=Math.asin(d.size/l),turns=[-round,round]
    for(const bx of [d.box.x0,d.box.x1])for(const by of [d.box.y0,d.box.y1])turns.push(slot(Math.atan2(by,bx),angle))
    d.from=angle+Math.min(...turns);d.to=angle+Math.max(...turns)
  }
  // true = all stand with this gap between them
  const fits=(far,gap)=>{
    let end=-Infinity,first=0
    for(const d of order){
      let angle=end===-Infinity?-Math.PI/2:Math.max(end,order[0].from)
      stand(d,angle,far)
      if(end===-Infinity)first=d.from
      else while(d.from<end+gap){angle+=.01;stand(d,angle,far);if(angle>TURN*2)return false}
      end=d.to
    }
    return order.length<2||end+gap<=first+TURN
  }
  let far=.7,gap=.03
  while(!fits(far,gap)&&far<6)far*=1.03
  while(gap<TURN&&fits(far,gap+.02))gap+=.02
  fits(far,gap)
  return all
}
// The Hours page: the person in the middle, the projects around, and a heat map of projects by day. It is put into the page as text,
// so it uses nothing from outside its own body but what it is given.
export function homePage({$,node,btn,hours,now,placesAround,open}){
  const NS='http://www.w3.org/2000/svg'
  const svg=(tag,attributes={},text)=>{const e=document.createElementNS(NS,tag);for(const k in attributes)e.setAttribute(k,attributes[k]);if(text!=null)e.textContent=text;return e}
  const DAY=86400000,WHO=['You','Claude'],SPANS=[7,30,90],SHOWN=16,STEPS=[.5,1.5,3,5]
  const still=matchMedia('(prefers-reduced-motion: reduce)').matches
  let who=0,span=30,drawn=false
  const today=Date.parse(hours.zone?new Intl.DateTimeFormat('en-CA',{timeZone:hours.zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(now):new Date(now).toISOString().slice(0,10))
  const said=h=>(h<10?Math.round(h*10)/10:Math.round(h))+' h'
  const date=(t,options)=>new Date(t).toLocaleDateString('en-GB',{timeZone:'UTC',...options})
  const heat=h=>h<=0?0:1+STEPS.filter(s=>h>s).length
  function choice(list,value,pick,label){
    const g=node('div',null,'choice');g.setAttribute('role','group');g.setAttribute('aria-label',label)
    for(const [key,text] of list){const b=btn(text,()=>{pick(key);draw()});b.setAttribute('aria-pressed',String(key===value));g.append(b)}
    return g
  }
  // a project pointed at or focused lights up in the circle and in the table
  function pair(e,name){
    e.dataset.name=name
    const light=on=>{for(const x of $('home').querySelectorAll('[data-name]'))if(x.dataset.name===name)x.classList.toggle('lit',on)}
    for(const [type,on] of [['mouseenter',true],['focusin',true],['mouseleave',false],['focusout',false]])e.addEventListener(type,()=>light(on))
  }
  // a month begins with its name; a narrow table leaves out the thin ones
  function dayHead(d,i,days){
    const at=new Date(d.at),day=at.getUTCDate(),month=date(d.at,{month:'short'}),monday=at.getUTCDay()===1
    const th=node('th',span===7?date(d.at,{weekday:'short',day:'numeric'}):span===30?day===1?month:day:!monday?'':day<=7||i<7?day+' '+month:day)
    if(span===30&&(day%3!==1||day===31))th.className='thin'
    th.title=d.name
    return th
  }
  function around(list){
    const dots=placesAround(list.slice(0,SHOWN))
    const s=svg('svg',{id:'around',role:'group','aria-label':'Projects by hours'})
    const x0=Math.min(-60,...dots.map(d=>d.box.x0)),x1=Math.max(60,...dots.map(d=>d.box.x1)),y0=Math.min(-60,...dots.map(d=>Math.min(d.box.y0,d.y-d.size))),y1=Math.max(60,...dots.map(d=>Math.max(d.box.y1,d.y+d.size)))
    s.setAttribute('viewBox',[x0-8,y0-8,x1-x0+16,y1-y0+16].join(' '))
    for(const d of dots)s.append(d.line=svg('line',{class:'tie','stroke-width':1+d.part*4}))
    const you=svg('g',{class:'me'})
    you.append(svg('circle',{r:30}),svg('text',{y:5},'You'))
    s.append(you)
    for(const d of dots){
      const g=svg('g',d.p.plans?{class:'project',tabindex:0,role:'button','aria-label':d.p.name+', '+said(d.p.sum)+'. Show its work'}:{class:'project plain'})
      const c=svg('circle',{r:d.size});c.dataset.heat=Math.max(1,Math.ceil(d.part*5))
      g.append(svg('title',{},d.p.name+' · '+said(d.p.sum)+(d.p.plans?'':' · no plans on the board')),c,svg('text',{class:'name',y:d.y<0?-d.size-22:d.size+15},d.label),svg('text',{y:d.y<0?-d.size-7:d.size+30},said(d.p.sum)))
      pair(g,d.p.name)
      let x=d.x,y=d.y,frame=0
      const move=()=>{g.setAttribute('transform','translate('+x+' '+y+')');d.line.setAttribute('x2',x);d.line.setAttribute('y2',y)}
      // a dot that was pulled away glides back to its place
      const back=()=>{
        const near=still||Math.hypot(d.x-x,d.y-y)<.5
        x=near?d.x:x+(d.x-x)*.2;y=near?d.y:y+(d.y-y)*.2
        move();frame=near||!s.isConnected?0:requestAnimationFrame(back)
      }
      move()
      let moved=false
      g.onclick=()=>{if(!moved&&d.p.plans)open(d.p.name)}
      g.onkeydown=e=>{if(d.p.plans&&(e.key==='Enter'||e.key===' ')){e.preventDefault();open(d.p.name)}}
      g.onpointerdown=e=>{
        if(e.button)return
        moved=false;cancelAnimationFrame(frame)
        const scale=s.getScreenCTM().a,px=e.clientX,py=e.clientY,a=x,b=y
        const go=v=>{
          const dx=v.clientX-px,dy=v.clientY-py
          if(Math.hypot(dx,dy)>3)moved=true
          if(moved){x=a+dx/scale;y=b+dy/scale;move()}
        }
        const stop=()=>{removeEventListener('pointermove',go);removeEventListener('pointerup',stop);removeEventListener('pointercancel',stop);back()}
        addEventListener('pointermove',go);addEventListener('pointerup',stop);addEventListener('pointercancel',stop)
      }
      s.append(g)
    }
    return s
  }
  function table(list,days){
    const t=node('table',null,'heat days'+span),head=node('tr'),body=node('tbody')
    head.append(node('th','Project'))
    head.append(...days.map(dayHead))
    head.append(node('th','Hours'))
    for(const p of list){
      const tr=node('tr'),th=node('th')
      pair(tr,p.name)
      th.append(p.plans?btn(p.name,()=>open(p.name)):node('span',p.name));th.firstChild.title=p.plans?'Show the work of '+p.name:'No plans on the board'
      tr.append(th)
      for(const d of days){
        const h=(p.days[d.key]?.[who]??0)/60,td=node('td')
        td.dataset.heat=heat(h);td.title=p.name+' · '+d.name+' · '+(h?said(h):'no time');td.setAttribute('aria-label',h?said(h):'none')
        tr.append(td)
      }
      tr.append(node('td',said(p.sum),'sum'));body.append(tr)
    }
    const thead=node('thead');thead.append(head);t.append(thead,body)
    return t
  }
  function draw(){
    const days=Array.from({length:span},(_,i)=>{const at=today-(span-1-i)*DAY;return {at,key:new Date(at).toISOString().slice(0,10),name:date(at,{weekday:'short',day:'numeric',month:'short'})}}).filter(d=>!hours.since||span<90||d.key>=hours.since)
    const count=i=>hours.projects.map(p=>({...p,sum:days.reduce((s,d)=>s+(p.days[d.key]?.[i]??0),0)/60})).filter(p=>p.sum>0).sort((a,b)=>b.sum-a.sum)
    const list=count(who),total=i=>count(i).reduce((s,p)=>s+p.sum,0)
    const bar=node('div',null,'homebar'),had=hours.since?days.filter(d=>d.key>=hours.since).length:span
    const time=had<span?'in the '+(had===1?'day':had+' days')+' since '+date(Date.parse(hours.since),{day:'numeric',month:'long'}):'in '+span+' days'
    bar.append(node('h2',list.length?said(total(who))+(who?' of work by Claude':' of your time')+' '+time:'No hours in these '+span+' days'),
      choice(WHO.map((w,i)=>[i,w]),who,v=>who=v,'Whose hours'),choice(SPANS.map(n=>[n,n+' days']),span,v=>span=v,'Days'))
    const out=[bar]
    if(list.length){
      const both=node('div',null,'both'),left=node('section'),right=node('section')
      left.append(around(list))
      if(list.length>SHOWN)left.append(node('p',(list.length-SHOWN)+' more with less time are in the table.','note'))
      const key=node('p',null,'scale'),scroll=node('div',null,'scroll')
      key.append('0')
      for(let i=0;i<=5;i++){const c=node('i');c.dataset.heat=i;c.title=i===0?'no time':i===5?'more than '+STEPS[3]+' h a day':'up to '+STEPS[i-1]+' h a day';key.append(c)}
      key.append('more than '+STEPS[3]+' h a day')
      scroll.append(table(list,days))
      right.append(scroll,key)
      both.append(left,right);out.push(both)
    }
    out.push(node('p',(who?'Counts each quarter of an hour in which a chat of the project was at work. Chats side by side count for each project, so the sum can be above the clock.'
      :'Counts each quarter of an hour in which you wrote to a chat, shared when you wrote to more than one project. Reading without writing is not seen.')
      +(hours.since?' Since '+date(Date.parse(hours.since),{day:'numeric',month:'long',year:'numeric'})+', days in '+hours.zone+'.':''),'note'))
    $('home').replaceChildren(...out)
  }
  return ()=>{if(!drawn){drawn=true;draw()}}
}
const HEAT=[0,1,2,3,4,5]
export const homeCss=`
/* it stands on the head picture, so it has the colours of the night in both looks */
.homebar{position:relative;color-scheme:dark;color:var(--c-text);display:flex;flex-wrap:wrap;align-items:center;gap:10px 16px;margin:6px 0 24px}
.homebar h2{margin:0 auto 0 0;font:550 27px/1.2 "Segoe UI Variable Display","Segoe UI",sans-serif;letter-spacing:-.7px}
.choice{display:flex;gap:2px;padding:3px;border-radius:12px;background:color-mix(in srgb,var(--c-n-glass) 88%,transparent);border:1px solid color-mix(in srgb,var(--c-n-star) 20%,transparent)}
.choice button{height:32px;padding:0 13px;border-radius:9px;font-size:13px;color:var(--dim)}
.both{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:18px;align-items:start}
.both section:last-child{container-type:inline-size}
@container(max-width:800px){.heat .thin{color:transparent}}
.both section{border-radius:20px;padding:16px;min-width:0}
#around{width:100%;height:min(64vh,600px);touch-action:none;user-select:none}
#around text{fill:var(--c-dim);font-size:12px;text-anchor:middle;pointer-events:none}
#around .name{fill:var(--c-text);font-size:13px;font-weight:600}
#around .tie{stroke:var(--c-link);stroke-opacity:.75}
#around .me circle{fill:var(--c-n-go);stroke:var(--c-heatrim);stroke-width:1.5;filter:drop-shadow(0 0 14px var(--c-n-edge))}#around .me text{fill:var(--c-onfill);font-size:15px;font-weight:600}
#around .project{cursor:pointer;outline:none}#around .plain{cursor:grab}
#around .project circle{stroke:var(--c-heatrim);stroke-width:1.5;filter:drop-shadow(0 0 9px color-mix(in srgb,var(--c-heat3) 60%,transparent))}
#around .lit circle,#around .project:focus-visible circle{stroke:var(--c-text);stroke-width:3}
.heat .lit th,.heat .lit .sum{background:var(--c-hover)}
.scroll{overflow-x:auto}
.heat{border-collapse:separate;border-spacing:2px;width:100%;table-layout:fixed;font-size:12px}
.heat th{font-weight:400;color:var(--dim);padding:0;height:22px;white-space:nowrap}
.heat thead th{font-variant-numeric:tabular-nums}
.heat th:first-child{width:150px;text-align:left;overflow:hidden;text-overflow:ellipsis}
.heat th:last-child,.heat .sum{width:52px;text-align:right;font-variant-numeric:tabular-nums}
.heat .sum{color:var(--c-text);font-weight:600}
.heat tbody th button{font-size:13px;padding:2px 5px 2px 0;max-width:100%;overflow:hidden;text-overflow:ellipsis;color:var(--c-text)}
.heat tbody th span{font-size:13px}
.heat tbody th button:hover{color:var(--b);background:none;text-decoration:underline}
.heat td[data-heat]{height:22px;border-radius:4px;padding:0}
.heat td[data-heat]:hover{outline:2px solid var(--c-text);outline-offset:-1px}
.days90 thead th{overflow:visible}.days90 td[data-heat]{border-radius:2px}.days90{border-spacing:1px 2px}
${HEAT.map(i=>`td[data-heat="${i}"],i[data-heat="${i}"]{background:var(--c-heat${i})}#around [data-heat="${i}"]{fill:var(--c-heat${i})}`).join('\n')}
.scale{display:flex;align-items:center;gap:4px;margin:12px 0 0;font-size:12px;color:var(--dim)}
.scale i{width:14px;height:14px;border-radius:4px}
#home .note{font-size:12px;color:var(--dim);margin:12px 0}
@media(max-width:1400px){.both{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}}
@media(max-width:1100px){.both{grid-template-columns:minmax(0,1fr)}}
`
