// Where names stand, the ones that matter most first, all in pixels of the screen: on no dot and on no name before it, null = no room.
// A plan's stands beside its dot, on the side that faces away from what it hangs on (out = the left one). Any other stands close to
// its dot or, when plans stand all around, just outside them (ring = how far they reach). last = the spot it had, kept while it is
// free and no other is more than one step nearer, so names do not jump and none stays far off; first = shown even with no room; view = what is in sight, a spot inside it goes first. It is put into the page as text, so it uses nothing from outside
export function placeNames(names,dots,view){
  const taken=[]
  return names.map(n=>{
    const {r,wide:w}=n,up=n.size*.8,low=n.size*.25,spots=[]
    if(n.kind==='plan'){spots.push([r+5,4],[-r-5-w,4]);if(n.out)spots.reverse()}
    else for(let far=0;far<=(n.ring??0)+24;far+=8){
      const d=r+far,s=d*.72
      spots.push([-w/2,d+up+4],[-w/2,-d-low-4],[d+6,5],[-d-6-w,5],[s+4,s+up],[-s-4-w,s+up],[s+4,-s-low],[-s-4-w,-s-low])
    }
    const box=([x,y])=>({x0:n.x+x-3,x1:n.x+x+w+3,y0:n.y+y-up-1,y1:n.y+y+low+1})
    const free=spot=>{
      const b=box(spot)
      return !taken.some(t=>b.x0<t.x1&&b.x1>t.x0&&b.y0<t.y1&&b.y1>t.y0)&&
        !dots.some(d=>{const x=Math.max(b.x0-d.x,0,d.x-b.x1),y=Math.max(b.y0-d.y,0,d.y-b.y1);return x*x+y*y<d.r*d.r})
    }
    const good=spot=>{const b=box(spot);return (!view||b.x0>=view.x0&&b.x1<=view.x1&&b.y0>=view.y0&&b.y1<=view.y1)&&free(spot)}
    // eight spots to a step away from the dot
    const step=i=>Math.floor(i/8)
    let i=spots.findIndex(good)
    if(i>=0&&spots[n.last]&&step(n.last)<=step(i)+1&&good(spots[n.last]))i=n.last
    if(i<0)i=spots.findIndex(free)
    if(i<0&&n.first)i=0
    if(i<0)return null
    taken.push(box(spots[i]))
    return {x:spots[i][0],y:spots[i][1],spot:i}
  })
}

// The plan map in the page: one project as a tree that folds, a graph that moves, and what a plan offers. It is put into the page as
// text, so it uses nothing from outside its own body but what it is given. The page's policy allows no style attribute in markup:
// colours go by data-tone, places and sizes by attributes of the drawing.
export function planMap({$,node,btn,maps,actions,graphForces,placeNames}){
  const NS='http://www.w3.org/2000/svg'
  const svg=(tag,attributes={},text)=>{const e=document.createElementNS(NS,tag);for(const k in attributes)e.setAttribute(k,attributes[k]);if(text!=null)e.textContent=text;return e}
  const TONES=['ask','open','hold','done'],SAY={ask:'waiting for you',open:'open',hold:'on hold',done:'done'}
  const SIZE={root:16,branch:14,sub:12,plan:12}
  const plural=n=>n+(n===1?' plan':' plans')
  const still=matchMedia('(prefers-reduced-motion: reduce)').matches
  let map,byId,below,shown=[],lines=[],chosen=null,over=null,lit=null,picked=null
  // aim = the dots the view keeps in sight, null once the person moved it
  let sim,hot=false,frame=0,zoom={k:1,x:0,y:0},aim=null
  const opened=new Set()
  const kids=id=>below.get(id)??[]
  const under=id=>kids(id).flatMap(n=>[n,...under(n.id)])
  // a branch that is a plan of its own counts as one
  const plansOf=n=>[n,...under(n.id)].filter(x=>x.tone)
  const count=(list,t)=>list.filter(n=>n.tone===t).length
  const spread=list=>TONES.filter(t=>count(list,t)).map(t=>count(list,t)+' '+SAY[t]).join(', ')||'No plans'
  // a finished plan stays while an unfinished one hangs on it
  const visible=n=>n.kind!=='plan'||n.tone!=='done'||$('mapDone').checked||under(n.id).some(x=>x.tone!=='done')
  const low=s=>s.toLocaleLowerCase('en')
  const isId=n=>/^[a-z][a-z0-9]*$/i.test(n.label??'')
  const called=n=>n.kind!=='plan'&&isId(n)?n.label+' '+n.name:n.name
  // a person knows a plan by its chat too, the name the Work list shows
  const words=n=>low([called(n),n.file??'',...actions.chats(n)].join(' '))
  // on the graph a name goes without its date
  const short=s=>{const t=s.replace(/-20\d\d-\d\d(-\d\d)?$/,'')||s;return t.length>30?t.slice(0,29)+'…':t}

  // Each branch starts in a slice of its own, as wide as what hangs on it, so few lines cross. A dot that has a place keeps it
  function seed(){
    const size=new Map(),weigh=n=>{let s=1;for(const k of kids(n.id))if(visible(k))s+=weigh(k);size.set(n,s);return s}
    const put=(n,m,turn,wide)=>{
      if(n.x===undefined){n.x=m?m.x+Math.cos(turn)*80:0;n.y=m?m.y+Math.sin(turn)*80:0}
      const list=kids(n.id).filter(visible),all=list.reduce((s,k)=>s+size.get(k),0)
      let at=turn-wide/2
      for(const k of list){const part=wide*size.get(k)/all;put(k,n,at+part/2,part);at+=part}
    }
    const root=byId.get('root')
    weigh(root);put(root,null,-Math.PI/2,2*Math.PI)
  }
  function place(heat){
    shown=map.nodes.filter(visible)
    seed()
    lines=shown.filter(n=>n.parent).map(n=>{const m=byId.get(n.parent);return {a:m,b:n,length:m.r+n.r+(n.kind==='branch'?95:n.kind==='sub'?55:26)}})
    sim=graphForces(shown,lines,heat);hot=true
  }
  function draw(){
    $('mapLinks').replaceChildren(...lines.map(l=>l.b.line=svg('line',{class:'link'})))
    $('mapNodes').replaceChildren(...shown.map(n=>{
      const g=n.g=svg('g',{class:'node '+n.kind,tabindex:0,role:'button','aria-label':called(n)+(n.state?', '+n.state:'')})
      if(n.tone)g.dataset.tone=n.tone
      n.ring=null
      if(n.kind==='plan'&&n.total&&n.tone!=='done'){
        const r=n.r+2.6,c=2*Math.PI*r
        n.ring=svg('g',{class:'ring'})
        n.ring.append(svg('circle',{r}),svg('circle',{class:'arc',r,'stroke-dasharray':c*n.done/n.total+' '+c,transform:'rotate(-90)'}))
        g.append(n.ring)
      }
      // the clear circle makes a small dot easy to hit
      g.append(svg('circle',{class:'hit',r:n.r+6}),svg('circle',{class:'dot',r:n.r}),...(n.tone==='ask'?[svg('text',{class:'sign','font-size':n.r*1.4,y:n.r*.5},'?')]:[]),n.tag=svg('text',{'font-size':SIZE[n.kind]},short(called(n))))
      g.onmouseenter=g.onfocus=()=>{over=n;light()}
      g.onmouseleave=g.onblur=()=>{if(over===n&&!n.hold){over=null;light()}}
      g.onclick=()=>{if(!g.moved)choose(n,true)}
      g.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();choose(n,true)}}
      g.onpointerdown=e=>{
        if(e.button)return
        e.stopPropagation();g.moved=false
        const x=e.clientX,y=e.clientY,a=n.x,b=n.y
        hold(v=>{
          const dx=(v.clientX-x)/zoom.k,dy=(v.clientY-y)/zoom.k
          if(Math.hypot(dx,dy)*zoom.k>3)g.moved=true
          if(g.moved){aim=null;n.hold={x:a+dx,y:b+dy};sim.warm(.3);hot=true;run()}
        },()=>{n.hold=undefined;if(!g.matches(':hover')&&over===n){over=null;light()}})
      }
      return g
    }))
    for(const n of shown)n.wide=n.tag.getComputedTextLength()
  }
  // Names keep their size on the screen and stand where placeNames finds room. A plan's comes up as one gets nearer or its dot is lit.
  // What does not belong to the selection has no name; while a dot is pointed at the branches keep theirs
  function names(){
    const k=zoom.k,near=Math.max(0,Math.min(1,(k-1.2)/.5)),few=lit&&lit.size<60
    const rank=n=>n===over?0:n===chosen?1:n.kind!=='plan'?2:(lit?.has(n)?3:8)+TONES.indexOf(n.tone)
    const want=n=>n===over||n===chosen?1:lit&&!lit.has(n)&&!(over&&n.kind!=='plan'&&(!picked||picked.has(n)))?0:n.kind!=='plan'||few?1:near
    const dots=shown.map(n=>({x:n.x*k,y:n.y*k,r:(n.r+(n.ring&&near?3.3:0))*k}))
    const live=shown.filter(n=>want(n)>0).sort((a,b)=>rank(a)-rank(b))
    // the farthest plan that hangs right on it: a branch's name may stand outside its plans
    const ring=n=>Math.max(0,...kids(n.id).filter(x=>x.kind==='plan'&&x.g&&visible(x)).map(x=>Math.hypot(x.x-n.x,x.y-n.y)+x.r))*k
    const b=$('mapSvg').getBoundingClientRect(),places=placeNames(live.map(n=>({kind:n.kind,x:n.x*k,y:n.y*k,r:(n.r+(n.ring&&near?3.3:0))*k,wide:n.wide,size:SIZE[n.kind],first:n===over||n===chosen,last:n.spot,
      ...(n.kind==='plan'?{out:n.x<byId.get(n.parent).x}:{ring:ring(n)})})),dots,{x0:-zoom.x,y0:-zoom.y,x1:b.width-zoom.x,y1:b.height-zoom.y})
    for(const n of shown){n.tag.setAttribute('opacity',0);n.ring?.setAttribute('opacity',near)}
    live.forEach((n,i)=>{
      const p=places[i];n.spot=p?.spot
      if(p){n.tag.setAttribute('transform','scale('+1/k+') translate('+p.x+' '+p.y+')');n.tag.setAttribute('opacity',want(n))}
    })
  }
  // follows a pressed pointer until it is let go or taken away
  function hold(go,end){
    const stop=()=>{removeEventListener('pointermove',go);removeEventListener('pointerup',stop);removeEventListener('pointercancel',stop);end?.()}
    addEventListener('pointermove',go);addEventListener('pointerup',stop);addEventListener('pointercancel',stop)
  }
  function move(){
    for(const n of shown)n.g.setAttribute('transform','translate('+n.x.toFixed(2)+' '+n.y.toFixed(2)+')')
    for(const {a,b} of lines)for(const [k,v] of [['x1',a.x],['y1',a.y],['x2',b.x],['y2',b.y]])b.line.setAttribute(k,v.toFixed(2))
    names()
  }
  function apply(){
    $('mapView').setAttribute('transform','translate('+zoom.x+' '+zoom.y+') scale('+zoom.k+')')
    names()
  }
  function sight(list){
    const b=$('mapSvg').getBoundingClientRect()
    if(!b.width||!list.length)return null
    const xs=list.map(n=>n.x),ys=list.map(n=>n.y),x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys)
    const k=Math.max(.15,Math.min(2.4,Math.max(80,b.width-150)/(x1-x0+40),Math.max(80,b.height-110)/(y1-y0+40)))
    return {k,x:b.width/2-(x0+x1)/2*k,y:b.height/2-(y0+y1)/2*k}
  }
  // moves the view to what it aims at, in one go or a part of the way. false = it is there
  function look(whole){
    const to=aim&&sight(aim)
    if(!to)return false
    const far=Math.abs(to.k/zoom.k-1)>.004||Math.hypot(to.x-zoom.x,to.y-zoom.y)>.6
    const part=whole||!far?1:.16
    zoom={k:zoom.k+(to.k-zoom.k)*part,x:zoom.x+(to.x-zoom.x)*part,y:zoom.y+(to.y-zoom.y)*part}
    apply()
    return part<1
  }
  // frames are asked for only while something moves. A very large map, or a person who wants no motion, gets the settled one
  function run(whole){
    if(still||shown.length>1500){while(hot)hot=sim.step();move();look(true);return}
    if(whole)look(true)
    if(!frame)frame=requestAnimationFrame(tick)
  }
  function tick(){
    frame=0
    if(!$('tree').open)return
    if(hot){hot=sim.step();move()}
    if(look()||hot)frame=requestAnimationFrame(tick)
  }
  function light(){
    const q=low($('mapFind').value.trim())
    let on=null
    if(q)on=new Set(shown.filter(n=>n.words.includes(q)))
    else if(chosen&&chosen.kind!=='root'){on=new Set([chosen,...under(chosen.id)]);for(let n=chosen;n.parent;){n=byId.get(n.parent);on.add(n)}}
    picked=on
    if(over)on=new Set([over,...kids(over.id),...(over.parent?[byId.get(over.parent)]:[])])
    lit=on
    for(const n of shown){
      const isLit=!!on&&on.has(n)
      n.g.classList.toggle('dim',!!on&&!isLit);n.g.classList.toggle('show',n===over||n===chosen);n.g.classList.toggle('chosen',n===chosen)
      if(n.line){const tied=isLit&&on.has(byId.get(n.parent))&&(!!over||!q);n.line.classList.toggle('lit',tied);n.line.classList.toggle('dim',!!on&&!tied)}
    }
    for(const l of document.querySelectorAll('#mapTree .line'))l.setAttribute('aria-current',String(!!chosen&&l.dataset.id===chosen.id))
    names()
  }
  function search(){
    const q=low($('mapFind').value.trim())
    // the middle dot has no line in the tree
    let hit=byId.get('root').words.includes(q)
    for(const li of document.querySelectorAll('#mapTree>ul>li'))if(sift(li,q))hit=true
    $('mapNone').textContent=hit?'':'No match on this map. The search reads the names of plans, their files and their chats.'
    light()
  }
  // a search opens what holds a hit and hides the rest. When it is cleared the tree stands as it was left
  function sift(li,q){
    let hit=li.dataset.text?.includes(q)??false
    for(const c of li.querySelectorAll(':scope>details>ul>li'))if(sift(c,q))hit=true
    li.hidden=!!q&&!hit
    const d=li.querySelector(':scope>details')
    if(d&&q){d.dataset.search='1';d.open=hit}
    else if(d&&d.dataset.search){d.open=opened.has(d.dataset.key);setTimeout(()=>delete d.dataset.search)}
    return hit
  }
  // a branch comes near, the middle shows all of it again, a plan stays where it is
  function choose(n,fromGraph){
    chosen=n===chosen&&fromGraph&&n.kind==='plan'?null:n
    if(chosen?.kind==='root')aim=shown
    else if(chosen&&chosen.kind!=='plan')aim=[chosen,...under(chosen.id).filter(x=>shown.includes(x))]
    else if(chosen&&!fromGraph&&shown.includes(chosen))aim=[chosen,byId.get(chosen.parent),...kids(chosen.id).filter(x=>shown.includes(x))]
    light();panel()
    if(fromGraph&&chosen)reveal(chosen)
    run()
  }
  function reveal(n){
    const l=[...document.querySelectorAll('#mapTree .line')].find(l=>l.dataset.id===n.id)
    if(!l)return
    for(let d=l.closest('li').parentElement.closest('details');d;d=d.parentElement.closest('details'))d.open=true
    // once the folds have opened
    setTimeout(()=>l.scrollIntoView({block:'nearest'}),220)
  }
  function panel(){
    const n=chosen||byId.get('root'),out=[node('h2',called(n))]
    const list=node('dl')
    const say=(name,value)=>{if(value)list.append(node('dt',name),node('dd',value))}
    const row=node('div',null,'actions')
    if(n.kind!=='plan'&&n.text)out.push(node('p',n.text))
    if(n.tone){
      const s=node('span',n.state,'tag');s.dataset.tone=n.tone
      out.push(s)
    }
    if(n.file)row.append(...actions.plan(map.project,n))
    if(n.tone){
      say('Steps',n.total?n.done+' of '+n.total+' done':'')
      say('Question',n.ask);say('Next',n.next);say('No place in the tree',n.why)
    }
    if(n.kind==='plan'){
      say('Part of',called(byId.get(n.parent)));say('Its parts',kids(n.id).map(x=>x.name).join(', '))
      say('File','.task/'+n.file)
      say('Last change',new Date(n.at).toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'}))
      if(n.guess)list.append(node('p','Placed by its file name. A Parent line in the plan decides otherwise.','note'))
    }else{
      if(n.kind==='root')row.append(...actions.project(map.project,!n.file))
      say('Plans',spread(plansOf(n)))
      say('Parts',kids(n.id).filter(x=>x.kind==='sub').map(called).join(', '))
      if(n.kind==='root'){
        if(map.older)list.append(node('p',plural(map.older)+' with open work not shown: untouched for more than 30 days and with no Parent line.','note'))
        if(map.unplaced)list.append(node('p',plural(map.unplaced)+' with open work not shown: '+(map.unplaced===1?'it has':'they have')+' no Parent line.','note'))
        list.append(node('p','Select a branch to come near, the middle dot to see all of it. Scroll to zoom, drag a dot or the ground.','note'))
      }
    }
    if(row.childElementCount)out.push(row)
    $('mapSide').replaceChildren(...out,list)
  }
  function outline(){
    const rank={ask:0,open:1,hold:2,done:3}
    function line(n,tag){
      const b=node(tag,null,'line')
      b.dataset.id=n.id
      if(n.kind==='plan'){
        const dot=node('i');dot.dataset.tone=n.tone
        b.append(dot,node('b',n.name),node('small',n.total?n.done+'/'+n.total:''))
        b.title=n.name+' · '+n.state+' · '+new Date(n.at).toLocaleDateString('en-GB',{day:'numeric',month:'short'})
      }else{
        const all=plansOf(n),left=all.length-count(all,'done')
        if(isId(n))b.append(node('span',n.label,'code'))
        b.append(node('b',n.name))
        if(count(all,'ask')){const dot=node('i');dot.dataset.tone='ask';b.append(dot)}
        b.append(node('small',left||''))
        b.title=called(n)+' · '+spread(all)
      }
      return b
    }
    function fold(key,head,body,cls){
      const d=node('details',null,cls),s=node('summary')
      s.append(head);d.append(s,body);d.dataset.key=key;d.open=opened.has(key)
      d.ontoggle=()=>{if(!d.dataset.search)opened[d.open?'add':'delete'](key)}
      return d
    }
    function item(n){
      const li=node('li'),inside=kids(n.id)
      li.dataset.text=n.words
      if(!inside.length){const b=line(n,'button');b.onclick=()=>choose(n);li.className='leaf';li.append(b);return li}
      const b=line(n,'span')
      b.addEventListener('click',()=>choose(n))
      li.append(fold(n.id,b,list(inside,n.id),n.kind==='plan'?'':'group'))
      return li
    }
    function list(set,key){
      const ul=node('ul'),live=set.filter(visible),old=set.filter(n=>!visible(n)),leaf=n=>n.kind==='plan'?1:0
      live.sort((a,b)=>leaf(a)-leaf(b)||(leaf(a)?rank[a.tone]-rank[b.tone]||b.at-a.at:0))
      ul.append(...live.map(item))
      if(old.length){const u=node('ul'),li=node('li');u.append(...old.map(item));li.append(fold(key+'/done',node('span',old.length+' done','line'),u,'fold'));ul.append(li)}
      return ul
    }
    const tools=node('div',null,'tools'),all=(text,open)=>btn(text,()=>{for(const d of document.querySelectorAll('#mapTree details:not(.fold)'))d.open=open})
    tools.append(node('h3',map.project),all('Open all',true),all('Close all',false))
    const none=node('p',null,'none')
    none.id='mapNone';none.setAttribute('role','status')
    $('mapTree').replaceChildren(tools,none,list(kids('root'),'root'))
  }
  function load(project){
    map=maps.find(m=>m.project===project)||maps[0]
    byId=new Map(map.nodes.map(n=>[n.id,n]))
    below=Map.groupBy(map.nodes,n=>n.parent)
    // the more hangs on a dot the larger it is
    for(const n of map.nodes){n.words=words(n);const ties=kids(n.id).length;n.r=n.kind==='root'?17:n.kind==='branch'?Math.min(15,8+Math.sqrt(ties)*1.5):n.kind==='sub'?Math.min(12,6.5+Math.sqrt(ties)*1.4):Math.min(9,4.2+Math.sqrt(ties)*1.6)}
    $('mapProject').value=map.project
    // a reload of the page comes back here
    history.replaceState(null,'','#map='+encodeURIComponent(map.project))
    chosen=over=lit=null;opened.clear()
    redraw(1)
  }
  function redraw(heat){
    lit=picked=null
    $('mapDoneText').textContent='Show done ('+count(map.nodes.filter(n=>n.kind==='plan'),'done')+')'
    place(heat);draw();outline();search();panel();move()
    aim=shown;run(heat===1)
  }
  for(const m of maps)$('mapProject').add(new Option(m.project,m.project))
  $('mapProject').onchange=()=>{$('mapFind').value='';load($('mapProject').value)}
  $('mapDone').onchange=()=>{over=null;if(chosen&&!visible(chosen))chosen=null;redraw(.6)}
  $('mapFind').oninput=search
  $('mapFit').onclick=()=>{aim=shown;run()}
  $('mapSvg').addEventListener('wheel',e=>{
    e.preventDefault()
    aim=null
    const b=$('mapSvg').getBoundingClientRect(),x=e.clientX-b.left,y=e.clientY-b.top,k=Math.max(.15,Math.min(6,zoom.k*Math.exp(-e.deltaY*.0013)))
    zoom={k,x:x-(x-zoom.x)*k/zoom.k,y:y-(y-zoom.y)*k/zoom.k};apply()
  },{passive:false})
  $('mapSvg').onpointerdown=e=>{
    if(e.button)return
    const a=e.clientX,b=e.clientY,x=a-zoom.x,y=b-zoom.y
    let moved=false
    hold(v=>{
      if(Math.hypot(v.clientX-a,v.clientY-b)>3)moved=true
      if(moved){aim=null;zoom.x=v.clientX-x;zoom.y=v.clientY-y;apply()}
    },()=>{if(!moved&&chosen){chosen=null;light();panel()}})
  }
  addEventListener('resize',()=>{if($('tree').open&&aim)run(true)})
  // the page the map was opened from, which its address hides while it is open
  let back='#work'
  $('tree').onclose=()=>history.replaceState(null,'',back)
  // the project the list is filtered to, else the one whose plans changed last
  const newest=m=>Math.max(0,...m.nodes.map(n=>n.at||0))
  return project=>{
    const known=maps.some(m=>m.project===project)
    back=location.hash.startsWith('#map=')?'#work':location.hash||'#'
    $('tree').showModal()
    if(!map||known&&project!==map.project)load(known?project:[...maps].sort((a,b)=>newest(b)-newest(a))[0].project)
    else{history.replaceState(null,'','#map='+encodeURIComponent(map.project));run()}
  }
}
export const mapCss=`
#tree{--bg:var(--c-ground);--pane:linear-gradient(155deg,color-mix(in srgb,var(--c-n-edge) 13%,transparent),transparent 42%),var(--glass);--line:light-dark(var(--c-edge),color-mix(in srgb,var(--c-n-star) 12%,transparent));--text:var(--c-text);--accent:var(--c-accent);background:none;backdrop-filter:none;width:100%;height:100%;max-width:none;max-height:none;padding:0;overflow:hidden;border:0;border-radius:0}
#tree[open]{display:grid;grid-template:auto minmax(0,1fr)/300px minmax(0,1fr) 330px}
#tree [data-tone=open]{--c:var(--c-open)}#tree [data-tone=ask]{--c:var(--c-ask)}#tree [data-tone=hold]{--c:var(--c-hold)}#tree [data-tone=done]{--c:var(--c-done)}
#tree button:hover,#tree a:hover{color:var(--text);background:var(--c-hover)}
#tree :focus-visible{outline-color:var(--accent)}
#tree .mapbar{grid-column:1/-1;display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px;padding:9px 60px 9px 18px;background:var(--pane);border-bottom:1px solid var(--line)}
#tree :is(.mapbar,#mapTree,#mapSide){backdrop-filter:blur(22px) saturate(1.5)}
@media(prefers-reduced-transparency:reduce){#tree :is(.mapbar,#mapTree,#mapSide){backdrop-filter:none}}
#tree .close{position:absolute;top:8px;right:14px;z-index:1}
#treeTitle{margin:0;font-size:16px;font-weight:600}
.mapbar label{display:flex;gap:6px;align-items:center;cursor:pointer}
#tree .mapbar select{width:auto;max-width:220px;height:36px;padding:0 29px 0 12px}
#tree #mapDone{accent-color:var(--accent)}
#mapFind{width:200px;height:36px;padding:0 12px}
#mapFit{height:36px;padding:0 13px;border-radius:10px;border:1px solid light-dark(var(--c-rim),color-mix(in srgb,var(--c-n-star) 17%,transparent));background:var(--thin)}
.key{display:flex;gap:14px;margin-left:auto;font-size:13px;color:var(--dim)}
.key span{display:inline-flex;align-items:center;gap:6px}
.key span:before{content:"";display:inline-block;width:13px;height:13px;border-radius:50%;background:var(--c);font:700 10px/13px "Segoe UI",sans-serif;text-align:center;color:var(--bg)}
/* a state has a sign as well as a colour: a question mark, a hollow dot */
.key [data-tone=ask]:before{content:"?"}.key [data-tone=hold]:before,#mapTree .line i[data-tone=hold]{background:none;box-shadow:inset 0 0 0 2.5px var(--c)}
#mapMain{position:relative;min-height:0;overflow:hidden}
#mapSvg{width:100%;height:100%;cursor:grab;touch-action:none;user-select:none}
#mapSvg:active{cursor:grabbing}
#mapSvg .link{stroke:var(--c-link);stroke-width:1.3;vector-effect:non-scaling-stroke;transition:stroke .15s,opacity .15s}
#mapSvg .link.lit{stroke:var(--accent);stroke-width:2}
#mapSvg .link.dim{opacity:.25}
#mapSvg .node{cursor:pointer;outline:none}
#mapSvg .dot,#mapSvg .ring circle{transition:fill .15s,opacity .15s}
#mapSvg .dim .dot,#mapSvg .dim .ring circle{opacity:.16}
#mapSvg .hit{fill:transparent}
#mapSvg .dot{fill:var(--c-hub)}
#mapSvg :is(.root,.branch) .dot{filter:drop-shadow(0 0 7px color-mix(in srgb,var(--c-accent) 80%,transparent))}#mapSvg .root .dot{fill:var(--c-n-go);stroke:var(--c-heatrim);stroke-width:1.5;vector-effect:non-scaling-stroke}#mapSvg .sub .dot{fill:var(--c-sub)}#mapSvg .plan .dot{fill:var(--c)}#mapSvg .plan[data-tone=hold] .dot{fill:var(--bg);stroke:var(--c);stroke-width:3;vector-effect:non-scaling-stroke}
/* the dot keeps the colour of its state */
#mapSvg .node:is(:hover,:focus-visible) .hit{stroke:var(--accent);stroke-width:1.5;vector-effect:non-scaling-stroke}#mapSvg .chosen .hit{stroke:var(--text);stroke-width:2;vector-effect:non-scaling-stroke}
#mapSvg .ring circle{fill:none;stroke:var(--c-guide);stroke-width:1.3}
#mapSvg .ring .arc{stroke:var(--c)}
#mapSvg text{fill:var(--text);stroke:var(--bg);stroke-linejoin:round;stroke-width:4;paint-order:stroke;pointer-events:none;transition:opacity .15s}
#mapSvg .root text,#mapSvg .branch text{font-weight:600}
#mapSvg .sign{fill:var(--bg);stroke:none;text-anchor:middle;font-weight:700}#mapSvg .root .sign{fill:var(--c-onfill)}#mapSvg .dim .sign{opacity:.16}
#mapTree{min-height:0;overflow:auto;padding:10px 8px 40px;background:var(--pane);border-right:1px solid var(--line);font-size:13px;scrollbar-color:var(--c-rim) transparent}
.tools{display:flex;gap:2px;align-items:center;margin:0 4px 6px}
.tools h3{font-size:13px;margin:0 auto 0 4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tools button{color:var(--dim);font-size:12px}
#mapTree .none{margin:0 4px 8px;color:var(--dim)}#mapTree .none:empty{margin:0}
#mapTree ul{list-style:none;margin:0;padding:0}
#mapTree details>ul{margin-left:13px;padding-left:7px;border-left:1px solid var(--c-guide)}
#mapTree details>ul:hover{border-left-color:var(--c-dim)}
#mapTree summary{list-style:none;display:flex;align-items:center;cursor:pointer;border-radius:5px}
#mapTree summary::-webkit-details-marker{display:none}
#mapTree summary:before{content:"";flex:none;width:5px;height:5px;margin:0 7px 0 8px;border:solid var(--c-dim);border-width:0 1.5px 1.5px 0;transform:rotate(-45deg);transition:transform .12s}
#mapTree details[open]>summary:before{transform:rotate(45deg)}
#mapTree .line{flex:1;min-width:0;display:flex;gap:7px;align-items:center;padding:4px 8px 4px 2px;border-radius:5px;text-align:left;font-weight:400}
#mapTree .leaf .line{width:100%;padding-left:8px}
#mapTree summary:hover,#mapTree .leaf .line:hover{background:var(--c-hover)}
#mapTree .line[aria-current=true]{background:var(--c-chosen)}
#mapTree .line b{flex:1;font-weight:400;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#mapTree .line i{width:7px;height:7px;border-radius:50%;background:var(--c);flex:none}
#mapTree .line small{color:var(--dim);font-variant-numeric:tabular-nums}
#mapTree .group>summary b{font-weight:600;color:var(--text)}
#mapTree .code{flex:none;color:var(--accent);font:12px Consolas,monospace}
#mapTree .fold .line{color:var(--dim)}
#mapSide{background:var(--pane);border-left:1px solid var(--line);padding:16px 18px;overflow:auto;min-height:0;scrollbar-color:var(--c-rim) transparent}
#mapSide h2{margin:0 0 8px;font-weight:600}
#mapSide .tag{display:inline-block;padding:2px 9px;border-radius:6px;color:var(--c);background:color-mix(in srgb,var(--c) 11%,transparent);border:1px solid color-mix(in srgb,var(--c) 42%,transparent);font-size:13px;font-weight:600}
#tree #mapSide .primary:hover{color:var(--c-onfill);background:var(--c-n-go)}
#mapSide dt{font-size:12px;color:var(--dim)}
#mapSide dd{margin:0 0 12px}
#mapSide .note{font-size:13px;color:var(--dim);border-top:1px solid var(--line);padding-top:10px}
#mapSide .actions .note{border:0;padding:0}
@media(prefers-reduced-motion:no-preference){#mapTree{interpolate-size:allow-keywords}#mapTree details::details-content{height:0;overflow:clip;transition:height .16s,content-visibility .16s allow-discrete}#mapTree details[open]::details-content{height:auto}}
@media(max-width:1000px){#tree[open]{grid-template:auto 55vh minmax(0,1fr)/minmax(0,1fr) minmax(0,1fr)}#mapMain{grid-area:2/1/3/3}#mapTree{grid-area:3/1}#mapSide{grid-area:3/2}.key{margin-left:0;flex-wrap:wrap}}
`
