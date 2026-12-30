import {placeNames,planMap} from './map-view.mjs'
import {graphForces} from './graph.mjs'
import {homePage,placesAround} from './home.mjs'
import {nowPage} from './now.mjs'
import {editorPage} from './editor.mjs'
export {validateBackup} from './state.mjs'

// One physical line per item, even when pasted notes contain tabs or newlines.
// Treat formula prefixes as text when imported into a spreadsheet.
// RFC 4180
export function tableCSV(rows,meta,status) {
  const cell = value => {
    const text=String(value ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g,' ').trim()
    // Where Excel splits at a semicolon, one inside the text starts a new field: https://owasp.org/www-community/attacks/CSV_Injection
    const safe=text.replace(/(^|;)(?=[\s"]*[=+\-@＝＋－＠])/gu,"$1'")
    return /[",]/.test(safe) ? '"'+safe.replaceAll('"','""')+'"' : safe
  }
  const lines=[['Pinned','Project','Session','Plan','Status','Private note','Last handoff','Next step','Plan URL','Continue'].join(',')]
  for(const r of rows){
    const m=meta(r)
    lines.push([m.pin?'Yes':'No',r.project,r.chats[0]?.name || r.title,r.file?'.task/'+r.file:'',
      status(r),m.note,r.left,nextOf(r),r.url,r.file?'continue from .task/'+r.file:''].map(cell).join(','))
  }
  return '\ufeff'+lines.join('\r\n')+'\r\n'
}

// Pinned rows first, then by the last activity. A row whose plan is gone has no date and goes last.
export function byDate(meta,oldest) {
  return (a,b)=>Number(meta(b).pin)-Number(meta(a).pin) || Number(b.at!==undefined)-Number(a.at!==undefined) || (oldest?a.at-b.at:b.at-a.at) || 0
}

// What the person put away by hand asks nothing of them
export function putAway(said){return ['On hold','Done'].includes(said)}
export function needsMe(r,said){return Boolean(r.pending&&r.question)&&!putAway(said)}
// its next step, or why it has none: then every open step is on hold
export function nextOf(r){return r.next||r.step||(r.wait?'On hold: '+r.wait:'')}
// what a row says of its plan; pending = the plan has open steps
export function saysNow(r){
  const ask=Boolean(r.pending&&r.question)
  return {ask,text:(ask?r.question:r.pending&&nextOf(r))||''}
}

// The badges beside Open: what the plan says of itself, by its boxes and its own words. today and day = YYYY-MM-DD
export function badgesOf(r,today){
  if(r.closed)return [{text:'Done',tone:'green',title:'Every step and finding of the plan is closed'}]
  if(!r.pending)return []
  const by=what=>r.from?.[what]?', by '+r.from[what]:''
  const out=[]
  if(r.prod)out.push({text:'Waiting prod',tone:'red',title:'Waits for your yes to go to prod'+by('prod')})
  if(r.day){
    const [,m,d]=r.day.split('-'),day=Number(d)+' '+['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][m-1]
    out.push({text:r.day===today?'Due today':(r.day<today?'Due ':'Next ')+day,tone:r.day>today?'orange':'red',title:'Waits for '+r.day+by('day')})
  }
  return out
}
// open of all boxes of the plan, 34/67
export function openOf(r){
  const b=r.boxes
  if(!b||!b.total)return {text:'–',title:''}
  const part=([open,total],one)=>total?open+' of '+total+' '+one+(total===1?'':'s'):''
  const m=b.modes
  return {text:b.open+'/'+b.total,title:'Open: '+[part(b.steps,'step'),part(b.findings,'finding')].filter(Boolean).join(', ')+(m?'. Do '+m.do+', tell '+m.tell+', ask '+m.ask+', on hold '+m.hold:'')}
}

// which page an address names. That of the map can name its project too, #map=shop
export function pageOf(hash){return /^#map(=|$)/.test(hash)?'map':hash==='#work'?'work':hash==='#hours'?'hours':'now'}

export async function start(){
  const $=id=>document.getElementById(id)
  const node=(tag,text,cls)=>{
    const x=document.createElement(tag)
    if(text!=null)x.textContent=text
    if(cls)x.className=cls
    return x
  }
  const btn=(s,fn,cls)=>{const b=node('button',s,cls);b.onclick=fn;return b}
  // the mark of a chat that writes; with words where no text beside it says so
  const working=words=>{
    const m=node('span',null,'works')
    for(let i=0;i<9;i++)m.append(node('i'))
    if(words){m.title=words;m.setAttribute('role','img');m.setAttribute('aria-label',words)}else m.setAttribute('aria-hidden','true')
    return m
  }
  const link=(s,url,cls)=>{const a=node('a',s,cls);a.href=url;a.title=url;return a}
  const fmt=n=>new Date(n).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})
  const {rows,access,now,maps,hours}=JSON.parse($('data').textContent)
  const normalTitle=document.title
  // the system's look until the person takes the other one
  const system=matchMedia('(prefers-color-scheme: dark)')
  const dark=()=>document.documentElement.dataset.theme?document.documentElement.dataset.theme==='dark':system.matches
  function look(){
    for(const b of document.querySelectorAll('.theme')){b.textContent=dark()?'☀ Light':'☾ Dark';b.title='Change to the '+(dark()?'light':'dark')+' look';b.setAttribute('aria-label',b.title)}
  }
  for(const b of document.querySelectorAll('.theme'))b.onclick=()=>{
    const next=dark()?'light':'dark',root=document.documentElement
    const change=()=>{root.dataset.theme=next;look()}
    // with no storage the choice lasts until the next load
    try{localStorage.setItem('taskpass.theme',next)}catch{}
    if(!document.startViewTransition||matchMedia('(prefers-reduced-motion: reduce)').matches)return change()
    // the new look opens as a circle from the button
    const at=b.getBoundingClientRect()
    root.style.setProperty('--tx',at.x+at.width/2+'px');root.style.setProperty('--ty',at.y+at.height/2+'px');root.dataset.turn=''
    const turning=document.startViewTransition(change)
    turning.ready.catch(()=>{});turning.finished.finally(()=>delete root.dataset.turn)
  }
  system.addEventListener('change',look)
  look()
  const alerts={
    offline:['Disconnected','Type /taskpass board in Claude Code to reconnect. Changes cannot reach disk while offline.'],
    pending:['Not saved to disk','Changes are in this browser only. Retrying automatically. Type /taskpass board in Claude Code if this persists.'],
    failed:['Save failed','Changes are in this browser only. Retrying automatically. Export JSON before leaving.'],
    volatile:['Unsaved changes','No safe copy yet. Export JSON now and keep this tab open.'],
    conflict:['Sync conflict','Another copy changed. Export your edits before using the disk copy.'],
    limit:['Item limit','This edit was not applied. Export JSON and free a slot.']
  }
  const db=await openState(access,(text,issue)=>{
    const alert=alerts[issue]
    if($('sync').textContent!==text)$('sync').textContent=text
    $('sync').className=alert?'warning':issue==='saving'?'saving':'connected'
    $('syncAlert').hidden=!alert
    document.title=alert?'⚠ '+alert[0]+' · Taskpass':issue==='saving'?'Saving… · Taskpass':normalTitle
    if(!alert)return
    const message=alert.join(' — ')
    if($('syncMessage').textContent!==message)$('syncMessage').textContent=message
    $('retry').hidden=issue==='limit'
    $('retry').textContent=issue==='conflict'?'Use disk copy':'Retry'
    $('saveCopy').hidden=issue==='offline'
  })
  $('saveCopy').onclick=()=>$('export').click()
  $('retry').onclick=async()=>{
    try {if(db.locked)await db.useDisk();else await db.check()}
    catch{toast('Disk unavailable. Type /taskpass board in Claude Code.')}
  }
  const meta=r=>db.items.get(r.id) ?? {id:r.id,note:'',status:'',pin:false}
  const status=r=>oldStatuses[meta(r).status] || meta(r).status
  const local=new Date(now),today=[local.getFullYear(),local.getMonth()+1,local.getDate()].map(n=>String(n).padStart(2,'0')).join('-')
  let tab='My work',page=0,oldest=false,active,session
  const toast=text=>{ ($('panel').open?$('panel'):$('plans').open?$('plans'):document.body).append($('toast')); $('toast').textContent=text;clearTimeout(toast.t);toast.t=setTimeout(()=>$('toast').textContent='',3600) }
  function copy(s,value,cls){
    return btn(s,async()=>{
      try {await navigator.clipboard.writeText(value);toast('Copied')}
      catch { $('manual').value=value;$('copy').showModal();$('manual').select() }
    },cls)
  }
  const filters={
    'Needs me':r=>needsMe(r,status(r)),
    'My work':r=>meta(r).pin || r.open || (!putAway(status(r)) && (r.recent || status(r) || meta(r).note)),
    Pinned:r=>meta(r).pin,Open:r=>r.open,Notes:r=>meta(r).note,All:()=>true
  }
  const names=new Set(rows.map(r=>r.id))
  function recover(){
    for(const [id] of db.items) if(!id.startsWith('project:') && !names.has(id)){
      names.add(id)
      rows.push({id,title:id.slice(5),project:'Unavailable',chats:[],missing:true})
    }
    const value=$('project').value
    $('project').replaceChildren(new Option('All projects',''))
    for(const p of [...new Set(rows.map(r=>r.project))].sort())$('project').add(new Option(p,p))
    $('project').value=value
    for(const r of rows)r.search=[r.title,r.project,r.file,...r.chats.map(c=>c.name+' '+c.id)].join(' ').toLowerCase()
  }
  recover()
  if(!rows.some(filters[tab]))tab='All'
  const tone={'In progress':'blue','In review':'violet',Blocked:'red','On hold':'orange',Done:'green'}
  function states(empty,select=node('select')){
    for(const value of statuses){
      const option=new Option(value||empty,value)
      option.dataset.tone=tone[value]||'neutral'
      select.add(option)
    }
    select.value=''
    return select
  }
  states('All statuses',$('filter'))
  const projectId=p=>'project:'+p
  function pinProject(p){
    if(!p)return
    const id=projectId(p)
    if(db.items.has(id))return
    if(db.set({id,pin:true,status:'',note:''}))draw()
  }
  $('pinProject').onclick=()=>{
    const selected=$('project').value
    const choices=[...new Set(rows.filter(r=>r.dir).map(r=>r.project))].sort()
    if(choices.includes(selected)&&!db.items.has(projectId(selected))){pinProject(selected);return}
    const available=choices.filter(p=>!db.items.has(projectId(p)))
    if(!available.length){toast('All projects are pinned');return}
    $('choices').replaceChildren(...available.map(p=>btn(p,()=>{pinProject(p);$('chooser').close()})))
    $('chooser').showModal()
  }
  $('chooser').querySelector('button').onclick=()=>$('chooser').close()
  // A press on the map acts on the plan it names. The row holds the chats the plan had when the board was made
  const actions={
    chats:n=>rows.find(r=>r.id===n.row)?.chats.map(c=>c.name)??[],
    project:(project,main)=>[btn('Open terminal',()=>act({action:'terminal',project}),main?'primary':'')],
    plan(project,n){
      const r=rows.find(r=>r.id===n.row),chat=r?.chats.find(c=>c.open)
      const out=[...(chat?[]:[btn('Continue in terminal',()=>act({action:'continue',project,file:n.file}),'primary')]),openPlan({project,file:n.file,code:n.code},chat?'primary':''),copy('Copy line','continue from .task/'+n.file)]
      if(r)out.push(btn('Details',()=>detail(r)))
      if(chat)out.push(node('p','Open now in the chat '+chat.name+'.','note'))
      return out
    }
  }
  $('toMap').hidden=!maps.length
  const openMap=maps.length?planMap({$,node,btn,maps,actions,graphForces,placeNames}):null
  function shortcuts(){
    const bar=$('shortcuts')
    bar.replaceChildren()
    for(const [id] of db.items){
      if(!id.startsWith('project:'))continue
      const name=id.slice(8)
      const group=node('div',null,'shortcut')
      const show=btn(name,()=>{
        const on=$('project').value===name
        $('project').value=on?'':name
        $('find').value='';$('filter').value=''
        tab=on?'My work':'All';reset()
      })
      show.setAttribute('aria-pressed',String($('project').value===name))
      show.disabled=![...$('project').options].some(o=>o.value===name)
      show.title=show.disabled?'Project unavailable in this scan':name
      const unpin=btn('×',()=>{
        if(confirm('Unpin project '+name+'? Session pins will stay.')){
          db.set({id,pin:false,status:'',note:''});draw()
        }
      })
      unpin.setAttribute('aria-label','Unpin project '+name)
      group.append(show,unpin);bar.append(group)
    }
  }
  db.onRefresh(()=>{
    const field=document.activeElement
    const id=field?.dataset.noteId
    recover();draw()
    if(document.documentElement.dataset.page==='now')first()
    if($('plans').open)plans.refresh()
    if(id){
      const next=[...$('list').querySelectorAll('.inline-note')].find(el=>el.dataset.noteId===id)
      if(next && next.value===field.value){
        next.focus({preventScroll:true})
        next.setSelectionRange(field.selectionStart,field.selectionEnd)
      }
    }
  })
  function reset(){page=0;draw()}
  $('find').oninput=$('project').onchange=$('filter').onchange=reset
  $('byDate').onclick=()=>{oldest=!oldest;reset()}
  $('prev').onclick=()=>{page--;draw()}
  $('next').onclick=()=>{page++;draw()}
  $('clear').onclick=()=>{for(const id of ['filter','project','find'])$(id).value='';tab='My work';oldest=false;reset()}
  let filtered=[]
  function download(ext,type,contents){
    const url=URL.createObjectURL(new Blob([contents],{type}))
    const a=link('',url);a.download='taskpass-'+new Date().toISOString().slice(0,10)+'.'+ext;a.click()
    setTimeout(()=>URL.revokeObjectURL(url),5000)
  }
  $('export').onclick=()=>download('json','application/json',JSON.stringify(db.pack()))
  $('csv').onclick=()=>download('csv','text/csv;charset=utf-8',tableCSV(filtered,meta,status))
  // a menu closes when something is chosen, at a press beside it and at Escape
  document.addEventListener('click',e=>{if(!e.target.closest('#exports summary'))$('exports').open=false})
  $('exports').onkeydown=e=>{if(e.key==='Escape'){$('exports').open=false;$('exports').firstChild.focus()}}
  $('import').onclick=()=>$('backup').click()
  $('backup').onchange=async e=>{
    const f=e.target.files[0];e.target.value=''
    if(!f)return
    try{
      if(f.size>16777216)throw Error()
      const map=validateBackup(JSON.parse(await f.text()))
      if(!confirm('Import '+map.size+' items and replace matching notes and statuses? Current pins stay pinned.'))return
      db.merge(map);recover();reset()
    }catch{toast('Could not import this backup. Check the format and size.')}
  }
  function editor(r){
    const a=link('Open VS Code',r.editor,'editor')
    a.title='Open '+r.project+' in a new VS Code window'
    return a
  }
  async function run(r,action){
    try{
      const {output}=await db.call({action,project:r.project})
      if(active===r)$('output').textContent=output||'No results'
    }catch(e){
      const msg=e.message==='429'?'Wait a moment and try again.':'Tool unavailable. Type /taskpass board in Claude Code.'
      $('output').textContent=msg
    }
  }
  const terminal=r=>btn('Open Terminal',()=>act({action:'terminal',project:r.project}),'term')
  // The helper opens these. Without it only a plan can still be opened, by the link VS Code answers to
  async function act(msg,fallback){
    try{toast((await db.call(msg)).output)}
    catch(e){
      if(e.message==='429')toast('Wait a moment and try again.')
      else if(e.message==='400')toast('This plan or project is gone. Reload the page.')
      else if(fallback)location.href=fallback
      else toast(e.message==='503'?'It could not be opened.':'Not connected. Type /taskpass board in Claude Code.')
    }
  }
  // the mode of a step, written into its plan by the helper. Gives the step's new key, or nothing when it was not written
  async function setMode(r,step,mode){
    try{
      const {key,row}=await db.call({action:'mode',project:r.project,file:r.file,step,mode})
      for(const k of ['left','next','question','step','wait','boxes','prod','day','from','items'])delete r[k]
      Object.assign(r,row);draw()
      toast('Saved in the plan')
      return key
    }catch(e){
      toast({400:'This plan or project is gone. Reload the page.',409:'The step changed meanwhile, nothing was written. Reload the page.',429:'Wait a moment and try again.',503:'It could not be saved. Reload the page to see what the plan says.'}[e.message]??'Not connected. Type /taskpass board in Claude Code.')
    }
  }
  function openPlan(r,cls){
    const a=link('Open in VS Code',r.code,cls)
    a.title='Open .task/'+r.file+' in VS Code'
    a.onclick=e=>{e.preventDefault();void act({action:'plan',project:r.project,file:r.file},r.code)}
    return a
  }
  function viewPlan(r,item,label,cls){
    const b=btn(label,()=>plans.present(r,item),cls)
    b.title='View '+r.project+' / '+r.file+' in Taskpass'
    b.setAttribute('aria-haspopup','dialog')
    return b
  }
  function compact(control,label,description=control.title||control.textContent){
    control.textContent=label
    control.title=description
    control.setAttribute('aria-label',description)
    return control
  }
  function noteField(r,title){
    const field=node('textarea',null,title?'inline-note':'')
    field.value=meta(r).note
    field.maxLength=1000
    field.placeholder=title?'Add note…':'Private note, excluded from prompts'
    field.setAttribute('aria-label',title?'Private note · '+title:'Private note')
    if(title){
      field.rows=1
      field.dataset.noteId=r.id
      field.title=field.value||'Add a private note'
      field.onblur=()=>{field.scrollTop=0;field.scrollLeft=0}
    }else field.id='note'
    field.oninput=()=>{
      const current=meta(r)
      if(!db.set({...current,note:field.value},true)){
        field.value=current.note
        toast($('sync').textContent)
        return
      }
      // typed in the details: the row's own field follows, the table stays as it is
      const inline=title?field:[...$('list').querySelectorAll('.inline-note')].find(el=>el.dataset.noteId===r.id)
      if(inline){inline.value=field.value;inline.title=field.value||'Add a private note'}
      // Keep the editor and selection alive even if the edit removes a match.
      if(Boolean(current.note)!==Boolean(field.value) || $('find').value)draw(true)
    }
    return field
  }
  function detail(r,id){
    active=r
    const d=$('detail')
    d.replaceChildren()
    const c=r.chats.find(c=>c.id===id) || r.chats[0]
    session=c?.id
    d.append(node('small',r.project),node('h2',r.title))
    const group=node('div',null,'actions')
    if(r.file){
      group.append(...(r.open?[]:[btn('Continue in terminal',()=>act({action:'continue',project:r.project,file:r.file}),'primary')]),openPlan(r,r.open?'primary':''),copy('Copy full prompt',r.prompt),copy('Copy URL',r.url))
    }
    if(r.dir)group.append(editor(r),terminal(r))
    d.append(group)
    for(const [name,value] of [['Open question',r.question],['Next step',r.next||r.step],['The plan waits for',!(r.next||r.step)&&r.wait],['Last handoff',r.left||'No handoff found.'],['Plan note',r.note]]){
      if(value)d.append(node('h3',name),node('p',value))
    }
    if(c){
      const sel=node('select')
      sel.setAttribute('aria-label','Chat history')
      for(const chat of r.chats)sel.add(new Option(chat.name+' · '+chat.id.slice(0,8),chat.id))
      sel.value=c.id;sel.onchange=()=>{watch.disconnect();detail(r,sel.value)}
      d.append(node('h3','Chat history · '+r.chats.length),sel,node('small',[c.busy?'Running':c.open?'Open':'Last seen',fmt(c.at),c.match].join(' · ')))
      if(c.warning || c.match==='Title only')d.append(node('p',c.warning||'Title match only. Verify the plan before resuming.','warning'))
      const open=link(c.folder?'Open project':'Open chat',c.folder || c.chat)
      if(c.folder)open.onclick=()=>setTimeout(()=>{open.href=c.chat;open.textContent='Open chat';open.onclick=null;toast('Wait for the project to open, then open the chat.')},0)
      const choices=node('div',null,'actions')
      choices.append(open,copy('Copy resume command','claude --resume '+session))
      d.append(choices)
    }
    const note=noteField(r)
    const receipt=node('small',$('sync').textContent,$('sync').className)
    const watch=new MutationObserver(()=>{receipt.textContent=$('sync').textContent;receipt.className=$('sync').className})
    watch.observe($('sync'),{childList:true,attributes:true})
    $('panel').onclose=()=>watch.disconnect()
    d.append(node('h3','Private note'),note,receipt)
    if(r.file && !r.pending)d.append(node('small','No open checklist items. Verify before resuming.'))
    if(r.dir){
      const tools=node('div',null,'actions')
      for(const [k,s] of [['location','Get-Location'],['plans','Recent plans'],['time','Get-Date']])tools.append(btn(s,()=>run(r,k)))
      const out=node('pre','PS '+r.dir+'>');out.id='output'
      d.append(node('h3','PowerShell · read-only'),tools,out)
    }
    if(!$('panel').open)$('panel').showModal()
  }
  for(const id of ['panel','copy'])$(id).querySelector('button').onclick=()=>$(id).close()
  $('panel').onclick=e=>{if(e.target===$('panel'))$('panel').close()}
  let pendingFilter=false
  $('list').addEventListener('focusout',e=>{
    if(pendingFilter && !$('list').contains(e.relatedTarget))setTimeout(()=>{
      if(pendingFilter && !$('list').contains(document.activeElement))draw()
    },0)
  })
  function draw(keepRows=false){
    const q=$('find').value.toLowerCase().trim(),p=$('project').value,s=$('filter').value
    $('filter').dataset.tone=tone[s]||'neutral'
    bar()
    if(!keepRows)shortcuts()
    const base=rows.filter(r=>(!p || r.project===p) && (!s || status(r)===s) && (!q || r.search.includes(q) || meta(r).note.toLowerCase().includes(q)))
    $('tabs').replaceChildren()
    for(const [key,match] of Object.entries(filters)){
      const b=btn(key,()=>{tab=key;reset()})
      b.append(node('span',base.filter(match).length))
      b.setAttribute('aria-pressed',String(key===tab))
      $('tabs').append(b)
    }
    const hits=base.filter(filters[tab]).sort(byDate(meta,oldest))
    pendingFilter=keepRows && (pendingFilter || hits.length!==filtered.length)
    filtered=hits
    $('csv').disabled=!hits.length
    $('csv').title='The '+hits.length+' rows the Work page shows now, including private notes'
    if(keepRows)return
    page=Math.max(0,Math.min(page,Math.ceil(hits.length/60)-1))
    const view=hits.slice(page*60,page*60+60)
    $('byDate').textContent='Date '+(oldest?'▲':'▼')
    $('byDate').title=$('byDate').ariaLabel=oldest?'Date, oldest first. Show newest first':'Date, newest first. Show oldest first'
    const list=$('list');list.replaceChildren()
    if(!view.length){
      const none=node('p',q||p||s?'No matches in '+tab+'. ':tab==='Needs me'?'No plan has an open question for you.':'Nothing here yet.','empty')
      if((q||p||s)&&base.length)none.append(btn('Show '+base.length+' in All',()=>{tab='All';reset()},'primary'))
      list.append(none)
    }
    for(const r of view){
      const m=meta(r),line=node('div',null,'row'+(m.pin?' pinned':''))
      const pin=btn(m.pin?'★':'☆',()=>{
        if(m.pin && !confirm('Unpin '+r.title+'?'))return
        db.set({...meta(r),pin:!m.pin});reset()
      },'star')
      pin.setAttribute('aria-label',(m.pin?'Unpin ':'Pin ')+r.title)
      pin.setAttribute('aria-pressed',String(m.pin))
      const project=node('span',r.project,'project')
      project.title=r.project
      const title=r.chats[0]?.name || r.title
      const pick=btn(title,()=>detail(r),'pick')
      pick.title=title+' · '+(r.next || r.left || 'View details')
      if(r.chats.some(c=>c.busy))pick.prepend(working('A chat writes now'))
      else if(r.open)pick.prepend(node('i',null,'dot'))
      if(r.chats[0]?.warning)pick.prepend(node('span','Check','flag check'))
      const who=node('div',null,'who')
      who.append(pick,r.file?viewPlan(r,null,'.task/'+r.file,'file'):node('span','Unlinked','file'))
      const say=saysNow(r),now=node('span',say.text||(r.file&&!r.pending?'No open steps':'–'),say.text?'now':'now none')
      now.title=say.text
      if(say.ask)now.prepend(node('span','Question','flag'))
      const count=openOf(r),open=node('div',null,'open'),number=node('span',count.text,'count'),badges=node('span',null,'badges')
      number.title=count.title
      for(const b of badgesOf(r,today)){
        const badge=node('span',b.text,'badge')
        badge.dataset.tone=b.tone;badge.title=b.title
        badges.append(badge)
      }
      open.append(number,badges)
      const state=states('Set status');state.value=status(r)
      state.dataset.tone=tone[state.value]||'neutral'
      state.setAttribute('aria-label','Status · '+title)
      state.onchange=()=>{db.set({...meta(r),status:state.value});draw()}
      const note=noteField(r,title)
      const actions=node('div',null,'actions')
      if(r.file)actions.append(compact(copy('Copy line','continue from .task/'+r.file),'Copy line','Copy line: continue from .task/'+r.file))
      if(r.dir)actions.append(compact(editor(r),'Code'),compact(terminal(r),'Term','Open Terminal in '+r.project))
      const date=node('span',r.at===undefined?'–':fmt(r.at),'date')
      if(r.at!==undefined)date.title='Last activity · '+new Date(r.at).toLocaleString('en-GB')
      line.append(pin,date,project,who,open,now,state,note,actions)
      list.append(line)
    }
    $('range').textContent=view.length?(page*60+1)+'–'+(page*60+view.length)+' of '+hits.length:'0 items'
    $('prev').disabled=!page;$('next').disabled=(page+1)*60>=hits.length
  }
  // The status bar opens the corresponding list on Now.
  function bar(){
    const live=rows.filter(r=>r.file&&r.pending&&!putAway(status(r))).flatMap(r=>r.items??[]),of=g=>live.filter(i=>i.g===g).length
    const count=(g,words)=>{const b=btn(of(g)+' '+words,()=>{
      if(location.hash)location.hash=''
      first.show(g)
    });b.title='View all';return b}
    const writing=rows.reduce((n,r)=>n+r.chats.filter(c=>c.busy).length,0),root=document.documentElement
    // motion that does not end needs a way to stop it (WCAG 2.2, 2.2.2)
    const still=btn('still' in root.dataset?'Play motion':'Pause motion',()=>{
      if('still' in root.dataset)delete root.dataset.still;else root.dataset.still=''
      still.textContent='still' in root.dataset?'Play motion':'Pause motion'
    },'still')
    $('edCounts').replaceChildren(count('due','due'),count('word',of('word')===1?'waits for you':'wait for you'),node('span',writing+' running'),...(writing?[still]:[]))
  }
  draw()
  const away=r=>putAway(status(r))
  function acts(r,selection){
    if(!r.file)return []
    const chat=r.chats.some(c=>c.open),keyed=(b,key)=>{b.dataset.key=key;return b}
    const plan=selection?viewPlan(r,selection.item,'Open plan',chat?'viewPlan primary':'viewPlan'):openPlan(r,chat?'primary':'')
    return [...(chat?[]:[btn('Continue in terminal',()=>act({action:'continue',project:r.project,file:r.file}),'primary')]),
      keyed(plan,'o'),keyed(copy('Copy line','continue from .task/'+r.file),'c')]
  }
  async function setFromPlan(r,key,mode){
    const next=await setMode(r,key,mode)
    if(next!==undefined)first.refresh(r,key,next)
    return next
  }
  const plans=editorPage({$,node,btn,working,rows,maps,now,pinned:r=>meta(r).pin,away,acts,setMode:setFromPlan,text:r=>db.call({action:'text',project:r.project,file:r.file}),details:detail})
  const home=homePage({$,node,btn,hours,now,placesAround,open(project){
    $('project').value=project;$('find').value='';$('filter').value='';tab='All';reset()
    location.hash='work'
  }})
  const first=nowPage({$,node,btn,working,rows,now,pinned:r=>meta(r).pin,away,setMode,acts,circle:home.circle})
  function turn(){
    const from=document.documentElement.dataset.page,named=pageOf(location.hash),page=named==='map'&&!openMap?'work':named
    $('peek').hidePopover?.()
    const leaving=$('plans').open&&location.hash!=='#plans'
    if(leaving)$('plans').close()
    document.documentElement.dataset.page=page
    for(const [id,name] of [['toNow','now'],['toWork','work'],['toMap','map'],['toHours','hours']])name===page?$(id).setAttribute('aria-current','page'):$(id).removeAttribute('aria-current')
    if(page==='hours')home()
    else if(page==='now')first()
    else if(page==='map'){
      // the project its address names, else the one chosen on the page one comes from
      let name=''
      try{name=decodeURIComponent(location.hash.slice(5))}catch{}
      openMap(name||(leaving?plans.project():from==='map'?'':$('project').value))
    }
    if(location.hash==='#plans')plans.present()
  }
  addEventListener('hashchange',turn)
  turn()
}

