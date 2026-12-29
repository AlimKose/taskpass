// The plan dialog opens on a Work file or the selected step from Now. The tree and recent files stay available inside it.
// It is put into the page as text, so it uses nothing from outside its own body but what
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
  // the optional lists: their name and how many rows they show at first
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
  let chosen=null,step=null,at=null,shown=[],tabs=[],sidebar='tree'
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
    if(sidebar==='tree')return box.replaceChildren()
    const some=g=>lists[g].filter(({r,i})=>!q||planText(r).includes(q)||itemText(i).includes(q))
    // the first row can be reached by Tab, the arrow keys go on from there
    const put=list=>{list.forEach((b,i)=>{b.tabIndex=i?-1:0});return list}
    if(sidebar!=='lists'){
      const list=some(sidebar),back=btn('',()=>show('tree'),'back')
      back.append(icon('back'),LISTS[sidebar][0]);back.title='Back to plan tree'
      box.replaceChildren(el('div','top',back,span('count',q?list.length+' of '+lists[sidebar].length:String(list.length))),...put(list.map(x=>task(x,x.r.project))),...(list.length?[]:[node('p',q?'No step fits. Try another word.':'Nothing here.','none')]))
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
  function show(g,clear=true){
    sidebar=g
    if(clear){$('edFind').value='';shut.clear()}
    drawSide()
    if(clear){
      if(g==='tree')focus()
      else $('edLists').querySelector('.back')?.focus()
    }
  }
  $('edListsToggle').onclick=()=>show(sidebar==='tree'?'lists':'tree',false)
  const narrow=matchMedia('(max-width:800px)')
  function revealPlan(){
    if(sidebar==='tree')shown.find(x=>x.n.row===chosen)?.b.scrollIntoView({block:'nearest'})
  }
  narrow.addEventListener('change',revealPlan)
  function drawTree(){
    if(sidebar!=='tree')return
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
  function drawSide(){
    const tree=sidebar==='tree'
    $('edTree').hidden=!tree
    $('edLists').hidden=tree
    $('edListsToggle').textContent=tree?'Steps':'Plan tree'
    drawLists()
    if(!tree)return
    drawTree()
    revealPlan()
  }
  function focus(){const x=shown.find(x=>x.n===at);if(x){x.b.focus({preventScroll:true});x.b.scrollIntoView({block:'nearest'})}}
  // the first thing that fits the search, with the step that made it fit
  function first(){
    if(sidebar!=='tree')return drawn.find(({b})=>$('edLists').contains(b))?.b.onclick()
    const q=query(),r=shown.find(x=>x.n.row&&textOf(x.n.row).includes(q))?.n.row
    if(r)choose(r,q?r.items?.find(i=>itemText(i).includes(q)):undefined)
  }

  // what a plan opens with: its question, what is due, what waits, its next step, else its first
  const mainOf=({items=[]})=>items.find(i=>i.ask)??items.find(i=>i.g==='due')??items.find(i=>i.g==='word')??items.find(i=>i.step)??items[0]??null
  function remember(r){
    if(!tabs.includes(r.id))tabs=[r.id,...tabs].slice(0,TABS)
    for(const n of above(byPlan.get(r.id)?.up)){open.add(n.id);shut.delete(n.id)}
    at=byPlan.get(r.id)??null
  }
  function choose(r,i,place='center'){
    const other=r!==chosen
    chosen=r;step=i??mainOf(r)
    if(i)panel(true)
    else if(narrow.matches)panel(false)
    if(other){
      doc=null
      remember(r)
      if(sidebar==='tree'){drawTree();revealPlan()}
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
    $('edTabs').querySelectorAll('button')[list.indexOf(chosen)]?.scrollIntoView({block:'nearest',inline:'nearest'})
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
    if(!same){say('');box.replaceChildren()}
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

  function panel(on){
    const toggle=$('edStepToggle')
    toggle.disabled=!chosen
    toggle.setAttribute('aria-expanded',String(on))
    toggle.textContent=on?'Hide details':'Step details'
    $('edStep').hidden=!on
  }
  $('edStepToggle').onclick=()=>{panel($('edStep').hidden);mark('nearest')}
  function drawStep(){
    const box=$('edStep'),r=chosen,i=step
    box.scrollTop=0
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
    const list=running(),bar=$('edRun')
    bar.hidden=!list.length
    const chats=el('div','chats')
    for(const {r,c} of list){
      const name=btn(c.name,()=>details(r,c.id),'chatName')
      const when=new Date(c.at).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})
      name.title=r.project+' / '+c.name+' · Last activity '+when
      name.setAttribute('aria-label',name.title)
      const project=r.file?btn(r.project,()=>choose(r),'chatPlan'):span('dim',r.project)
      project.title=r.file?'Show plan · '+r.project+' / '+r.file:'No linked plan'
      if(r.file)project.setAttribute('aria-label',project.title)
      chats.append(el('div','chat',project,name))
    }
    bar.replaceChildren(el('h2','','Running ',span('count',String(list.length))),chats)
  }
  $('edFind').oninput=()=>{shut.clear();drawSide()}
  $('edFind').onkeydown=e=>{
    if(e.key==='Escape'&&$('edFind').value){e.preventDefault();$('edFind').value='';drawSide()}
    else if(e.key==='ArrowDown'){e.preventDefault();if(sidebar!=='tree')$('edLists').querySelector('.task')?.focus();else focus()}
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
  const dialog=$('plans')
  dialog.onkeydown=e=>{
    if(e.key!=='/'||e.ctrlKey||e.altKey||e.metaKey||e.target.closest?.('input,select,textarea'))return
    e.preventDefault();$('edFind').focus();$('edFind').select()
  }
  $('edClose').onclick=()=>dialog.close()
  dialog.onclick=e=>{if(e.target===dialog)dialog.close()}
  dialog.onclose=()=>{
    if(dialog.open)return
    asked++
    doc=null
    if(location.hash==='#plans')history.replaceState(null,'',location.pathname)
  }
  build()
  let last
  try{last=JSON.parse(localStorage.getItem(KEPT))}catch{}
  if(Array.isArray(last?.open))for(const id of last.open.slice(0,500))if(typeof id==='string')open.add(id)
  if(Array.isArray(last?.folded)){folded.clear();for(const g of last.folded)if(Object.hasOwn(LISTS,g))folded.add(g)}
  chosen=(byPlan.get(last?.plan)?.row??rows.filter(r=>byPlan.has(r.id)).sort(newest)[0])??null
  if(Array.isArray(last?.tabs))tabs=[...new Set(last.tabs)].filter(id=>byPlan.has(id)).slice(0,TABS)
  function refresh(){
    build();collect();drawSide();drawTabs();drawStep();drawRun()
  }
  function present(r=chosen,item=null){
    if(dialog.open)return refresh()
    chosen=r
    step=r?(item??mainOf(r)):null
    sidebar='tree';$('edFind').value='';shut.clear()
    if(r){remember(r);keep()}
    panel(!!item&&!narrow.matches)
    dialog.showModal()
    refresh()
    void load()
  }
  return {present,refresh,project:()=>chosen?.project}
}

// what Now and Plans share stands in taskpass.mjs
export const editorCss=`
#plans{
  width:min(1600px,96vw);height:92vh;max-width:none;max-height:none;padding:0;overflow:hidden;border-radius:10px;
  h2{margin:0}
  #edClose{flex:none;display:grid;place-items:center;width:28px;height:28px;font-size:20px;color:var(--c-dim);border-radius:4px}
  .search,.planBar{display:flex;align-items:center;gap:6px;border-bottom:1px solid var(--c-edge)}
  .search{flex:none;padding:9px 10px}
  #edFind{flex:1;height:30px}
  #edListsToggle,#edStepToggle{flex:none;height:28px;padding:0 8px;border-radius:4px;font-weight:500;color:var(--c-b)}
  #edLists{flex:1;overflow:auto;padding-bottom:6px}
  .top{display:flex;align-items:center;justify-content:space-between;height:28px;margin-top:4px;padding-right:14px}
  :is(.fold,.back){display:flex;align-items:center;gap:4px;flex:1;height:26px;padding-left:10px;font-size:12px;font-weight:600;text-align:left}
  .back{padding-left:8px}
  .all{display:flex;align-items:center;height:26px;padding-left:8px;color:var(--c-dim)}
  .all svg{width:14px;height:14px;margin-right:-5px}
  .task{display:flex;align-items:center;gap:7px;width:100%;min-height:32px;padding:6px 14px;text-align:left}
  .name{flex:1;overflow:hidden;text-overflow:ellipsis}
  .task .name{white-space:normal;overflow-wrap:anywhere}
  #edLists .task{display:grid;grid-template-columns:16px 1fr;align-items:start;gap:2px 7px}
  #edLists .task .sign{margin-top:2px}
  .where{grid-column:2;overflow:hidden;text-overflow:ellipsis;color:var(--c-dim);font-size:12px}
  .task[aria-pressed=true],.node[aria-selected=true]{background:color-mix(in srgb,var(--c-b) 10%,var(--c-bg));box-shadow:inset 3px 0 var(--c-acc);color:var(--c-b);font-weight:600}
  #edTree{flex:1;overflow:auto;padding:6px 0 20px}
  .node{display:flex;align-items:center;gap:5px;width:100%;height:29px;padding:0 12px 0 10px;text-align:left}
  .node.root{font-weight:600}
  .arrow{display:flex;width:14px;height:26px;align-items:center;flex:none;color:var(--c-dim)}
  .arrow svg{width:14px;height:14px}
  [aria-expanded=true]>.arrow svg{transform:rotate(90deg)}
  .code{font:12px "Cascadia Mono",Consolas,monospace;color:var(--c-dim)}
  .node .count{min-width:20px;text-align:right;font-size:12px;font-weight:400}
  .live{width:7px;height:7px;border-radius:50%;background:var(--c-go);flex:none}
  .planBar{grid-column:1/-1;background:var(--c-side);padding-right:8px}
  #edTabs{flex:1;border:0;height:100%}
  #edTabs button{max-width:min(230px,100%);flex:none}
  #edStepToggle[aria-expanded=true]{background:var(--c-fill);color:var(--c-text)}
  .doc{display:flex;flex-direction:column;grid-column:1/-1}
  .desk:has(#edStep:not([hidden])) .doc{grid-column:1}
  #edNote:not([hidden]){display:flex;align-items:center;gap:12px;padding:7px 16px;color:var(--c-hold);border-bottom:1px solid var(--c-edge)}
  #edNote button{flex:none;height:26px;padding:0 12px;border-radius:3px;color:var(--c-text);background:var(--c-fill)}
  #edText{flex:1;overflow:auto;padding:16px 0 40px;font-size:14px;line-height:22px}
  .part{content-visibility:auto;max-width:1000px;margin:auto}
  .ln{position:relative;min-height:22px;padding:0 24px 0 64px;white-space:pre-wrap;overflow-wrap:anywhere;tab-size:2}
  .ln:before{content:attr(data-n);position:absolute;left:0;width:42px;text-align:right;color:var(--c-dim);font:12px/22px "Cascadia Mono",Consolas,monospace}
  .ln.head{font-size:16px;font-weight:600;padding-block:5px}
  .ln.done{color:var(--c-dim)}.ln.todo{cursor:pointer}
  .ln.todo:hover{background:var(--c-side)}
  .ln.on,.ln.on:hover{background:color-mix(in srgb,var(--c-b) 9%,var(--c-bg));box-shadow:inset 3px 0 var(--c-acc)}
  .steps,#edText .none{font:13px/1.45 "Segoe UI Variable Text","Segoe UI",system-ui,sans-serif}
  .stand{display:flex;align-items:center;gap:6px}
  .nth{margin-left:auto;color:var(--c-dim)}
  .stand button{display:grid;place-items:center;width:26px;height:26px;border-radius:3px}
  .full{margin-top:12px}
  .actions>:last-child:nth-child(4){grid-column:1/-1}
  #edRun{display:flex;align-items:center;gap:12px;padding:4px 12px;background:var(--c-side)}
  #edRun h2{flex:none;white-space:nowrap}
  #edRun .count{margin-left:4px}
  .chats{display:flex;gap:6px;overflow:auto hidden}
  .chat{display:flex;align-items:center;flex:none;max-width:min(100%,310px);padding:0 5px 0 9px;border:1px solid var(--c-edge);border-radius:5px;background:var(--c-bg)}
  .chat:before{content:"";flex:none;width:6px;height:6px;border-radius:50%;background:var(--c-go)}
  .chat>*{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:0 5px;line-height:28px}
  .chat>:first-child{max-width:min(138px,32vw);font-weight:600}
  .chatName{color:var(--c-dim)}
  .chat button:hover{color:var(--c-b);text-decoration:underline}
  @media(min-width:801px) and (max-width:1080px){
    grid-template-columns:226px minmax(0,1fr);
    .desk{grid-template-columns:minmax(0,1fr) 286px}
  }
  @media(max-width:800px){
    width:100vw;height:100dvh;border:0;border-radius:0;
    grid-template-rows:min(26vh,218px) minmax(0,1fr);
    .search{padding:5px 8px}
    .desk{grid-template:36px minmax(0,1fr) auto/minmax(0,1fr)}
    .doc,#edStep{grid-area:2/1}
    .desk:has(#edStep:not([hidden])) .doc{visibility:hidden}
    .ln{padding-inline:40px 12px}.ln:before{width:30px}
    #edRun{gap:8px;padding-inline:8px}
  }
}
`
export const editorHtml='<dialog id="plans" aria-label="Plan viewer"><div class="left"><div class="search"><input type="search" id="edFind" placeholder="Search plans…" aria-label="Search plans and steps" maxlength="120" autocomplete="off"><button id="edListsToggle" aria-controls="edLists edTree">Steps</button></div><div id="edLists" hidden></div><div id="edTree" role="tree" aria-label="Open plans"></div></div>'+
  '<div class="desk"><div class="planBar"><div id="edTabs" class="strip" role="group" aria-label="The last plans"></div><button id="edStepToggle" aria-controls="edStep" aria-expanded="false">Step details</button><button id="edClose" autofocus aria-label="Close plan" title="Close plan (Esc)">×</button></div><div class="doc"><div id="edNote" role="status" hidden></div><div id="edText" role="region" aria-label="The text of the plan" tabindex="0"></div></div>'+
  '<div id="edStep" class="side" role="region" aria-label="The chosen step" hidden></div><div id="edRun" class="below" role="region" aria-label="Running chats" hidden></div></div></dialog>'
