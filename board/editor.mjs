// The Plans page, a second look beside today's: at the left every open plan as a tree, project, branch, plan, at the right the chosen
// one with its open steps. A step opens in place. It is put into the page as text, so it uses nothing from outside its own body but
// what it is given, the same as nowPage in now.mjs; details(r) opens the window with the chats and the note of a row
export function editorPage({$,node,btn,rows,maps,now,away,acts,setMode,details}){
  const DAY=86400000,OLD=30
  const PATHS={
    fold:'m9 6 6 6-6 6',plan:'M6 3h8l4 4v14H6zM14 3v4h4',done:'m5 12 5 5 9-10',
    late:'M20.5 12a8.5 8.5 0 1 1-17 0 8.5 8.5 0 1 1 17 0ZM12 7v5l3 2',
    prod:'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
    ask:'M4 5h16v11h-8l-4 4v-4H4zM10 9a2 2 0 1 1 2.6 1.9c-.4.2-.6.5-.6 1',
    hold:'M9 6v12M15 6v12',do:'M7 5l11 7-11 7z',tell:'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 21h4'
  }
  const MODES={do:'Do',tell:'Tell',ask:'Ask'}
  const MEANS={do:'Auto sends it in its turn.',tell:'Auto sends it in its turn, and Claude is to say what it did.',ask:'It waits until you say yes in a chat. Auto does not send it.'}
  const ONLY={all:['All',()=>true],you:['Waits for you',r=>has(r,'word')],due:['Due',r=>has(r,'due')],run:['Running',r=>r.chats.some(c=>c.busy)]}
  const has=(r,g)=>!away(r)&&(r.items??[]).some(i=>i.g===g)
  function icon(name){
    const [s,p]=['svg','path'].map(tag=>document.createElementNS('http://www.w3.org/2000/svg',tag))
    for(const [k,v] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':1.8,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':true}))s.setAttribute(k,v)
    p.setAttribute('d',PATHS[name]);s.append(p)
    return s
  }
  const el=(tag,cls,...content)=>{const e=node(tag,null,cls);e.append(...content);return e}
  const span=(cls,...content)=>el('span',cls,...content)
  const local=new Date(now),today=[local.getFullYear(),local.getMonth()+1,local.getDate()].map(n=>String(n).padStart(2,'0')).join('-')
  const dayName=day=>day===today?'Today':new Date(day).toLocaleDateString('en-GB',{timeZone:'UTC',day:'numeric',month:'short',...(Math.abs(Date.parse(day)-now)>180*DAY?{year:'2-digit'}:{})})

  // what a person opened and chose, kept for the next load
  const KEPT='taskpass.plans',open=new Set()
  let chosen=null,only='all',step=null,at=null,shown=[]
  // what was folded while a filter or a search shows everything open
  const shut=new Set()
  function keep(){try{localStorage.setItem(KEPT,JSON.stringify({plan:chosen?.id,open:[...open].slice(0,500)}))}catch{}}

  // { id, name, row, kids, up }: row = the open plan it stands for
  let tops=[],byPlan=new Map()
  const newest=(a,b)=>(b.at??0)-(a.at??0)
  function build(){
    const plans=rows.filter(r=>r.file&&r.pending).sort(newest)
    byPlan=new Map()
    tops=Object.values(Object.groupBy(plans,r=>r.project)).map(list=>{
      const {project}=list[0],top={id:'project:'+project,name:project,kids:[]},mine=new Map(list.map(r=>[r.id,r])),spots=new Map([['root',top]])
      const nodes=maps.find(m=>m.project===project)?.nodes??[]
      for(const n of nodes)if(n.id!=='root')spots.set(n.id,{id:project+'/'+n.id,name:n.name,code:n.kind==='plan'||!/^[a-z]/.test(n.label??'')?'':n.label,row:mine.get(n.row),kids:[]})
      const root=mine.get(nodes.find(n=>n.id==='root')?.row)
      if(root)top.kids.push(leaf(root))
      for(const n of nodes)if(n.id!=='root')(spots.get(n.parent)??top).kids.push(spots.get(n.id))
      const placed=new Set(nodes.map(n=>n.row)),rest=list.filter(r=>!placed.has(r.id)),old=r=>away(r)||now-r.at>OLD*DAY
      top.kids.push(...rest.filter(r=>!old(r)).map(leaf))
      const late=rest.filter(old)
      if(late.length)top.kids.push({id:project+'/older',name:'Older',title:'Not touched for '+OLD+' days, or put away by you',kids:late.map(leaf)})
      trim(top)
      return top
    })
  }
  // in the tree a name goes without its date, the hint has all of it
  const short=s=>s.replace(/-20\d\d-\d\d(-\d\d)?$/,'')||s
  const leaf=r=>({id:r.id,name:r.file.slice(0,-3),row:r,kids:[]})
  // a branch stays while something under it is open
  function trim(n,up){
    n.up=up
    n.kids=n.kids.filter(k=>trim(k,n))
    if(n.row)byPlan.set(n.row.id,n)
    return Boolean(n.row||n.kids.length)
  }
  const under=n=>[...(n.row?[n.row]:[]),...n.kids.flatMap(under)]
  const above=n=>n?[...above(n.up),n]:[]
  // the one sign of a row, what matters most first
  const signOf=list=>list.some(r=>has(r,'due'))?'late':list.some(r=>has(r,'word'))?'ask':''

  const query=()=>$('edFind').value.trim().toLowerCase()
  const textOf=r=>[r.search??[r.title,r.project,r.file,...r.chats.map(c=>c.name)].join(' ').toLowerCase(),...(r.items??[]).map(i=>[i.id,i.title,i.full].join(' ').toLowerCase())].join(' ')
  const wide=()=>only!=='all'||Boolean(query())
  const isOpen=n=>wide()?!shut.has(n.id):open.has(n.id)
  function fold(n,on=!isOpen(n)){
    if(!n.kids.length)return
    if(wide())shut[on?'delete':'add'](n.id)
    else{open[on?'add':'delete'](n.id);keep()}
  }
  function drawTree(){
    const q=query(),fits=r=>ONLY[only][1](r)&&(!q||textOf(r).includes(q)),box=$('edTree'),lines=[]
    shown=[]
    function put(n,level){
      const plans=under(n).filter(fits)
      if(!plans.length)return
      const kids=n.kids.some(k=>under(k).some(fits)),on=kids&&isOpen(n),b=node('button',null,'node'+(n.up?'':' root'))
      const arrow=span('arrow',...(kids?[icon('fold')]:[]))
      arrow.onclick=e=>{e.stopPropagation?.();at=n;fold(n);drawTree();focus()}
      const own=on?(n.row?[n.row]:[]):plans,sign=signOf(own)
      const open=plans.reduce((s,r)=>s+(r.boxes?.open??0),0)
      b.append(arrow,...(n.code?[span('code',n.code)]:[]),span('name',short(n.name)),...(own.some(r=>r.chats.some(c=>c.busy))?[Object.assign(span('live'),{title:'A chat writes now'})]:[]),...(sign?[span('sign '+sign,icon(sign))]:[]),span('count',String(open)))
      b.title=[n.row?.title??n.title??n.name,open+' open '+(open===1?'step':'steps')+(n.row&&!n.kids.length?'':', '+plans.length+(plans.length===1?' plan':' plans')),sign==='late'?'due':sign?'waits for you':''].filter(Boolean).join(' · ')
      b.style.paddingLeft=8+(level-1)*16+'px'
      b.tabIndex=-1
      b.setAttribute('role','treeitem');b.setAttribute('aria-level',level);b.setAttribute('aria-selected',String(Boolean(n.row&&n.row===chosen)))
      if(kids)b.setAttribute('aria-expanded',String(on))
      b.onclick=()=>{
        at=n
        if(n.row&&n.row!==chosen){choose(n.row);if(kids)fold(n,true)}
        else fold(n)
        drawTree();focus()
      }
      shown.push({n,b});lines.push(b)
      if(on)for(const k of n.kids)put(k,level+1)
    }
    for(const n of tops)put(n,1)
    if(!lines.length)lines.push(node('p',rows.length?'No plan fits. Try another word or press All.':'No plan is open.','none'))
    box.replaceChildren(...lines)
    const here=shown.find(x=>x.n===at)??shown.find(x=>x.n.row&&x.n.row===chosen)??shown[0]
    at=here?.n??null
    if(here)here.b.tabIndex=0
    for(const b of $('edOnly').querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.only===only))
  }
  function focus(){const x=shown.find(x=>x.n===at);if(x){x.b.focus({preventScroll:true});x.b.scrollIntoView({block:'nearest'})}}
  // the first plan that fits, with the step that made it fit
  function first(){
    const n=shown.find(x=>x.n.row&&ONLY[only][1](x.n.row)&&(!query()||textOf(x.n.row).includes(query())))?.n
    if(!n)return
    at=n;choose(n.row)
    const g={you:'word',due:'due'}[only]
    step=g?n.row.items.find(i=>i.g===g&&!i.ask)??null:null
    drawTree();drawPlan()
  }
  function choose(r){
    chosen=r;step=null
    keep();drawPlan();$('edPlan').scrollTop=0
  }

  const stateOf=i=>i.g==='due'?['late',i.day<today?'Overdue '+dayName(i.day):'Today']:i.live?['prod','Prod']:i.mode==='ask'?['ask','Ask']:i.g==='next'?['hold',dayName(i.day)]:i.hold?['hold','On hold']:[i.mode==='tell'?'tell':'do',i.step?'Next':i.mode==='tell'?'Tell':'Do']
  function line(r,i){
    const [tone,word]=stateOf(i),on=step===i,b=btn('',()=>{step=on?null:i;drawPlan();again(i)},'line')
    b.append(span('sign '+tone,icon(tone)),span('id',i.id??''),span('said',on&&cut(i)?i.full:i.title),span('state '+tone,word))
    b.setAttribute('aria-expanded',String(on))
    i.at=b
    const box=on&&more(r,i)
    return box&&box.childElementCount?[b,box]:[b]
  }
  // a long first sentence is cut in the list, and then its full text starts with the same words
  const cut=i=>Boolean(i.full)&&i.title.endsWith('…')
  const again=i=>i.at?.focus({preventScroll:true})
  function more(r,i){
    const box=el('div','more'),fact=(name,text)=>{if(text)box.append(el('p','',node('b',name),' '+text))}
    if(i.full&&!cut(i))box.append(node('p',i.full))
    fact('Waits for',i.hold);fact('Done when',i.check)
    if(i.key!==undefined&&!i.live){
      const mode=i.mode??'do',buttons=Object.keys(MODES).map(m=>{
        const b=btn('',()=>set(r,i,m,buttons),m);b.append(icon(m),MODES[m]);b.setAttribute('aria-pressed',String(m===mode));return b
      })
      const group=el('div','set',...buttons);group.setAttribute('role','group');group.setAttribute('aria-label','Mode of this step')
      box.append(group,node('p',MEANS[mode]+(i.hold&&mode!=='ask'?' First its hold has to end.':''),'dim'))
    }
    return box
  }
  // written into the plan by the helper, as on the first page. No key of the keyboard does it
  async function set(r,i,mode,buttons){
    if(mode===(i.mode??'do'))return
    for(const b of buttons)b.disabled=true
    const key=await setMode(r,i.key,mode)
    for(const b of buttons)b.disabled=false
    if(key===undefined)return
    if(step===i)step=r.items?.find(x=>x.key===key)??null
    drawOnly();drawTree();drawPlan()
    if(chosen===r)$('edPlan').querySelectorAll('.set button')[Object.keys(MODES).indexOf(mode)]?.focus()
  }
  function drawPlan(){
    const d=$('edPlan'),r=chosen
    if(!r){d.replaceChildren(node('p','No plan is open. A plan with an open step in a .task folder stands here.','none'));return}
    const {open=0,total=0}=r.boxes??{},items=r.items??[],asks=items.filter(i=>i.ask),said=items.filter(i=>!i.ask&&i.m===undefined),steps=items.filter(i=>i.m!==undefined&&!i.finding),found=items.filter(i=>i.finding)
    const way=above(byPlan.get(r.id)?.up).map(n=>n.name),bar=node('progress')
    bar.max=total||1;bar.value=total-open;bar.setAttribute('aria-label','Done steps')
    const buttons=el('div','actions',...acts(r),btn('Details',()=>details(r)))
    const chat=r.chats.find(c=>c.open)
    const part=(name,list)=>list.length?[el('h2','',name,span('count',String(list.length))),el('div','lines'+(list.some(i=>i.id)?'':' bare'),...list.flatMap(i=>line(r,i)))]:[]
    d.replaceChildren(el('div','plan',
      node('p',[...way,r.file].join(' › '),'way'),node('h1',r.title),
      el('div','stand',bar,span('',open+' open, '+(total-open)+' done'),...(chat?[span('do',(chat.busy?'Writes now: ':'Open in chat: ')+chat.name)]:[])),buttons,
      ...asks.map(i=>el('div','question',span('sign ask',icon('ask')),el('div','',node('b','Your answer is needed'),node('p',[i.title,i.full].filter(Boolean).join(' '))))),
      ...(r.wait&&!steps.some(i=>i.hold===r.wait)&&!found.some(i=>i.hold===r.wait)?[node('p','The plan waits for: '+r.wait,'dim')]:[]),
      ...part('Next step by the last handoff',said),...part('Open steps',steps),...part('Findings',found),
      ...(steps.length+found.length<open?[node('p','Not all open steps are listed here. Open the plan to see them.','dim')]:[])))
  }
  function drawOnly(){
    const plans=rows.filter(r=>r.file&&r.pending)
    $('edOnly').replaceChildren(...Object.entries(ONLY).map(([k,[name,fits]])=>{
      const b=btn('',()=>{only=k;shut.clear();at=null;drawTree();if(k!=='all')first()},k)
      b.dataset.only=k;b.title=k==='all'?'All open plans':'Plans, not steps';b.append(name,node('strong',String(plans.filter(fits).length)))
      b.setAttribute('aria-pressed',String(k===only))
      return b
    }))
  }
  $('edFind').oninput=()=>{shut.clear();drawTree()}
  $('edFind').onkeydown=e=>{
    if(e.key==='Escape'){$('edFind').value='';drawTree()}
    else if(e.key==='ArrowDown'){e.preventDefault();focus()}
    else if(e.key==='Enter')first()
  }
  // the keys of a tree: https://www.w3.org/WAI/ARIA/apg/patterns/treeview/
  $('edTree').onkeydown=e=>{
    const i=shown.findIndex(x=>x.n===at),n=at
    if(i<0||e.ctrlKey||e.altKey||e.metaKey)return
    const go=k=>{if(shown[k])at=shown[k].n}
    if(e.key==='ArrowDown')go(i+1)
    else if(e.key==='ArrowUp')go(i-1)
    else if(e.key==='Home')go(0)
    else if(e.key==='End')go(shown.length-1)
    else if(e.key==='ArrowRight'){if(shown[i].b.getAttribute('aria-expanded')==='false')fold(n,true);else if(shown[i+1]?.n.up===n)go(i+1)}
    else if(e.key==='ArrowLeft'){if(shown[i].b.getAttribute('aria-expanded')==='true')fold(n,false);else if(n.up)at=n.up}
    else return
    e.preventDefault();drawTree();focus()
  }
  document.addEventListener('keydown',e=>{
    if(document.documentElement.dataset.page!=='plans'||e.key!=='/'||e.ctrlKey||e.altKey||e.metaKey||document.querySelector('dialog[open]')||e.target.closest?.('input,select,textarea'))return
    e.preventDefault();$('edFind').focus();$('edFind').select()
  })
  build()
  let last
  try{last=JSON.parse(localStorage.getItem(KEPT))}catch{}
  if(Array.isArray(last?.open))for(const id of last.open.slice(0,500))if(typeof id==='string')open.add(id)
  chosen=(byPlan.get(last?.plan)?.row??rows.filter(r=>byPlan.has(r.id)).sort(newest)[0])??null
  for(const n of above(byPlan.get(chosen?.id)?.up))open.add(n.id)
  return ()=>{build();at=null;drawOnly();drawTree();drawPlan()}
}

export const editorCss=`
:root[data-page=plans]{background:var(--c-e-bg)}
:root[data-page=plans] body{display:flex;flex-direction:column;height:100vh;overflow:hidden}
:root[data-page=plans] body:before,:root[data-page=plans] :is(#top,#now,#home,#workList){display:none}
:root:not([data-page=plans]) #plans{display:none}
#plans{flex:1;min-height:0;display:grid;grid-template:48px minmax(0,1fr)/clamp(334px,26vw,400px) minmax(0,1fr);width:auto;max-width:none;margin:0;color:var(--c-e-ink);background:var(--c-e-bg);font-variant-numeric:tabular-nums;
  :focus-visible{outline:2px solid var(--c-e-acc);outline-offset:-2px}
  :is(h1,h2,p){margin:0;letter-spacing:0}
  svg{width:16px;height:16px;margin:0;flex:none;display:block}
  button,a{border-radius:5px;font-weight:400}
  :is(button,a):hover:not(:disabled){color:var(--c-e-ink);background:var(--c-e-fill)}
  .bar{grid-column:1/-1;display:flex;align-items:center;gap:4px;padding:0 16px;background:var(--c-e-side);border-bottom:1px solid var(--c-e-line)}
  .bar b{display:flex;align-items:center;gap:8px;font-size:15px;font-weight:600;margin-right:20px}
  .bar .logo{width:28px;height:28px}
  .bar :is(a,.theme){padding:6px 12px;color:var(--c-e-dim);font-size:14px}
  .bar [aria-current]{color:var(--c-e-ink);background:var(--c-e-sel);font-weight:600}
  .bar .end{margin-left:auto}
  .left{display:flex;flex-direction:column;min-height:0;background:var(--c-e-side);border-right:1px solid var(--c-e-line)}
  #edFind{margin:12px 12px 8px;height:34px;border-radius:6px;border-color:var(--c-e-line);background:var(--c-e-bg)}
  #edFind::placeholder{color:var(--c-e-dim)}
  #edOnly{display:flex;flex-wrap:wrap;gap:2px;padding:0 12px 10px;border-bottom:1px solid var(--c-e-line)}
  #edOnly button{display:flex;gap:5px;padding:3px 6px;font-size:13px;color:var(--c-e-dim)}
  #edOnly strong{font-weight:600}
  #edOnly [aria-pressed=true]{color:var(--c-e-ink);background:var(--c-e-sel)}
  #edTree{flex:1;overflow:auto;padding:6px 6px 24px;scrollbar-width:thin}
  .node{display:flex;align-items:center;gap:7px;width:100%;height:30px;padding:0 10px 0 8px;font-size:14px;text-align:left}
  .node.root{font-weight:600;margin-top:6px}
  .node[aria-selected=true],.node[aria-selected=true]:hover{background:var(--c-e-sel)}
  .arrow{display:flex;width:16px;height:30px;align-items:center;flex:none;color:var(--c-e-dim)}
  .node[aria-expanded=true] .arrow svg{transform:rotate(90deg)}
  .code{font:12px Consolas,monospace;color:var(--c-e-dim)}
  .name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis}
  .count{color:var(--c-e-dim);font-size:12.5px;font-weight:400}
  .node .count{min-width:22px;text-align:right}
  .live{width:8px;height:8px;border-radius:50%;background:var(--c-open);flex:none}
  .ask{color:var(--c-ask)}.hold{color:var(--c-hold)}.do{color:var(--c-open)}.tell{color:var(--c-blue-ink)}:is(.late,.prod){color:var(--c-bad)}
  .none{padding:16px 12px;color:var(--c-e-dim)}
  .dim{color:var(--c-e-dim)}
  #edPlan{overflow:auto}
  .plan{max-width:940px;padding:26px 36px 60px}
  .way{font-size:13px;color:var(--c-e-dim);overflow-wrap:anywhere}
  h1{display:block;font-size:22px;line-height:1.3;font-weight:600;margin:6px 0 12px;overflow-wrap:anywhere;text-wrap:pretty}
  .stand{display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;font-size:13.5px;color:var(--c-e-dim)}
  .stand .do{color:var(--c-open)}
  progress{appearance:none;width:160px;height:5px;border:0;border-radius:3px;overflow:hidden;background:var(--c-e-sel)}
  progress::-webkit-progress-bar{background:var(--c-e-sel)}
  progress::-webkit-progress-value{background:var(--c-e-acc)}
  progress::-moz-progress-bar{background:var(--c-e-acc)}
  .actions{gap:6px;flex-wrap:wrap;margin:16px 0 0}
  .actions>*{height:34px;padding:0 14px;display:flex;align-items:center;font-size:14px;color:var(--c-e-ink);background:var(--c-e-sel)}
  .actions>.primary,.actions>.primary:hover:not(:disabled){color:var(--c-onfill);background:var(--c-e-btn);box-shadow:none;font-weight:600}
  .question{display:flex;gap:12px;margin-top:22px;padding:14px 16px;border-left:3px solid var(--c-ask);background:var(--c-e-side)}
  .question .sign{padding-top:2px}
  .question p{margin-top:4px;line-height:1.5;overflow-wrap:anywhere}
  .plan>.dim{margin-top:16px;font-size:13.5px}
  h2{display:flex;align-items:baseline;gap:8px;font-size:14px;font-weight:600;margin:26px 0 6px}
  .lines{border-top:1px solid var(--c-e-line)}
  .line{display:grid;grid-template-columns:16px minmax(26px,auto) minmax(0,1fr) auto;gap:10px;align-items:baseline;width:100%;padding:8px 10px;border-radius:0;border-bottom:1px solid var(--c-e-line);font-size:14.5px;line-height:1.45;text-align:left;white-space:normal}
  .line .sign{align-self:start;padding-top:3px}
  .id{font:12.5px Consolas,monospace;color:var(--c-e-dim)}
  .bare .id{display:none}.bare .line{grid-template-columns:16px minmax(0,1fr) auto}.bare .more{padding-left:36px}
  .said{overflow-wrap:anywhere}
  .state{font-size:13px;white-space:nowrap}
  .line[aria-expanded=true]{background:var(--c-e-fill);border-bottom-color:transparent;font-weight:600}
  .more{display:grid;gap:10px;padding:4px 16px 16px 62px;background:var(--c-e-fill);border-bottom:1px solid var(--c-e-line);line-height:1.55;overflow-wrap:anywhere}
  .set{display:flex;gap:6px;margin-top:4px}
  .set button{display:flex;align-items:center;gap:7px;height:32px;padding:0 14px;border:1px solid var(--c-e-edge);font-size:14px}
  .set .do svg{color:var(--c-open)}.set .tell svg{color:var(--c-blue-ink)}.set .ask svg{color:var(--c-ask)}
  .set button{color:var(--c-e-ink)}
  .set [aria-pressed=true]{border-color:var(--c-e-acc);background:var(--c-e-sel);font-weight:600}
}
@media(max-width:800px){#plans{grid-template:48px minmax(0,2fr) minmax(0,3fr)/minmax(0,1fr)}#plans .left{border-right:0;border-bottom:1px solid var(--c-e-line)}#plans .plan{padding:18px 16px 40px}}
`
export const editorHtml=`<main id="plans"><div class="bar"><b><span class="logo" aria-hidden="true"></span>Taskpass</b><a href="#plans" aria-current="page">Plans</a><a href="#hours">Hours</a><a href="#work">Work</a><a class="end" href="#">Old look</a><button class="theme"></button></div>
<div class="left"><input type="search" id="edFind" placeholder="Search plans and steps" aria-label="Search plans and steps" maxlength="120" autocomplete="off"><div id="edOnly" role="group" aria-label="Which plans"></div><div id="edTree" role="tree" aria-label="Open plans"></div></div>
<div id="edPlan" role="region" aria-label="The chosen plan"></div></main>`
