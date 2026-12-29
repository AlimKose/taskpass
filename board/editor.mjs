// The Plans page, built as a code editor: a side bar with what is due, what waits for the person and what comes,
// and under them every open plan as a tree, project, branch, plan. In the middle the chosen plan as its own text, at the right the
// chosen step, below the chats that write now. It is put into the page as text, so it uses nothing from outside its own body but what
// it is given, the same as nowPage in now.mjs: text(r) asks the helper for the text of a plan, details(r,chat) opens the window with the
// chats and the note of a row
export function editorPage({$,node,btn,rows,maps,now,pinned,away,acts,setMode,text,details}){
  const DAY=86400000,OLD=30,TABS=5,PART=100
  const PATHS={
    fold:'m9 6 6 6-6 6',back:'m15 6-6 6 6 6',
    late:'M20.5 12a8.5 8.5 0 1 1-17 0 8.5 8.5 0 1 1 17 0ZM12 7v5l3 2',
    prod:'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
    ask:'M4 5h16v11h-8l-4 4v-4H4zM10 9a2 2 0 1 1 2.6 1.9c-.4.2-.6.5-.6 1',
    hold:'M9 6v12M15 6v12',go:'M7 5l11 7-11 7z',tell:'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 21h4'
  }
  const MODES={do:'Do',tell:'Tell',ask:'Ask'},SIGN={do:'go',tell:'tell',ask:'ask'}
  const MEANS={do:'Auto sends it in its turn.',tell:'Auto sends it in its turn, and Claude is to say what it did.',ask:'Auto waits for your yes in a chat.'}
  // the lists over the tree: their name and how many rows they show at first
  const LISTS={due:['Due now',3],word:['Waits for you',4],next:['Coming',4]}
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
  const KEPT='taskpass.plans',open=new Set(),folded=new Set(['next'])
  let chosen=null,step=null,at=null,shown=[],tabs=[],whole=null
  // what was folded while a search shows everything open
  const shut=new Set()
  function keep(){try{localStorage.setItem(KEPT,JSON.stringify({plan:chosen?.id,open:[...open].slice(0,500),tabs,folded:[...folded]}))}catch{}}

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
  const planText=r=>r.search??[r.title,r.project,r.file,...r.chats.map(c=>c.name)].join(' ').toLowerCase()
  const itemText=i=>[i.id,i.title,i.full,i.hold].join(' ').toLowerCase()
  const textOf=r=>[planText(r),...(r.items??[]).map(itemText)].join(' ')
  const isOpen=n=>query()?!shut.has(n.id):open.has(n.id)
  function fold(n,on=!isOpen(n)){
    if(!n.kids.length)return
    if(query())shut[on?'delete':'add'](n.id)
    else{open[on?'add':'delete'](n.id);keep()}
  }

  // what came last is first: a day that passed long ago is more often one that nobody waits for
  const byDay=(a,b)=>a.i.day<b.i.day?-1:a.i.day>b.i.day?1:newest(a.r,b.r)
  const ORDER={due:(a,b)=>byDay(b,a),next:byDay,word:(a,b)=>Number(pinned(b.r))-Number(pinned(a.r))||Number(!!b.i.ask)-Number(!!a.i.ask)||newest(a.r,b.r)}
  let lists={},drawn=[]
  function collect(){
    const all=rows.filter(r=>r.file&&r.pending&&!away(r)).flatMap(r=>(r.items??[]).map(i=>({r,i})))
    lists=Object.fromEntries(Object.keys(LISTS).map(g=>[g,all.filter(x=>x.i.g===g).sort(ORDER[g])]))
  }
  const stateOf=i=>i.ask?['ask','Question']:i.g==='due'?['late',i.day<today?'Overdue '+dayName(i.day):'Today']:i.live?['prod','Prod']:i.mode==='ask'?['ask','Ask']:i.g==='next'?['hold',dayName(i.day)]:i.hold?['hold','On hold']:[i.mode==='tell'?'tell':'go',i.step?'Next':i.mode==='tell'?'Tell':'Do']
  // one row of a list, or of the open steps where the text of the plan cannot be had
  function task(x,where){
    const [tone,word]=stateOf(x.i),b=btn('',()=>choose(x.r,x.i),'task')
    b.append(span('sign '+tone,icon(tone)),span('name',x.i.title),...(where?[span('where',where)]:[]))
    b.title=[x.i.title,x.r.project+' / '+x.r.file,word].join('\n')
    b.setAttribute('aria-pressed',String(x.i===step))
    drawn.push({x,b})
    return b
  }
  function drawLists(){
    const q=query(),box=$('edLists')
    drawn=drawn.filter(({b})=>$('edText').contains(b))
    const some=g=>lists[g].filter(({r,i})=>!q||planText(r).includes(q)||itemText(i).includes(q))
    // the first row can be reached by Tab, the arrow keys go on from there
    const put=list=>{list.forEach((b,i)=>{b.tabIndex=i?-1:0});return list}
    $('edTree').hidden=whole!==null
    if(whole){
      const list=some(whole),back=btn('',()=>show(null),'back')
      back.append(icon('back'),LISTS[whole][0]);back.title='Back to all lists and plans'
      box.replaceChildren(el('div','top',back,span('count',q?list.length+' of '+lists[whole].length:String(list.length))),...put(list.map(x=>task(x,x.r.project))),...(list.length?[]:[node('p',q?'No step fits. Try another word.':'Nothing here.','none')]))
      return
    }
    box.replaceChildren(...Object.entries(LISTS).map(([g,[name,n]])=>{
      const list=some(g),on=!folded.has(g),few=on?list.slice(0,n):[],part=el('div','list'),head=btn('',()=>{folded[on?'add':'delete'](g);keep();drawLists();$('edLists').querySelectorAll('.fold')[Object.keys(LISTS).indexOf(g)].focus()},'fold')
      head.append(span('arrow',icon('fold')),name);head.setAttribute('aria-expanded',String(on))
      part.dataset.list=g
      const all=list.length>few.length?btn('',()=>show(g),'all'):span('count',String(list.length))
      if(list.length>few.length){all.append(few.length?few.length+' of '+list.length:String(list.length),icon('fold'));all.title='View all '+list.length;all.setAttribute('aria-label',name+', view all '+list.length)}
      part.append(el('div','top',head,all),...put(few.map(x=>task(x))))
      return part
    }))
  }
  function show(g){whole=g;$('edFind').value='';drawSide();$('edLists').querySelector(g?'.back':'.all')?.focus()}
  function drawTree(){
    if(whole)return
    const q=query(),fits=r=>!q||textOf(r).includes(q),box=$('edTree'),lines=[]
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
      b.style.paddingLeft=10+(level-1)*14+'px'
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
    if(!lines.length)lines.push(node('p',rows.length?'No plan fits. Try another word.':'No plan is open.','none'))
    box.replaceChildren(...lines)
    const here=shown.find(x=>x.n===at)??shown.find(x=>x.n.row&&x.n.row===chosen)??shown[0]
    at=here?.n??null
    if(here)here.b.tabIndex=0
  }
  function drawSide(){drawLists();drawTree()}
  function focus(){const x=shown.find(x=>x.n===at);if(x){x.b.focus({preventScroll:true});x.b.scrollIntoView({block:'nearest'})}}
  // the first thing that fits the search, with the step that made it fit
  function first(){
    if(whole)return drawn.find(({b})=>$('edLists').contains(b))?.b.onclick()
    const q=query(),r=shown.find(x=>x.n.row&&textOf(x.n.row).includes(q))?.n.row
    if(r)choose(r,q?r.items?.find(i=>itemText(i).includes(q)):undefined)
  }

  // what a plan opens with: its question, what is due, what waits, its next step, else its first
  const mainOf=({items=[]})=>items.find(i=>i.ask)??items.find(i=>i.g==='due')??items.find(i=>i.g==='word')??items.find(i=>i.step)??items[0]??null
  function choose(r,i=mainOf(r),place='center'){
    const other=r!==chosen
    chosen=r;step=i
    if(other){
      doc=null
      if(!tabs.includes(r.id))tabs=[r.id,...tabs].slice(0,TABS)
      for(const n of above(byPlan.get(r.id)?.up)){open.add(n.id);shut.delete(n.id)}
      at=byPlan.get(r.id)??at
      drawTree();shown.find(x=>x.n===at)?.b.scrollIntoView({block:'nearest'})
      drawTabs();void load()
    }
    keep();mark(place);drawStep()
  }
  function drawTabs(){
    const list=tabs.map(id=>rows.find(r=>r.id===id)).filter(Boolean)
    $('edTabs').replaceChildren(...list.map(r=>{
      const b=btn((list.some(x=>x!==r&&x.file===r.file)?r.project+' / ':'')+r.file,()=>choose(r))
      b.title=r.project+' / '+r.file+'\n'+r.title;b.setAttribute('aria-pressed',String(r===chosen))
      return b
    }))
  }

  // the text on the page: { lines, open }, null while there is none. open = where the steps stand, and what the handoff names, by its title.
  // asked = which question an answer is for
  let doc=null,asked=0,lit=[]
  // what an item of the page is found by in the text: its key, or its title for what only the handoff says. A box of two alike has neither
  const by=i=>i.key!==undefined?['key',i.key]:i.ask?['ask',i.title]:i.step&&i.m===undefined?['next',i.title]:null
  const stands=(o,i)=>{const b=by(i);return !!b&&o[b[0]]===b[1]}
  function say(words,name,fn){
    $('edNote').hidden=!words
    $('edNote').replaceChildren(...(words?[node('span',words),...(name?[btn(name,fn)]:[])]:[]))
  }
  async function load(same=false){
    const r=chosen,n=++asked,box=$('edText')
    if(!r){say('');return box.replaceChildren(node('p','No plan is open. A plan with an open step in a .task folder stands here.','none'))}
    const top=same?box.scrollTop:0,slow=setTimeout(()=>{if(n===asked)say('Reading the plan…')},200)
    let got,why
    try{got=await text(r)}catch(e){why={400:'This plan is gone or too large to show here.',503:'The plan could not be read.'}[e.message]??'Not connected, so the text of the plan cannot be shown. Run board.cmd again.'}
    clearTimeout(slow)
    if(n!==asked)return
    lit=[]
    if(why){
      doc=null
      say(why+' These are its open steps from when the page was made.','Retry',()=>load())
      drawn=drawn.filter(({b})=>!box.contains(b))
      return box.replaceChildren(el('div','steps',...(r.items??[]).map(i=>task({r,i},stateOf(i)[1]))))
    }
    const items=r.items??[],named=['ask','next'].filter(k=>got[k]).map(k=>({line:got[k].line,end:got[k].line,[k]:got[k].title})).filter(o=>items.some(i=>stands(o,i)))
    const places=[...got.open,...named],first=new Set(places.map(o=>o.line))
    // a done step is dim with its wrapped lines
    let done=false
    doc={open:places,lines:got.text.split(/\r?\n/).map((s,i)=>{
      done=/^\s*- \[x\] /i.test(s)||done&&/^\s+\S/.test(s)&&!/^\s*(?:[-*+]|\d+[.)])\s/.test(s)
      const l=node('div',s,'ln'+(first.has(i+1)?' todo':done?' done':/^#{1,6}\s/.test(s)?' head':''))
      l.dataset.n=String(i+1)
      return l
    })}
    // parts of the text that are out of sight are not laid out
    const parts=[]
    for(let i=0;i<doc.lines.length;i+=PART){const some=doc.lines.slice(i,i+PART),p=el('div','part',...some);p.style.containIntrinsicSize='auto '+some.length*22+'px';parts.push(p)}
    box.replaceChildren(...parts)
    if(items.some(i=>by(i)&&!places.some(o=>stands(o,i))))say('The plan changed since this page was made.','Reload the page',()=>location.reload())
    else say('')
    mark(same?null:'center')
    if(same)box.scrollTop=top
    else if(!lit.length)box.scrollTop=0
  }
  // the lines of the chosen step, and its row in the lists
  function mark(place){
    for(const {x,b} of drawn)b.setAttribute('aria-pressed',String(x.i===step))
    for(const l of lit)l.classList.toggle('on',false)
    const o=step&&doc?.open.find(o=>stands(o,step))
    lit=o?doc.lines.slice(o.line-1,o.end):[]
    for(const l of lit)l.classList.toggle('on',true)
    if(!place||!lit.length)return
    // its part has only a guessed height until it is laid out, and the line would end up beside the view (seen in Chrome, 2026-12-29)
    lit[0].closest('.part').style.contentVisibility='visible'
    lit[0].scrollIntoView({block:place})
  }
  $('edText').onclick=e=>{
    // a text that was just marked to be copied is no press
    if(!doc||String(window.getSelection?.()??''))return
    const n=Number(e.target.closest('.ln')?.dataset.n),o=doc.open.find(o=>n>=o.line&&n<=o.end),i=o&&chosen.items?.find(i=>stands(o,i))
    if(i)choose(chosen,i,'nearest')
  }

  function drawStep(){
    const box=$('edStep'),r=chosen,i=step
    if(!r)return box.replaceChildren()
    const items=r.items??[],n=items.indexOf(i),{open=0,total=0}=r.boxes??{},facts=el('dl',''),cut=i?.full&&i.title.endsWith('…'),chat=r.chats.find(c=>c.open)
    const fact=(name,said)=>{if(said)facts.append(node('dt',name),node('dd',said))}
    const move=(cls,name,to)=>{const b=btn('',()=>{choose(r,items[to]);$('edStep').querySelector('.'+cls)?.focus()},cls);b.append(icon(cls==='before'?'back':'fold'));b.title=name;b.setAttribute('aria-label',name);b.disabled=!items[to];return b}
    const parts=[node('p',r.project+' / '+r.file,'way')]
    if(i){
      const [tone,word]=stateOf(i)
      parts.push(node('h2',cut?i.full:i.title),el('div','stand',span('sign '+tone,icon(tone)),span(tone,(i.id?i.id+' · ':'')+word),...(items.length>1?[span('nth',n+1+' of '+items.length),move('before','Previous step',n-1),move('after','Next step',n+1)]:[])))
      if(i.full&&!cut)parts.push(node('p',i.full,'full'))
      fact('Waits for',i.ask?'your answer':i.hold)
      fact('Done when',i.check)
    }else parts.push(node('h2',r.title))
    if(r.wait!==i?.hold)fact('The plan waits for',r.wait)
    if(!i?.step)fact('Next step of the plan',r.next||r.step)
    if(chat)fact(chat.busy?'Writes now':'Open in chat',chat.name)
    fact('Steps',open+' open, '+(total-open)+' done')
    parts.push(facts)
    if(i&&i.key!==undefined&&!i.live){
      const mode=i.mode??'do',buttons=Object.keys(MODES).map(m=>{
        const b=btn('',()=>set(r,i,m,buttons),m);b.append(span('sign '+SIGN[m],icon(SIGN[m])),MODES[m]);b.setAttribute('aria-pressed',String(m===mode));return b
      })
      const group=el('div','set',...buttons);group.setAttribute('role','group');group.setAttribute('aria-label','Mode of this step')
      parts.push(group,node('p',MEANS[mode]+(i.hold&&mode!=='ask'?' First its hold has to end.':''),'dim'))
    }
    box.replaceChildren(...parts,el('div','actions',...acts(r),btn('Details',()=>details(r))))
  }
  // written into the plan by the helper, as on the first page. No key of the keyboard does it
  async function set(r,i,mode,buttons){
    if(mode===(i.mode??'do'))return
    for(const b of buttons)b.disabled=true
    const key=await setMode(r,i.key,mode)
    for(const b of buttons)b.disabled=false
    if(key===undefined)return
    if(step===i)step=r.items?.find(x=>x.key===key)??mainOf(r)
    collect();drawSide()
    if(chosen!==r)return
    drawStep();$('edStep').querySelectorAll('.set button')[Object.keys(MODES).indexOf(mode)]?.focus()
    await load(true)
  }

  const running=()=>rows.flatMap(r=>r.chats.filter(c=>c.busy).map(c=>({r,c}))).sort((a,b)=>newest(a.c,b.c))
  function drawRun(){
    const list=running(),cell=(...x)=>el('td','',...x)
    const line=({r,c})=>el('tr','',cell(r.project),cell(r.file?btn(r.file,()=>choose(r)):'no plan'),cell(btn(c.name,()=>details(r,c.id))),cell(new Date(c.at).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})))
    $('edRun').replaceChildren(node('h2',list.length?'Running chats':'Running chats: none'),...(list.length?[el('table','',el('thead','',el('tr','',...['Project','Plan','Chat','Last activity'].map(s=>node('th',s)))),el('tbody','',...list.map(line)))]:[]))
  }
  $('edFind').oninput=()=>{shut.clear();drawSide()}
  $('edFind').onkeydown=e=>{
    if(e.key==='Escape'){$('edFind').value='';drawSide()}
    else if(e.key==='ArrowDown'){e.preventDefault();if(whole)$('edLists').querySelector('.task')?.focus();else focus()}
    else if(e.key==='Enter')first()
  }
  $('edLists').onkeydown=e=>{
    const by={ArrowDown:1,ArrowUp:-1}[e.key],all=[...$('edLists').querySelectorAll('button')],to=by&&all[all.indexOf(document.activeElement)+by]
    if(to){e.preventDefault();to.focus()}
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
  if(Array.isArray(last?.folded)){folded.clear();for(const g of last.folded)if(Object.hasOwn(LISTS,g))folded.add(g)}
  chosen=(byPlan.get(last?.plan)?.row??rows.filter(r=>byPlan.has(r.id)).sort(newest)[0])??null
  if(Array.isArray(last?.tabs))tabs=[...new Set(last.tabs)].filter(id=>byPlan.has(id)).slice(0,TABS)
  if(chosen){
    if(!tabs.includes(chosen.id))tabs=[chosen.id,...tabs].slice(0,TABS)
    step=mainOf(chosen)
  }
  for(const n of above(byPlan.get(chosen?.id)?.up))open.add(n.id)
  const draw=()=>{build();collect();at=null;drawSide();drawTabs();drawStep();drawRun();return load(doc!==null)}
  return Object.assign(draw,{show,project:()=>chosen?.project})
}

// what Now and Plans share stands in taskpass.mjs
export const editorCss=`
#plans{
  #edFind{flex:none;margin:10px 12px 4px}
  #edLists{flex:none;max-height:50%;overflow:auto;padding-bottom:6px;border-bottom:1px solid var(--c-edge)}
  #edLists:has(+#edTree[hidden]){flex:1;max-height:none;border:0}
  .top{display:flex;align-items:center;justify-content:space-between;height:28px;margin-top:4px;padding-right:14px}
  :is(.fold,.back){display:flex;align-items:center;gap:4px;flex:1;height:26px;padding-left:10px;font-size:12px;font-weight:600;text-align:left}
  .back{padding-left:8px}
  .all{display:flex;align-items:center;height:26px;padding-left:8px;color:var(--c-dim)}
  .all svg{width:14px;height:14px;margin-right:-5px}
  .task{display:flex;align-items:center;gap:7px;width:100%;height:26px;padding:0 14px;text-align:left}
  .name{flex:1;overflow:hidden;text-overflow:ellipsis}
  .where{max-width:42%;overflow:hidden;text-overflow:ellipsis;color:var(--c-dim)}
  .task[aria-pressed=true],.node[aria-selected=true]{background:var(--c-fill)}
  #edTree{flex:1;overflow:auto;padding:6px 0 20px}
  .node{display:flex;align-items:center;gap:5px;width:100%;height:26px;padding:0 14px 0 10px;text-align:left}
  .node.root{font-weight:600}
  .arrow{display:flex;width:14px;height:26px;align-items:center;flex:none;color:var(--c-dim)}
  .arrow svg{width:14px;height:14px}
  [aria-expanded=true]>.arrow svg{transform:rotate(90deg)}
  .code{font:12px "Cascadia Mono",Consolas,monospace;color:var(--c-dim)}
  .node .count{min-width:20px;text-align:right;font-weight:400}
  .live{width:7px;height:7px;border-radius:50%;background:var(--c-go);flex:none}
  #edTabs button{max-width:230px}
  .doc{display:flex;flex-direction:column}
  #edNote:not([hidden]){display:flex;align-items:center;gap:12px;padding:7px 16px;color:var(--c-hold);border-bottom:1px solid var(--c-edge)}
  #edNote button{flex:none;height:26px;padding:0 12px;border-radius:3px;color:var(--c-text);background:var(--c-fill)}
  #edText{flex:1;overflow:auto;padding:10px 0 40px;font:13px/22px "Cascadia Mono",Consolas,monospace}
  .part{content-visibility:auto}
  .ln{position:relative;min-height:22px;padding:0 18px 0 58px;white-space:pre-wrap;overflow-wrap:anywhere;tab-size:2}
  .ln:before{content:attr(data-n);position:absolute;left:0;width:38px;text-align:right;color:var(--c-dim)}
  .ln.head{font-weight:600}.ln.done{color:var(--c-dim)}.ln.todo{cursor:pointer}
  .ln.on{background:var(--c-fill)}
  .steps,#edText .none{font:13px/1.45 "Segoe UI Variable Text","Segoe UI",system-ui,sans-serif}
  .stand{display:flex;align-items:center;gap:6px}
  .nth{margin-left:auto;color:var(--c-dim)}
  .stand button{display:grid;place-items:center;width:26px;height:26px;border-radius:3px}
  .full{margin-top:12px}
  .actions>:last-child:nth-child(4){grid-column:1/-1}
  #edRun:has(table){height:168px}
  #edRun h2{padding:9px 16px 6px}
  table{width:100%;table-layout:fixed;border-collapse:collapse}
  :is(td,th){height:26px;padding:0 16px;text-align:left;font-weight:400;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  th{color:var(--c-dim)}
  tbody tr:hover{background:var(--c-fill)}
  td button{display:block;width:100%;height:26px;text-align:left;overflow:hidden;text-overflow:ellipsis}
  td button:hover{text-decoration:underline}
}
`
export const editorHtml='<main id="plans"><div class="left"><input type="search" id="edFind" placeholder="Search plans and steps" aria-label="Search plans and steps" maxlength="120" autocomplete="off"><div id="edLists"></div><div id="edTree" role="tree" aria-label="Open plans"></div></div>'+
  '<div class="desk"><div id="edTabs" class="strip" role="group" aria-label="The last plans"></div><div class="doc"><div id="edNote" role="status" hidden></div><div id="edText" role="region" aria-label="The text of the plan" tabindex="0"></div></div>'+
  '<div id="edStep" class="side" role="region" aria-label="The chosen step"></div><div id="edRun" class="below" role="region" aria-label="Running chats"></div></div></main>'
