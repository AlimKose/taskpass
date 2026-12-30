// The first page: what is due, what waits for a decision, what comes and which chats write now. It starts nothing by itself: its
// buttons are the ones the board has for a plan, and the mode of a step. It is put into the page as text, so it uses nothing from outside its own body but
// what it is given: pinned and away say what the person set for a row, acts(r) gives the buttons a row can have,
// setMode(r,key,mode) writes a mark into the plan and gives the step's new key. Overview has a circle when hours are known.
export function nowPage({$,node,btn,working,rows,now,pinned,away,acts,setMode,circle}){
  const DAY=86400000,SHOWN=200,TOP=3
  const PATHS={
    due:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 6v6l4 2',
    word:'M12 3v18m0-18L3 12l9 9 9-9Z',
    run:'M2 12h5l3-9 4 18 3-9h5',
    home:'M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM5 5h.01M19 5h.01M5 19h.01M19 19h.01M9.8 9.8 5 5M14.2 9.8 19 5M9.8 14.2 5 19M14.2 14.2 19 19',
    focus:'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0ZM12 2v5m0 10v5M2 12h5m10 0h5M12 12h.01',
    all:'M3 6h2m4 0h12M3 12h2m4 0h12M3 18h2m4 0h12',
    next:'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16',
    hold:'M8 5v14M16 5v14',
    ask:'M5 4h14v13h-6l-5 4v-4H5zM10 9a2 2 0 1 1 3 1.73L12 12m0 2h.01',
    lock:'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3M12 14v3',
    alert:'M10.3 4a2 2 0 0 1 3.4 0l8 14a2 2 0 0 1-1.7 3H4a2 2 0 0 1-1.7-3ZM12 9v5m0 3h.01',
    search:'M17.5 11a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0ZM16 16l4 4',arrow:'m9 6 6 6-6 6',
    do:'M8 5v14l11-7Z',tell:'M6 17V11a6 6 0 1 1 12 0v6l2 1H4ZM10 21h4'
  }
  const NAMES={home:'Overview',focus:'Focus',all:'All steps',next:'Upcoming',hold:'On hold',due:'Due now',word:'Decisions',run:'Running',free:'Ready'}
  // the modes of a step, in the order of their buttons
  const MODES={do:'Do',tell:'Tell',ask:'Ask'},TILES={...MODES,hold:'On hold'}
  const MEANS={do:'Do: Auto sends it in its turn.',tell:'Tell: Auto sends it in its turn, and Claude is to say what it did.',ask:'Ask: it waits until you say yes in a chat. Auto does not send it.'}
  const NOTES={do:'These go on without you: where Auto is on, it sends each in its turn. A step with no mark is Do. The first step of each plan comes first.',
    tell:'Auto sends these too, and Claude is to say in its answer what it did.',
    ask:'Auto sends none of these. Say yes in a chat of the plan, or choose Do or Tell in the card.',
    hold:'Each waits for what its card says. Some may still wait for a decision of yours.'}
  const calm=matchMedia('(prefers-reduced-motion: reduce)')
  function icon(name){
    const [s,p]=['svg','path'].map(tag=>document.createElementNS('http://www.w3.org/2000/svg',tag))
    for(const [k,v] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':1.8,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':true}))s.setAttribute(k,v)
    p.setAttribute('d',PATHS[name]);s.append(p)
    return s
  }
  const el=(tag,cls,...content)=>{const e=node(tag,null,cls);e.append(...content);return e}
  const span=(cls,...content)=>el('span',cls,...content)
  const press=(cls,fn,...content)=>{const b=btn('',fn,cls);b.append(...content);return b}
  const many=(n,one)=>n+' '+one+(n===1?'':'s')
  const local=new Date(now),today=[local.getFullYear(),local.getMonth()+1,local.getDate()].map(n=>String(n).padStart(2,'0')).join('-')
  const date=(at,zone)=>new Date(at).toLocaleDateString('en-GB',{...(zone?{timeZone:zone}:{}),day:'numeric',month:'short',...(Math.abs(at-now)>180*DAY?{year:'2-digit'}:{})})
  const dayName=day=>day===today?'Today':date(Date.parse(day),'UTC')
  let steps
  // a step whose mode was just set, with the lists it stood in: it stays there until the view changes, to be taken back
  let kept=null
  const at=s=>kept?.s===s?kept:s
  function collect(set){
    steps=rows.flatMap(r=>[...(r.items??[]).map(item=>({...item,item,r})),...r.chats.filter(c=>c.busy).map(c=>({g:'run',title:c.name,chat:c,r}))])
    const s=set&&steps.find(x=>x.r===set.r&&x.key===set.key)
    kept=s?{s,g:set.g,m:set.m}:null
    const count=new Map()
    for(const s of steps){
      s.late=s.g==='due'&&s.day<today
      s.search=[s.r.project,s.r.file,s.r.title,s.id,s.title,s.full,s.check,s.hold,...s.r.chats.map(c=>c.name)].join(' ').toLowerCase()
      // its place among the steps of its plan with the same mode
      if(s.m){const k=at(s).m+s.r.id;s.nth=count.get(k)??0;count.set(k,s.nth+1)}
    }
  }
  collect()
  const projects=[...new Set(steps.map(s=>s.r.project))].sort()
  const byDay=(a,b)=>a.day<b.day?-1:a.day>b.day?1:0,newest=(a,b)=>(b.r.at??0)-(a.r.at??0)
  // what came last is first: a day that passed long ago is more often one that nobody waits for
  const ORDER={due:(a,b)=>byDay(b,a),next:byDay,run:newest,hold:newest,free:(a,b)=>a.nth-b.nth||newest(a,b),word:(a,b)=>Number(pinned(b.r))-Number(pinned(a.r))||Number(!!b.ask)-Number(!!a.ask)||newest(a,b)}
  let view='focus',onlyDay=null,picked=null,list=[]
  const query=()=>$('nowFind').value.trim().toLowerCase()
  const of=(some,g)=>some.filter(s=>at(s).g===g).sort(ORDER[g])
  const ofMode=(some,m)=>some.filter(s=>at(s).m===m).sort(m==='do'||m==='tell'?ORDER.free:newest)
  // A new view fades in. No view transition: while one runs, the page takes no press (seen in Chrome, 2026-12-29)
  function fade(){if(!calm.matches)for(const id of ['groups','step'])$(id).animate([{opacity:0},{opacity:1}],160)}
  function go(to,{all=false,day=null,target=null}={}){
    view=to;onlyDay=day;kept=null;$('nowFind').value=''
    if(all)$('nowProject').value=''
    draw(target);$('groups').scrollTop=0;if(target)pick(target)
    fade()
  }
  function mark(s){
    if(s.ask)return span('mode ask',icon('ask'),'Question')
    if(s.live){const m=span('mode bad',icon('lock'),'Prod');m.title='Waits for your yes to go to prod';return m}
    const m=s.mode??(s.m==='do'?'do':'')
    return m?span('mode '+m,icon(m),MODES[m]):span('mode')
  }
  function when(s){
    if(s.g==='run')return span('when run',working(),'Writing')
    if(s.day)return span('when'+(s.late?' bad':''),dayName(s.day))
    const w=span('when',s.r.at===undefined?'':date(s.r.at));w.title='Last activity of the plan'
    return w
  }
  function line(s){
    const at=[s.r.file??'no plan',...(s.id?[s.id]:[])].flatMap(t=>[node('i'),span('',t)])
    const b=press('step',()=>pick(s),span('text',span('name',s.title),span('meta',span('',s.r.project),...at)),mark(s),when(s))
    b.title=s.title
    b.setAttribute('role','option');b.setAttribute('aria-selected','false');b.tabIndex=-1
    return b
  }
  const tabs=new Map(),entry=(g,name,fn,...count)=>{const b=press(g,fn,icon(g),span('label',name),...count);tabs.set(g,b);return b}
  for(const g of ['focus',...(circle?['home']:[]),'all','next'])$('views').append(entry(g,NAMES[g],()=>go(g)))
  $('toNow').onclick=()=>go('focus')
  for(const g of ['due','word','run'])$('stats').append(entry(g,NAMES[g],()=>go(view===g&&!query()&&!onlyDay?'focus':g),node('strong')))
  for(const m of Object.keys(TILES))$('modes').append(entry(m,TILES[m],()=>go(view===m&&!query()?'focus':m),node('strong')))
  for(const p of projects)$('nowProject').add(new Option(p,p))
  function draw(target=null){
    const q=query(),p=$('nowProject').value
    const open=steps.filter(s=>(!p||s.r.project===p)&&(s.g==='run'||!away(s.r)))
    const some=q?open.filter(s=>s.search.includes(q)):onlyDay?open.filter(s=>s.day===onlyDay):open
    const groups=$('groups'),plans=rows.filter(r=>r.pending&&r.boxes?.modes&&!away(r)&&(!p||r.project===p))
    const overview=view==='home'&&!q
    groups.replaceChildren();list=[];groups.className=overview?'overview':''
    for(const [g,b] of tabs){
      b.setAttribute('aria-pressed',String(!q&&view===g))
      if($('stats').contains(b))b.querySelector('strong').textContent=String(open.filter(s=>s.g===g).length)
      if(TILES[g])b.querySelector('strong').textContent=String(plans.reduce((n,r)=>n+r.boxes.modes[g],0))
    }
    function section(items,title,symbol,{tone='',tail,note}={}){
      if(!items.length)return
      const head=el('div','head',span(tone,icon(symbol)),node('h2',title),span('count',String(items.length))),box=el('div','')
      if(tail)head.append(tail)
      box.setAttribute('role','listbox');box.setAttribute('aria-label',title)
      for(const s of items.slice(0,SHOWN)){const b=line(s);list.push({s,b});box.append(b)}
      const said=[note,items.length>SHOWN?'The first '+SHOWN+' of '+items.length+'. Search or choose a project to see the others.':''].filter(Boolean).join(' ')
      groups.append(el('section','',head,...(said?[node('p',said,'note')]:[]),box))
    }
    const back=()=>press('link end',()=>go('focus'),'Back to Focus',icon('arrow'))
    const all=(g,n)=>press('link end',()=>go(g),'View all '+n,icon('arrow'))
    const words='Pinned plans come first, then open questions. Within each group, the most recently active plans come first.'
    function dueSections(){
      const due=of(some,'due'),late=due.filter(s=>s.late),short=view==='focus'&&late.length>TOP
      const tail=view==='due'||view==='late'?back():undefined
      section(short?late.slice(0,TOP):late,'Overdue','alert',{tone:'bad',tail:short?all('late',late.length):tail})
      if(view!=='late')section(due.filter(s=>!s.late),'Due today','due',{tail:late.length?undefined:tail})
    }
    if(q)section(['due','word','run','next','hold','free'].flatMap(g=>of(some,g)),'Search results','search',{tail:press('link end',()=>go(view),'Clear')})
    else if(overview){
      const {drawing,title,more}=circle({can:p=>projects.includes(p.name),words:'Show its steps',box:groups,go(name){$('nowProject').value=name;go('all')}})
      groups.append(drawing,node('p',title+'. Select a project to list its steps.'+(more?' '+more+' more with less time are on the Hours page.':''),'note'))
    }else if(view==='focus'){
      const word=of(some,'word')
      section(word.slice(0,TOP),'Top decisions','word',{tone:'word',tail:word.length>TOP?all('word',word.length):undefined})
      dueSections()
      if(!list.length)section(of(some,'next').slice(0,TOP),'Up next','next')
    }else if(view==='due'||view==='late')dueSections()
    else if(view==='all'){
      dueSections()
      for(const g of ['word','run','next','hold','free'])section(of(some,g),NAMES[g],g==='free'?'do':g)
    }
    else if(view==='next')for(const [day,items] of Object.entries(Object.groupBy(of(some,'next'),s=>s.day)))section(items,dayName(day),'next')
    else if(TILES[view])section(ofMode(some,view),TILES[view],view,{tone:view,tail:back(),note:NOTES[view]})
    else section(of(some,view),NAMES[view],view,{tail:back(),note:view==='word'?words:''})
    if(!list.length&&!overview)groups.append(el('div','blank',node('h2',q?'No matches':'Nothing here'),
      q?'Try another word of the step, the project or the plan.':view==='focus'?'No step is due and no decision waits.':view==='tell'||view==='ask'?'No step is marked '+MODES[view]+'. Choose a step and press '+MODES[view]+' in its card.':'Choose another view to see more steps.',...(view==='focus'&&!q?[]:[press('link',()=>go('focus'),'Show Focus',icon('arrow'))])))
    picked=null
    pick(list.find(x=>x.s===target)?.s??list[0]?.s,false)
    running(of(open,'run'),q)
    timeline(open)
  }
  function pick(s,focus=true){
    for(const x of list)if(x.s===picked||x.s===s){
      const on=x.s===s
      x.b.setAttribute('aria-selected',String(on));x.b.tabIndex=on?0:-1
      if(on&&focus){x.b.focus({preventScroll:true});x.b.scrollIntoView({block:'nearest'})}
    }
    picked=list.some(x=>x.s===s)?s:null
    detail()
  }
  // the days as tabs over the steps: late ones first, today, then the coming ones
  function timeline(open){
    const box=$('days');box.replaceChildren();$('peek').hidePopover?.()
    const by=some=>Object.entries(Object.groupBy(some.sort(byDay),s=>s.day))
    const late=by(of(open,'due').filter(s=>s.late)).slice(-2),coming=by(of(open,'next')),far=coming.slice(4).flatMap(x=>x[1])
    function put(day,name,items,cls,fn){
      const b=press(cls,fn,span('',name),node('small',many(items.length,'step')))
      b.setAttribute('aria-pressed',String(day!==null&&day===onlyDay))
      const show=()=>{
        // its button is gone from view on another page, and with it the place to stand
        if(!items.length||document.documentElement.dataset.page!=='now')return
        for(const x of box.children)x.style.anchorName=''
        b.style.anchorName='--day'
        $('peek').replaceChildren(...items.slice(0,6).map(s=>el('p','',node('small',dayName(s.day)),s.title)),...(items.length>6?[node('p','and '+(items.length-6)+' more')]:[]))
        $('peek').showPopover?.()
      }
      b.onpointerenter=b.onfocus=show
      b.onpointerleave=b.onblur=()=>$('peek').hidePopover?.()
      box.append(b)
    }
    const mine=of(open,'due').filter(s=>!s.late)
    for(const [day,items] of late)put(day,dayName(day),items,'late',()=>go('due',{day,target:items[0]}))
    put(today,'Today',mine,'',()=>go('due',{day:today,target:mine[0]}))
    for(const [day,items] of coming.slice(0,4))put(day,dayName(day),items,'',()=>go('next',{day,target:items[0]}))
    if(far.length)put(null,'Later',far,'',()=>go('next',{target:far[0]}))
  }
  function running(chats,q){
    const area=$('running')
    area.hidden=view==='run'||view==='all'||!!q||!chats.length
    area.replaceChildren()
    if(area.hidden)return
    const links=el('div','chats')
    for(const s of chats.slice(0,SHOWN)){
      const chat=press('chat',()=>go('run',{target:s}),working(),span('project',s.r.project),span('dim',s.title))
      chat.title=s.r.project+' · '+s.title
      links.append(chat)
    }
    area.append(el('div','head',span('dim',icon('run')),node('h2','Running'),span('count',String(chats.length))),links,press('link',()=>go('run'),'View all',icon('arrow')))
  }
  function detail(){
    const d=$('step'),s=picked
    d.replaceChildren()
    d.hidden=!s
    if(!s)return
    const {r}=s,from=el('p','way',r.project+(r.file?' / '+r.file:''))
    if(s.late)from.append(span('bad',' · Overdue'))
    d.append(from,node('h2',s.title))
    if(s.full)d.append(node('p',s.full,'reason'))
    const facts=el('dl','facts'),fact=(title,text)=>{if(text)facts.append(node('dt',title),node('dd',text))}
    fact('Waiting for',s.hold)
    const sets=s.key!==undefined&&!s.live
    if(s.mode&&!sets)fact('Mode',MEANS[s.mode])
    fact('Done when',s.check)
    if(s.ask||s.g==='run')fact('Where the plan stands',r.left)
    const next=r.next||r.step
    if(!s.step)fact('Next step of the plan',next)
    if(!next&&r.wait!==s.hold)fact('The plan waits for',r.wait)
    if(facts.childElementCount)d.append(facts)
    if(sets)d.append(modesOf(s))
    const chat=r.file&&(s.chat??r.chats.find(c=>c.open))
    if(chat)d.append(node('p','Open now in the chat '+chat.name+'.','open'))
    const buttons=acts(r,s)
    if(buttons.length)d.append(el('div','actions',...buttons))
  }
  // Do, Tell and Ask of the step on the card. No key of the keyboard is one of them: Do on an [ask] step is a yes
  function modesOf(s,on=s.mode??'do'){
    const buttons=Object.keys(MODES).map(m=>{const b=press(m,()=>choose(s,m,buttons),icon(m),MODES[m]);b.setAttribute('aria-pressed',String(m===on));return b})
    const group=el('div','set',...buttons)
    group.setAttribute('role','group');group.setAttribute('aria-label','Mode of this step')
    return el('div','',group,node('p',MEANS[on]+(s.hold&&on!=='ask'?' First its hold has to end.':''),'dim'))
  }
  async function choose(s,mode,buttons){
    if(mode===(s.mode??'do'))return
    const nth=Object.keys(MODES).indexOf(mode)
    for(const b of buttons)b.disabled=true
    const {g,m}=at(s),key=await setMode(s.r,s.key,mode)
    for(const b of buttons)b.disabled=false
    if(key===undefined){buttons[nth].focus();return}
    const mine=picked===s
    collect(mine?{r:s.r,key,g,m}:undefined)
    const now=kept?.s
    draw(mine?now:steps.find(x=>x.r===picked?.r&&x.title===picked?.title&&x.g===picked?.g))
    if(now)$('step').querySelectorAll('.set button')[nth]?.focus()
  }
  $('nowFind').oninput=()=>{kept=null;draw()}
  // the circle has all projects, so one chosen from the list shows its steps
  $('nowProject').onchange=()=>{kept=null;if(view==='home')view='all';draw()}
  document.addEventListener('keydown',e=>{
    if(document.documentElement.dataset.page!=='now'||e.ctrlKey||e.altKey||e.metaKey||e.isComposing||document.querySelector('dialog[open]'))return
    const k=e.key.toLowerCase(),find=$('nowFind')
    if(e.target===find){
      if(k==='escape'){e.preventDefault();find.value='';kept=null;draw();find.blur()}
      else if((k==='enter'||k==='arrowdown')&&picked){e.preventDefault();pick(picked)}
      return
    }
    if(e.target.closest?.('input,select,textarea'))return
    if(k==='/'){e.preventDefault();find.focus();find.select();return}
    // a key on a day, a link or a button of the head is for that one, not for the step behind it
    if(e.target.closest?.('#menubar,#edBar,#syncAlert,#stats,#days')||!picked)return
    const i=list.findIndex(x=>x.s===picked),move={j:1,arrowdown:1,k:-1,arrowup:-1}[k]
    if(move){e.preventDefault();pick(list[i+move]?.s??picked)}
    else if(!e.repeat&&(k==='o'||k==='c'))[...$('step').querySelectorAll('[data-key]')].find(b=>b.dataset.key===k)?.click()
  })
  // A mode can also change in the plan dialog while this view is underneath it.
  function refresh(r,key,next){
    const old=picked
    collect()
    const selected=old&&steps.find(s=>{
      if(s.r!==old.r)return false
      if(old.chat)return s.chat===old.chat
      if(old.r!==r)return s.item===old.item
      if(old.key!==undefined)return s.key===(old.key===key?next:old.key)
      return s.g===old.g&&s.title===old.title
    })
    draw(selected)
  }
  return Object.assign(()=>draw(picked),{show:g=>go(g,{all:true}),refresh})
}
// what Now and Plans share stands in taskpass.mjs
export const nowCss=`
#now{
  gap:0;padding:0 16px 0 4px;
  .find{display:flex;align-items:center;margin:10px 12px 6px;position:relative}
  .find input{flex:1;padding-right:30px}
  .find kbd{position:absolute;right:6px}
  #nowProject{margin:0 12px 8px}
  .left{overflow:auto;border:0}
  .left h3{margin:10px 14px 2px;font-weight:500}
  .lists{padding:4px 0}
  .lists+.lists{margin-top:6px}
  .lists button{display:flex;align-items:center;gap:9px;width:calc(100% - 16px);height:30px;margin:0 8px;padding:0 8px;border-radius:var(--r);text-align:left}
  .lists .label{flex:1}
  .lists svg{color:var(--c-dim)}.lists [aria-pressed=true] svg{color:var(--c-text)}
  .lists :is(.label,strong){color:var(--c-text)}
  .lists strong{font-weight:400;color:var(--c-dim)}
  .lists [aria-pressed=true]{background:var(--c-bg);box-shadow:var(--lift);font-weight:500}
  .hints{display:flex;flex-wrap:wrap;gap:6px 14px;margin-top:auto;padding:12px 14px;font-size:12px;color:var(--c-dim)}
  .hints span{display:flex;gap:4px}
  .desk{grid-template-rows:auto auto minmax(0,1fr);column-gap:12px}
  .strip{gap:6px;padding:2px 1px 10px;border:0}
  .strip button{display:flex;flex:none;align-items:center;gap:7px;height:30px;padding:0 12px;border:0;border-radius:var(--r)}
  .strip [aria-pressed=true]{box-shadow:var(--lift)}
  .strip .late span{color:var(--c-bad)}
  #groups,.side{grid-row:3}
  #groups{overflow:auto;padding:4px 6px 12px}
  .side{border:0}
  :is(#groups,.side){margin:1px 1px 12px;background:var(--c-bg);border-radius:var(--card);box-shadow:var(--lift)}
  .overview{grid-column:1/-1;display:grid;grid-template-rows:minmax(0,1fr) auto;padding:12px 16px 0}
  .overview .around{height:100%}
  .overview .note{padding:8px 0;text-align:center}
  .head{display:flex;align-items:center;gap:8px;height:36px;padding:0 10px}
  .head h2{font-size:13px}
  .head svg{color:var(--c-dim)}
  .head .count{font-size:12px}
  section+section{margin-top:8px}
  .link{color:var(--c-b);display:flex;align-items:center;gap:2px}
  .link:hover{background:none;text-decoration:underline}
  .link svg{width:14px;height:14px}
  .end{margin-left:auto}
  .note{padding:0 10px 8px;color:var(--c-dim)}
  .step{display:grid;grid-template-columns:minmax(0,1fr) 88px 70px;align-items:center;gap:12px;width:100%;min-height:40px;padding:8px 10px;border-radius:var(--r);text-align:left;white-space:normal}
  .step:hover:not([aria-selected=true]){background:var(--c-side)}
  .step[aria-selected=true]{background:var(--c-fill)}
  .text{display:flex;flex-wrap:wrap;align-items:baseline;gap:0 8px}
  /* one line a step: a long title is cut, the card beside the list has all of it. On a phone the card is below, so there it wraps */
  @media(min-width:801px){
    .text{flex-wrap:nowrap}
    .text>*{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .text>.meta{display:block;flex:none;max-width:45%}
    .meta i{margin:0 5px}
  }
  .name{font-weight:500;overflow-wrap:anywhere;line-height:20px}
  .meta{display:flex;flex-wrap:wrap;gap:0 6px;font-size:12px;color:var(--c-dim);overflow-wrap:anywhere}
  .meta i:before{content:"·"}.meta i{font-style:normal}
  .mode{display:flex;align-items:center;justify-self:start;gap:5px;font-size:12px;font-weight:500}
  .mode:not(:empty){padding:2px 7px 2px 5px;border-radius:5px;background:color-mix(in srgb,currentColor 10%,var(--c-bg))}
  .mode svg{width:13px;height:13px}
  .when{text-align:right;color:var(--c-dim);white-space:nowrap}.when.bad{color:var(--c-bad)}.when.run{display:flex;align-items:center;justify-content:flex-end;gap:6px;color:var(--c-run)}
  .reason,.open{margin-top:12px}.open{color:var(--c-dim)}
  .blank{padding:42px 16px;text-align:center;color:var(--c-dim)}
  .blank h2{color:var(--c-text);margin-bottom:6px}
  .blank .link{margin:12px auto 0}
  #running{grid-column:1/-1;grid-row:2;display:flex;align-items:center;margin:0 1px 10px;padding:0 0 0 10px;gap:12px}
  #running .head,#running .link{flex:none;height:34px;padding:0}
  #running h2{font-size:13px}
  .chats{flex:1;display:flex;gap:8px;padding:2px;overflow:auto hidden}
  .chat{flex:none;display:flex;align-items:center;gap:7px;max-width:min(100%,280px);height:28px;padding:0 10px;border-radius:var(--r);background:var(--c-bg);box-shadow:var(--lift)}
  .chat span{overflow:hidden;text-overflow:ellipsis}
  .chat .project{flex-shrink:0;max-width:48%;font-weight:500}
  @media(min-width:801px) and (max-width:1120px){
    grid-template-columns:204px minmax(0,1fr);
    .desk{grid-template-columns:minmax(0,1fr) 264px}
  }
  @media(max-width:800px){
    grid-template-rows:auto minmax(0,1fr);padding:0 8px;
    .left{display:grid;grid-template-columns:1fr 1fr;gap:4px;padding:6px;max-height:30vh}
    .find,#nowProject{margin:0}
    .lists{grid-column:1/-1;display:flex;gap:2px;overflow:auto;padding:0}
    .lists+.lists{margin:0}
    .lists button{flex:auto;width:auto;margin:0;justify-content:center;gap:5px;padding:0 6px}
    .lists .label{flex:none}
    .left h3,.hints,#views svg,#modes svg,.find kbd{display:none}
    .find input{padding-right:6px}
    .desk{grid-template-rows:auto auto minmax(0,1fr) minmax(0,38%)}
    .desk:has(.side[hidden]) #groups{grid-row:3/-1;grid-column:1/-1}
    .side{grid-row:4;padding:10px 12px}
    .step{grid-template-columns:minmax(0,1fr) auto;gap:2px 8px}
    .text{grid-column:1/-1}
    #running{flex-wrap:wrap;padding:4px 10px 6px;gap:0 8px}
    #running .head,#running .link{height:26px}
    #running .link{margin-left:auto}
    .chats{order:1;flex-basis:100%}
  }
}
#peek{position:fixed;inset:auto;position-anchor:--day;top:anchor(bottom);left:anchor(left);position-try-fallbacks:flip-inline;translate:0 4px;margin:0;width:max-content;max-width:min(420px,100vw);padding:8px 12px;line-height:1.6}
#peek p{overflow-wrap:anywhere}#peek small{margin-right:8px}
`
