// The first page: what is due, what waits for a decision, what comes and which chats write now. It starts nothing by itself: its
// buttons are the ones the board has for a plan, and the mode of a step. It is put into the page as text, so it uses nothing from outside its own body but
// what it is given: pinned and away say what the person set for a row, acts(r) gives the buttons a row can have,
// setMode(r,key,mode) writes a mark into the plan and gives the step's new key
export function nowPage({$,node,btn,rows,now,pinned,away,acts,setMode}){
  const DAY=86400000,SHOWN=200,TOP=3
  const PATHS={
    search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0ZM16 16l5 5',
    due:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 6v6l4 2',
    word:'M12 3v18m0-18L3 12l9 9 9-9Z',
    run:'M2 12h5l3-9 4 18 3-9h5',
    focus:'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0ZM12 2v5m0 10v5M2 12h5m10 0h5M12 12h.01',
    all:'M3 6h2m4 0h12M3 12h2m4 0h12M3 18h2m4 0h12',
    next:'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16',
    hold:'M8 5v14M16 5v14',
    filter:'M3 7h4m4 0h10M3 17h10m4 0h4M7 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M13 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
    down:'m6 9 6 6 6-6',close:'M5 5l14 14M5 19 19 5',
    ask:'M5 4h14v13h-6l-5 4v-4H5zM10 9a2 2 0 1 1 3 1.73L12 12m0 2h.01',
    lock:'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3M12 14v3',
    alert:'M10.3 4a2 2 0 0 1 3.4 0l8 14a2 2 0 0 1-1.7 3H4a2 2 0 0 1-1.7-3ZM12 9v5m0 3h.01',
    arrow:'M4 12h16m-6-6 6 6-6 6',check:'m5 12 5 5 9-10',
    do:'M8 5v14l11-7Z',tell:'M6 17V11a6 6 0 1 1 12 0v6l2 1H4ZM10 21h4'
  }
  const NAMES={focus:'Focus',all:'All steps',next:'Upcoming',hold:'On hold',due:'Due now',word:'Decisions',run:'Running',free:'Ready'}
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
    steps=rows.flatMap(r=>[...(r.items??[]).map(i=>({...i,r})),...r.chats.filter(c=>c.busy).map(c=>({g:'run',title:c.name,chat:c,r}))])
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
  const letters=p=>{const w=p.split(/[-_ .]+/).filter(Boolean);return (w.length>1?w[0][0]+w[1][0]:p.slice(0,2)).toUpperCase()}
  const tile=p=>span('tile hue'+projects.indexOf(p)%5,letters(p))
  let view='focus',onlyDay=null,picked=null,list=[]
  const query=()=>$('nowFind').value.trim().toLowerCase()
  const of=(some,g)=>some.filter(s=>at(s).g===g).sort(ORDER[g])
  const ofMode=(some,m)=>some.filter(s=>at(s).m===m).sort(m==='do'||m==='tell'?ORDER.free:newest)
  // A new view fades in. No view transition: while one runs, the page takes no press (seen in Chrome, 2026-12-29)
  function fade(){if(!calm.matches)for(const id of ['groups','step'])$(id).animate([{opacity:0},{opacity:1}],160)}
  function go(to,{all=false,day=null,target=null}={}){
    view=to;onlyDay=day;kept=null;$('nowFind').value=''
    if(all)$('nowProject').value=''
    draw(target);scrollTo(0,0);if(target)pick(target)
    fade()
  }
  function mark(s){
    if(s.ask)return span('mode ask',icon('ask'),'Question')
    if(s.live){const m=span('mode bad',icon('lock'),'Prod');m.title='Waits for your yes to go to prod';return m}
    const m=s.mode??(s.m==='do'?'do':'')
    return m?span('mode '+m,icon(m),MODES[m]):span('mode')
  }
  function when(s){
    if(s.g==='run')return span('when do','Writing')
    if(s.day)return span('when'+(s.late?' bad':''),dayName(s.day))
    const w=span('when',s.r.at===undefined?'':date(s.r.at));w.title='Last activity of the plan'
    return w
  }
  function line(s){
    const at=[s.r.file??'no plan',...(s.id?[s.id]:[])].flatMap(t=>[node('i'),span('',t)])
    const b=press('step',()=>pick(s),tile(s.r.project),span('',span('name',s.title),span('meta',span('',s.r.project),...at)),mark(s),when(s))
    b.setAttribute('role','option');b.setAttribute('aria-selected','false');b.tabIndex=-1
    return b
  }
  const tabs=new Map()
  for(const g of ['due','word','run']){
    const b=press('stat '+g,()=>go(view===g&&!query()?'focus':g,{all:true}),node('strong'),span('flex',icon(g),NAMES[g]))
    if(tabs.size)$('stats').append(span('divider'))
    $('stats').append(b);tabs.set(g,b)
  }
  for(const g of ['focus','all','next']){const b=press('',()=>go(g),icon(g),NAMES[g]);$('views').append(b);tabs.set(g,b)}
  $('views').append($('nowFilter'))
  for(const m of Object.keys(TILES)){const b=press(m,()=>go(view===m&&!query()?'focus':m),icon(m),span('',TILES[m]),node('strong'));$('modes').append(b);tabs.set(m,b)}
  for(const p of projects)$('nowProject').add(new Option(p,p))
  for(const e of document.querySelectorAll('[data-icon]'))e.append(icon(e.dataset.icon))
  function draw(target=null){
    const open=steps.filter(s=>s.g==='run'||!away(s.r)),q=query(),p=$('nowProject').value
    const some=open.filter(s=>(!p||s.r.project===p)&&(q?s.search.includes(q):!onlyDay||s.day===onlyDay))
    const groups=$('groups'),plans=rows.filter(r=>r.pending&&r.boxes?.modes&&!away(r)&&(!p||r.project===p))
    groups.replaceChildren();list=[]
    for(const [g,b] of tabs){
      b.setAttribute('aria-pressed',String(!q&&view===g))
      if(b.className.startsWith('stat'))b.firstChild.textContent=String(open.filter(s=>s.g===g).length)
      if(TILES[g])b.querySelector('strong').textContent=String(plans.reduce((n,r)=>n+r.boxes.modes[g],0))
    }
    function section(items,title,symbol,{tone='',tail,note}={}){
      if(!items.length)return
      const head=el('div','head flex',span('flex '+tone,icon(symbol)),node('h2',title),span('count',String(items.length))),box=el('div','')
      if(tail)head.append(tail)
      box.setAttribute('role','listbox');box.setAttribute('aria-label',title)
      for(const s of items.slice(0,SHOWN)){const b=line(s);list.push({s,b});box.append(b)}
      const said=[note,items.length>SHOWN?'The first '+SHOWN+' of '+items.length+'. Search or choose a project to see the others.':''].filter(Boolean).join(' ')
      groups.append(el('section','',head,...(said?[node('p',said,'note')]:[]),box))
    }
    const back=()=>press('link end',()=>go('focus'),'Back to Focus',icon('arrow'))
    const words='Read from the words of the plans: an open question, or a step that waits for a yes to prod. The newest plans first.'
    if(q)section(['due','word','run','next','hold','free'].flatMap(g=>of(some,g)),'Search results','search',{tail:press('link end',()=>go(view),'Clear',icon('close'))})
    else if(view==='focus'){
      const due=of(some,'due'),word=of(some,'word'),late=due.filter(s=>s.late),all=(g,n)=>press('link end',()=>go(g),'View all '+n,icon('arrow'))
      section(late.slice(0,TOP),'Needs attention','alert',{tone:'bad',tail:late.length>TOP?all('due',due.length):undefined})
      section(word.slice(0,TOP),'Top decisions','word',{tone:'word',tail:all('word',word.length)})
      section(due.filter(s=>!s.late),late.length?'Also due today':'Due today','due')
      if(!list.length)section(of(some,'next').slice(0,TOP),'Up next','next')
    }else if(view==='all')for(const g of ['due','word','run','next','hold','free'])section(of(some,g),NAMES[g],g==='free'?'do':g)
    else if(view==='next')for(const [day,items] of Object.entries(Object.groupBy(of(some,'next'),s=>s.day)))section(items,dayName(day),'next')
    else if(TILES[view])section(ofMode(some,view),TILES[view],view,{tone:view,tail:back(),note:NOTES[view]})
    else section(of(some,view),NAMES[view],view,{tail:back(),note:view==='word'?words:''})
    if(!list.length)groups.append(el('div','blank',node('h2',q?'No matches':'Nothing here'),
      q?'Try another word of the step, the project or the plan.':view==='focus'?'No step is due and no decision waits.':view==='tell'||view==='ask'?'No step is marked '+MODES[view]+'. Choose a step and press '+MODES[view]+' in its card.':'Choose another view to see more steps.',...(view==='focus'&&!q&&!p?[]:[press('link',()=>go('focus',{all:true}),'Show Focus',icon('arrow'))])))
    picked=null
    pick(list.find(x=>x.s===target)?.s??list[0]?.s,false)
    running(of(open,'run'),q)
    timeline(open.filter(s=>!p||s.r.project===p))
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
  // The edge of the planet is the line of time: late days left of the sun, today on it, the coming ones right of it. The curve is
  // the one of the picture sky.webp
  const curve=u=>.377+4.65*(u-.987)**2
  function timeline(open){
    const box=$('days');box.replaceChildren();$('peek').hidePopover?.()
    const by=some=>Object.entries(Object.groupBy(some.sort(byDay),s=>s.day))
    const late=by(of(open,'due').filter(s=>s.late)).slice(-2),coming=by(of(open,'next')),far=coming.slice(4).flatMap(x=>x[1])
    function put(u,name,items,cls,fn){
      const b=press(cls,fn,node('i'),name,node('small',many(items.length,'step')))
      b.style.left=u*100+'%';b.style.top=curve(u)*100+'%'
      const show=()=>{
        if(!items.length)return
        for(const x of box.children)x.style.anchorName=''
        b.style.anchorName='--day'
        $('peek').replaceChildren(...items.slice(0,6).map(s=>el('p','',node('small',dayName(s.day)),s.title)),...(items.length>6?[node('p','and '+(items.length-6)+' more')]:[]))
        $('peek').showPopover?.()
      }
      b.onpointerenter=b.onfocus=show
      b.onpointerleave=b.onblur=()=>$('peek').hidePopover?.()
      box.append(b)
    }
    late.forEach(([day,items],i)=>put(.714-.041*(late.length-1-i),dayName(day),items,'late',()=>go('due',{day,target:items[0]})))
    coming.slice(0,4).forEach(([day,items],i)=>put(.812+.041*i,dayName(day),items,'',()=>go('next',{day,target:items[0]})))
    const mine=of(open,'due').filter(s=>!s.late)
    put(.755,'Today',mine,'sun',()=>go('due',{day:today,target:mine[0]}))
    if(far.length)put(.974,'Later',far,'',()=>go('next',{target:far[0]}))
  }
  function running(chats,q){
    const area=$('running')
    area.hidden=view==='run'||!!q||!chats.length
    area.replaceChildren(el('div','flex',span('flex do',icon('run')),node('h2','Running now'),span('count',String(chats.length)),press('link end',()=>go('run',{all:true}),'View all',icon('arrow'))))
    for(const items of Object.values(Object.groupBy(chats,s=>s.r.project)))
      area.append(press('chat',()=>go('run',{all:true,target:items[0]}),tile(items[0].r.project),items[0].r.project,span('end',many(items.length,'chat')+' writing')))
  }
  function detail(){
    const d=$('step'),s=picked
    d.replaceChildren()
    d.hidden=!s
    if(!s)return
    const {r}=s,from=el('div','source flex',tile(r.project),span('',r.project),...(r.file?[node('small','/'),node('small',r.file)]:[]))
    if(s.late)from.append(span('end bad flex',icon('due'),'Overdue'))
    d.append(from,node('h2',s.title))
    if(s.full)d.append(node('p',s.full,'reason'))
    const facts=el('div','facts'),fact=(symbol,title,text,tone='')=>{if(text)facts.append(el('div','fact',span('dot '+tone,icon(symbol)),node('strong',title),node('p',text)))}
    fact(s.live?'lock':'due','Waiting for',s.hold)
    const sets=s.key!==undefined&&!s.live
    if(s.mode&&!sets)fact(s.mode,'Mode',MEANS[s.mode])
    fact('check','Done when',s.check,'do')
    if(s.ask||s.g==='run')fact('all','Where the plan stands',r.left)
    const next=r.next||r.step
    if(!s.step)fact('arrow','Next step of the plan',next,'violet')
    if(!next&&r.wait!==s.hold)fact('hold','The plan waits for',r.wait)
    if(facts.childElementCount)d.append(facts)
    if(sets)d.append(modesOf(s))
    const chat=r.file&&r.chats.find(c=>c.open)
    if(chat)d.append(node('p','Open now in the chat '+chat.name+'.','open'))
    const buttons=acts(r)
    if(buttons.length)d.append(el('div','actions',...buttons))
  }
  // Do, Tell and Ask of the step on the card. No key of the keyboard is one of them: Do on an [ask] step is a yes
  function modesOf(s,on=s.mode??'do'){
    const buttons=Object.keys(MODES).map(m=>{const b=press(m,()=>choose(s,m,buttons),icon(m),MODES[m]);b.setAttribute('aria-pressed',String(m===on));return b})
    const group=el('div','flex',...buttons)
    group.setAttribute('role','group');group.setAttribute('aria-label','Mode of this step')
    return el('div','set',node('strong','Mode'),group,node('p',MEANS[on]+(s.hold&&on!=='ask'?' First its hold has to end.':'')))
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
  $('nowProject').onchange=$('nowFind').oninput=()=>{kept=null;draw()}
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
    if(e.target.closest?.('#masthead,#syncAlert')||!picked)return
    const i=list.findIndex(x=>x.s===picked),move={j:1,arrowdown:1,k:-1,arrowup:-1}[k]
    if(move){e.preventDefault();pick(list[i+move]?.s??picked)}
    else if(!e.repeat&&(k==='o'||k==='c'))[...$('step').querySelectorAll('[data-key]')].find(b=>b.dataset.key===k)?.click()
  })
  return ()=>draw(picked)
}
// The head of every page is one kept picture, sky.webp, the same in both looks. The rules of the first page stand under its own names,
// since the other pages style the plain tags
export const nowCss=sky=>`
:root{--sky:clamp(218px,14.5vw,242px);--pad:clamp(20px,1.85vw,32px);--bar:clamp(72px,5vw,84px)}
/* the picture lies with the ground, under all of the page, so the bar can stand above the page for its menu */
#top{position:relative}
#masthead,#workHead{color-scheme:dark;color:var(--c-text)}
/* by night the picture runs out into the ground, by day it ends */
#top:before{mask:linear-gradient(var(--c-n-sky) 68%,light-dark(var(--c-n-sky),transparent));content:"";position:absolute;inset:0;z-index:-1;background:var(--c-n-sky) url(${sky}) center/100% 100% no-repeat}
/* the head of the first page is as wide as the picture, the others show a part of it, never a stretched one */
:root:not([data-page=now]) #top:before{background-size:cover;background-position:right top}
:root[data-page=hours] #top:before{bottom:-104px}
/* the names in the bar stay readable where the sun stands behind them */
:root:not([data-page=now]) #masthead{background:linear-gradient(color-mix(in srgb,var(--c-n-sky) 74%,transparent) 60%,transparent)}
:root:not([data-page=now]) #masthead{z-index:4}
#workHead{--thin:color-mix(in srgb,var(--c-n-glass) 88%,transparent)}
#workList{position:relative;margin-top:-20px}
#clear{background:var(--thin);border:1px solid color-mix(in srgb,var(--c-n-star) 17%,transparent);border-radius:9px;padding:8px 12px}
:root:not([data-page=now]) :is(#now,#masthead #stats,#masthead #days,#masthead .find){display:none}
:root:not([data-page=hours]) #home,:root:not([data-page=work]) :is(#workHead,#workList),:root[data-page=now] .top :is(.menu,#import){display:none}
:root[data-page=now] #masthead{height:var(--sky)}
#masthead{position:relative;isolation:isolate;color:var(--c-n-star);font-variant-numeric:tabular-nums;
  :focus-visible{outline:3px solid var(--c-n-star);outline-offset:2px}
  .top{height:var(--bar);gap:12px}
  .top :is(a,small,#import,.menu summary,#sync:not(.warning)),.theme{color:var(--c-n-haze)}
  .top small{white-space:nowrap}
  #sync{white-space:nowrap}#sync.connected{color:var(--c-n-run)}#sync.saving{color:var(--c-n-due)}
  .top :is(a,#import,.menu summary):hover{color:var(--c-n-star);background:color-mix(in srgb,var(--c-n-star) 14%,transparent)}
  .top a[aria-current]{color:var(--c-n-star);background:color-mix(in srgb,var(--c-n-star) 20%,transparent);box-shadow:inset 0 1px 0 color-mix(in srgb,var(--c-n-star) 34%,transparent)}
  :is(.find,.theme){background:color-mix(in srgb,var(--c-n-glass) 79%,transparent);border:1px solid color-mix(in srgb,var(--c-n-star) 26%,transparent);border-radius:10px;height:40px}
  :is(.find,.theme):hover{background:var(--c-n-glass)}
  .theme{padding:0 12px;font-size:13px}
  .find{display:flex;align-items:center;gap:11px;flex:0 1 380px;min-width:210px;padding:0 10px 0 13px}
  .find:focus-within{outline:2px solid var(--c-n-star);outline-offset:2px}
  .find input{flex:1;min-width:0;padding:0;border:0;background:none;outline:none;color:var(--c-n-star);font-size:14px}
  .find input::placeholder{color:var(--c-n-haze)}
  svg{width:18px;height:18px;flex:none;margin:0}
  #stats{display:flex;align-items:center;margin:auto;max-width:1720px;width:95%;gap:clamp(14px,1.55vw,28px);height:calc(var(--sky) - var(--bar) - 30px)}
  .stat{position:relative;display:flex;flex-direction:column;align-items:flex-start;gap:4px;padding:0;min-width:clamp(102px,8.4vw,152px);background:none;color:var(--c-n-star)}
  .stat strong{font:550 clamp(37px,2.8vw,48px)/1.12 "Segoe UI Variable Display","Segoe UI",sans-serif;letter-spacing:-1.6px}
  .stat .flex{display:flex;align-items:center;gap:8px;font-size:15px}
  .stat.due svg{color:var(--c-n-due)}.stat.word svg{color:var(--c-n-word)}.stat.run svg{color:var(--c-n-run)}
  .stat:before{content:"";position:absolute;inset:-10px -11px;border-radius:12px;z-index:-1}
  .stat:is(:hover,[aria-pressed=true]):before{background:color-mix(in srgb,var(--c-n-star) 10%,transparent);box-shadow:0 0 0 1px color-mix(in srgb,var(--c-n-star) 19%,transparent)}
  .stat[aria-pressed=true]:before{box-shadow:inset 0 -2px var(--c-n-word)}
  .divider{width:1px;height:48px;background:color-mix(in srgb,var(--c-n-star) 22%,transparent)}
  #days button{--under:color-mix(in srgb,var(--c-n-sky) 88%,transparent);--halo:0 0 0 3px color-mix(in srgb,var(--c-n-sky) 63%,transparent);position:absolute;translate:-50% -7px;display:flex;flex-direction:column;align-items:center;gap:3px;padding:0 3px 4px;border-radius:8px;font-size:12px;line-height:1.25;font-weight:600;color:var(--c-n-star);background:linear-gradient(transparent 17px,var(--under) 17px);text-shadow:0 0 5px var(--c-n-sky),0 1px 9px var(--c-n-sky)}
  #days i{width:13px;height:13px;border-radius:50%;background:var(--c-n-star);border:3px solid var(--c-n-mark);box-shadow:var(--halo),0 0 14px var(--c-n-mark);margin-bottom:3px;transition:scale .15s}
  #days .late{flex-direction:column-reverse;translate:-50% calc(-100% + 11px);padding:4px 3px 0;background:linear-gradient(var(--under) calc(100% - 19px),transparent calc(100% - 19px))}
  #days .late i{margin:3px 0 0;border-color:var(--c-n-late);box-shadow:var(--halo),0 0 14px var(--c-n-late)}
  #days .sun i{border-color:var(--c-n-due)}
  #days button:is(:hover,:focus-visible) i{scale:1.35}
  #days small{color:var(--c-n-haze);font-size:12px;font-weight:500}
}
#peek{position:fixed;inset:auto;position-anchor:--day;top:anchor(bottom);right:max(12px,anchor(right));translate:0 6px;margin:0;width:max-content;max-width:400px;border-radius:12px;padding:11px 15px;color:var(--c-n-ink);font-size:13.5px;line-height:1.7;
  p{margin:0;overflow-wrap:anywhere}
  small{margin-right:8px;font-size:12px;color:var(--c-n-dim)}
}
#now{--line:light-dark(var(--c-n-line),color-mix(in srgb,var(--c-n-star) 11%,transparent));display:grid;grid-template-columns:minmax(0,1.48fr) minmax(420px,1fr);gap:clamp(18px,1.5vw,26px);align-items:start;position:relative;margin-top:-22px;padding-bottom:16px;color:var(--c-n-ink);font:15px/1.45 "Segoe UI Variable Text","Segoe UI",sans-serif;font-variant-numeric:tabular-nums;
  :focus-visible{outline:3px solid var(--c-n-edge);outline-offset:2px}
  :is(h2,p){margin:0}
  h2{font-size:18px;font-weight:600;letter-spacing:-.35px}
  svg{width:18px;height:18px;flex:none;margin:0}
  small{color:var(--c-n-dim);font-size:13px}
  .flex{display:flex;align-items:center;gap:8px}
  .end{margin-left:auto}
  .panel{border-radius:20px}
  .queue,.side{container-type:inline-size;min-width:0}
  #views{display:flex;align-items:center;gap:clamp(16px,1.7vw,32px);min-height:62px;padding:0 var(--pad);border-bottom:1px solid var(--line)}
  #views>button{display:flex;align-items:center;gap:7px;height:62px;padding:0;font-size:14px;font-weight:600;color:var(--c-n-dim);background:none;position:relative}
  :is(#views>button,.link,.chat):hover,#views>[aria-pressed=true]{color:var(--c-n-accent)}
  #views>[aria-pressed=true]:after{content:"";position:absolute;inset:auto 0 -1px;height:3px;background:var(--c-n-edge);border-radius:4px}
  #nowFilter{position:relative;display:flex;align-items:center;margin-left:auto;min-width:0;color:var(--c-n-dim);font-size:13px;border:1px solid var(--line);border-radius:8px}
  #nowFilter select{max-width:210px;border:0;background:none;color:inherit;font-weight:550;padding:7px 29px 7px 32px;text-overflow:ellipsis}
  #nowFilter option{background:var(--c-n-panel);color:var(--c-n-ink)}
  #nowFilter span{position:absolute;pointer-events:none;left:10px;display:flex}
  #nowFilter span:last-child{left:auto;right:8px}
  #nowFilter svg{width:15px}
  #modes{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;padding:14px var(--pad) 4px}
  #modes button{display:flex;align-items:center;gap:9px;min-height:46px;padding:0 14px;border:1px solid var(--line);border-radius:12px;font-size:14px;font-weight:600;color:var(--c-n-ink);background:var(--thin);box-shadow:inset 0 1px 0 color-mix(in srgb,var(--c-n-star) 12%,transparent)}
  #modes strong{margin-left:auto;font-size:17px;font-weight:600}
  #modes .ask svg{color:var(--c-n-ask)}#modes .do svg{color:var(--c-n-green)}#modes .tell svg{color:var(--c-n-blue)}#modes .hold svg{color:var(--c-n-hold)}
  #modes button:hover{background:color-mix(in srgb,var(--c-n-edge) 14%,transparent)}
  #modes [aria-pressed=true]{background:color-mix(in srgb,var(--c-n-edge) 24%,transparent);border-color:var(--c-n-edge)}
  #groups{padding:0 10px 12px}
  .head{min-height:52px;gap:9px;padding:8px calc(var(--pad) - 10px) 5px}
  section+section{border-top:1px solid var(--line);margin-top:8px}
  .count{background:color-mix(in srgb,var(--c-n-edge) 14%,transparent);color:var(--c-n-dim);padding:1px 7px;font-size:13px;font-weight:600;border-radius:6px}
  .link{display:flex;align-items:center;gap:5px;color:var(--c-n-accent);font-size:13px;font-weight:600;padding:6px 0;background:none}
  .link:hover{text-decoration:underline}
  .link svg{width:15px;height:15px}
  .note{padding:0 calc(var(--pad) - 10px) 10px;color:var(--c-n-dim);font-size:13px}
  .step{width:100%;display:grid;grid-template-columns:36px minmax(0,1fr) 82px 78px;align-items:center;gap:13px;min-height:64px;padding:8px calc(var(--pad) - 10px);text-align:left;white-space:normal;font-weight:400;color:var(--c-n-ink);background:none;border-radius:10px;position:relative}
  .step:hover{background:color-mix(in srgb,var(--c-n-edge) 9%,transparent);color:var(--c-n-ink)}
  .step[aria-selected=true]{background:linear-gradient(100deg,color-mix(in srgb,var(--c-n-edge) 27%,transparent),color-mix(in srgb,var(--c-n-edge) 10%,transparent));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--c-n-edge) 26%,transparent)}
  .step[aria-selected=true]:before{content:"";width:3px;position:absolute;inset:11px auto 11px 0;border-radius:5px;background:var(--c-n-edge)}
  .step:focus-visible{outline-offset:-2px;outline-width:2px}
  .tile{display:flex;align-items:center;justify-content:center;flex:none;width:36px;height:36px;border-radius:11px;font-size:12.5px;font-weight:650;color:var(--tile);background:var(--tint)}
  ${[0,1,2,3,4].map(i=>`.hue${i}{--tile:var(--c-n-hue${i});--tint:var(--c-n-tint${i})}`).join('')}
  .name{display:block;font-weight:600;letter-spacing:-.16px;line-height:1.35;overflow-wrap:anywhere;text-wrap:pretty}
  .meta{display:flex;flex-wrap:wrap;align-items:center;gap:0 7px;margin-top:3px;color:var(--c-n-dim);font-size:13px;overflow-wrap:anywhere}
  .meta i{width:3px;height:3px;border-radius:50%;background:currentColor}
  .mode{display:flex;align-items:center;gap:6px;color:var(--c-n-dim);font-size:13px;font-weight:550}
  .mode svg{width:15px;height:15px}
  .when{text-align:right;color:var(--c-n-dim);font-size:13px;font-weight:550;white-space:nowrap}
  .ask,.word{color:var(--c-n-ask)}.violet{color:var(--c-n-accent)}.hold{color:var(--c-n-hold)}.do{color:var(--c-n-green)}.tell{color:var(--c-n-blue)}
  .bad{color:var(--c-n-bad)}
  .set{margin-top:20px}
  .set strong{display:block;font-size:14px;font-weight:600;margin-bottom:8px}
  .set .flex{gap:4px;padding:4px;border:1px solid var(--line);border-radius:12px;background:var(--thin)}
  .set button{flex:1;display:flex;align-items:center;justify-content:center;gap:7px;height:36px;padding:0 10px;border-radius:8px;font-size:14px;font-weight:600;color:var(--c-n-ink);background:none}
  .set button:hover{background:color-mix(in srgb,var(--c-n-edge) 12%,transparent)}
  .set [aria-pressed=true]{background:color-mix(in srgb,var(--c-n-edge) 26%,transparent);box-shadow:inset 0 0 0 1px var(--c-n-edge)}
  .set .do svg{color:var(--c-n-green)}.set .tell svg{color:var(--c-n-blue)}.set .ask svg{color:var(--c-n-ask)}
  .set svg{width:16px;height:16px}
  .set p{margin-top:8px;font-size:13px;line-height:1.48;color:var(--c-n-dim)}
  .blank{padding:42px var(--pad);text-align:center;color:var(--c-n-dim)}
  .blank h2{color:var(--c-n-ink);margin-bottom:8px}
  .blank .link{margin:14px auto 0}
  .side{position:sticky;top:14px;max-height:calc(100vh - 20px);overflow:auto;border-radius:18px}
  #step{padding:var(--pad)}
  .source{gap:10px;font-weight:600;font-size:14px}
  .source .tile{width:30px;height:30px;border-radius:9px;font-size:11px}
  .source small{font-weight:400;min-width:0;overflow-wrap:anywhere}
  .source .bad{font-size:13px;gap:5px;flex:none}
  .source svg{width:17px;height:17px}
  #step h2{font-size:clamp(20px,4.2cqi,25px);line-height:1.25;letter-spacing:-.6px;margin:17px 0 10px;text-wrap:pretty;overflow-wrap:anywhere}
  .reason{color:var(--c-n-dim);line-height:1.52;text-wrap:pretty;overflow-wrap:anywhere}
  .facts{display:grid;gap:16px;margin:21px 0 0}
  .fact{display:grid;grid-template-columns:24px minmax(0,1fr);gap:0 10px;position:relative}
  .fact:not(:last-child):before{content:"";position:absolute;left:11px;top:26px;bottom:-14px;width:1px;background:var(--line)}
  .dot{display:flex;align-items:center;justify-content:center;width:24px;height:24px;margin:0;background:color-mix(in srgb,var(--c-n-edge) 14%,transparent);border-radius:50%}
  .dot svg{width:16px;height:16px}
  .fact strong{font-size:14px;font-weight:600;align-self:center}
  .fact p{grid-column:2;font-size:14px;line-height:1.48;color:var(--c-n-dim);margin-top:2px;overflow-wrap:anywhere}
  .open{margin-top:18px;font-size:13px;color:var(--c-n-green)}
  .actions{gap:10px;flex-wrap:wrap;margin-top:20px;padding-top:18px;border-top:1px solid var(--line)}
  .actions>*{display:flex;align-items:center;justify-content:center;height:43px;padding:0 17px;border:1px solid var(--line);border-radius:10px;font-weight:600;color:var(--c-n-ink);background:var(--thin)}
  .actions>:hover{background:color-mix(in srgb,var(--c-n-edge) 16%,transparent);color:var(--c-n-ink)}
  .actions>.primary{flex:1;color:var(--c-n-star);background:linear-gradient(110deg,var(--c-n-go),var(--c-n-go2));border-color:transparent;box-shadow:inset 0 1px 0 color-mix(in srgb,var(--c-n-star) 34%,transparent),0 8px 26px -8px var(--c-n-go)}
  .actions>.primary:hover{color:var(--c-n-star);background:var(--c-n-go)}
  #running{padding:17px var(--pad);margin-top:16px}
  #running h2{font-size:16px}
  .chat{display:flex;align-items:center;gap:10px;width:100%;margin-top:12px;padding:0;font-size:14px;font-weight:600;color:inherit;background:none}
  .chat .tile{width:26px;height:26px;border-radius:7px;font-size:11px}
  .chat .end{font-weight:400;color:var(--c-n-dim)}
  .hints{display:flex;flex-wrap:wrap;justify-content:center;gap:6px 18px;margin:18px 0 4px;font-size:13px;color:var(--c-n-dim)}
  .hints span{display:flex;gap:5px}
  @container (width<730px){.step{grid-template-columns:34px minmax(0,1fr) 82px 62px;gap:10px}}
  @container (width<650px){#views>button svg{display:none}#modes{gap:8px}#modes button{padding:0 10px;gap:7px}}
  @container (width<520px){#modes{grid-template-columns:1fr 1fr}}
}
kbd{font-family:inherit;font-size:12px;line-height:18px;border:1px solid color-mix(in srgb,currentColor 35%,transparent);padding:0 5px;min-width:20px;text-align:center;border-radius:5px}
@media(max-width:1040px){
  #masthead :is(#days,small),:root[data-page=now] #masthead #sync:not(.warning){display:none}
  #now{grid-template-columns:minmax(0,1.25fr) minmax(0,1fr)}
}
@media(max-width:800px){
  #now{display:flex;flex-direction:column}
  #now :is(.side,.queue){width:100%;position:static;max-height:none}
  #now #views{flex-wrap:wrap;padding-block:7px}#now #views>button{height:32px}
}
@media(max-height:950px){
  :root{--sky:204px;--pad:22px}
  #now{
    #views,#views>button{height:56px;min-height:56px}
    .head{min-height:46px;padding-block:6px 4px}
    section+section{margin-top:6px}
    .step{min-height:59px;padding-block:6px}
    .facts{gap:12px;margin-top:16px}
  }
}
:root[data-turn]::view-transition-old(root){animation:none}
:root[data-turn]::view-transition-new(root){animation:turn .42s cubic-bezier(.3,.7,.2,1)}
@keyframes turn{from{clip-path:circle(0 at var(--tx) var(--ty))}to{clip-path:circle(150vmax at var(--tx) var(--ty))}}
`
