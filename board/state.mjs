// Used on both sides of the local boundary. The person's own word for a row. What the plan itself says stands beside Open.
export const statuses = ['','In progress','In review','Blocked','On hold','Done']
// a mark set before these stays on disk and reads as one of them
export const oldStatuses = {Active:'In progress',Continue:'In progress',Follow:'In review','Follow up':'In review','Ready for deployment':'In review','Awaiting prod approval':'In review',Prod:'In review',
  'Code freeze':'Blocked','Deployment freeze':'Blocked','Release hold':'Blocked',Passive:'On hold',Snoozed:'On hold',Deployed:'Done'}
export function validateBackup(data) {
  const shape = (o, keys) => o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).sort().join('|')===keys
  if(!shape(data,'items|version') || data.version!==1 || !Array.isArray(data.items) || data.items.length>2000) throw Error('Invalid backup')
  const map=new Map()
  for(const x of data.items) {
    if(!shape(x,'id|note|pin|status') || typeof x.id!=='string' || !/^(plan|chat|project):[^\x00-\x1f]{1,1200}$/.test(x.id) ||
      map.has(x.id) || typeof x.pin!=='boolean' || ![...statuses,...Object.keys(oldStatuses)].includes(x.status) ||
      typeof x.note!=='string' || x.note.length>1000) throw Error('Invalid item')
    if(x.id.startsWith('project:') && (!x.pin || x.status || x.note || !/^project:[^\\/:*?"<>|]{1,255}$/.test(x.id) || /^project:\.{1,2}$/.test(x.id))) throw Error('Invalid project')
    map.set(x.id,x)
  }
  return map
}

export async function openState(access,notify) {
  const key='taskpass.personal.v1',mark=key+'.synced',pending=key+'.pending'
  const items=new Map()
  const pack=()=>({version:1,items:[...items.values()]})
  const replace=map=>{items.clear();for(const [id,item] of map)items.set(id,item)}
  let raw=null,revision='',blocked=false,locked=false,connected=false
  let dirty=false,writing=false,checking=false,timer,refresh=()=>{}
  let warning=''
  function report(text,issue=''){
    warning=issue
    notify(text,issue)
  }
  const call=async msg=>{
    if(!access) throw Error('Offline')
    const send=(headers,limit,body)=>fetch(access.origin+'/board',{method:'POST',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',
      headers,body,signal:AbortSignal.timeout(limit)})
    // The helper may have ended and another program taken its port: the key goes only to who proves to have it, as proofOf in local.mjs does
    const bytes=text=>new TextEncoder().encode(text)
    const hex=list=>Array.from(new Uint8Array(list),b=>b.toString(16).padStart(2,'0')).join('')
    const nonce=hex(crypto.getRandomValues(new Uint8Array(24)))
    const {proof}=await (await send({'X-Prove':nonce},4000)).json()
    const secret=await crypto.subtle.importKey('raw',bytes(access.token),{name:'HMAC',hash:'SHA-256'},false,['sign'])
    if(proof!==hex(await crypto.subtle.sign('HMAC',secret,bytes('taskpass board '+nonce))))throw Error('No proof')
    const res=await send({'Content-Type':'application/json','X-Board':access.token},msg.action==='ping'?4000:10000,JSON.stringify(msg))
    if(!res.ok) throw Error(String(res.status))
    return res.json()
  }
  const conflict=()=>{
    locked=true
    report('Conflict · export edits before using the disk copy','conflict')
  }
  function offline(rejected=false){
    connected=false
    if(locked)return
    if(!dirty)return report('Disconnected · type /taskpass board','offline')
    if(blocked)return report('Unsaved · Export JSON now','volatile')
    if(rejected || warning==='failed')return report('Save failed · edits in browser only','failed')
    report('Disconnected · edits in browser only','pending')
  }
  function cache(edited){
    if(blocked||locked)return
    try{
      if(localStorage.getItem(key)!==raw){conflict();return}
      const next=JSON.stringify(pack())
      localStorage.setItem(key,next)
      raw=next
      if(edited)localStorage.setItem(pending,'yes')
      if(!edited){localStorage.setItem(mark,revision);localStorage.removeItem(pending)}
    }catch{blocked=true}
  }
  async function flush(){
    if(!dirty||writing||locked||!connected)return
    writing=true
    dirty=false
    try{
      const result=await call({action:'save',revision,data:pack()})
      if(!/^[a-f0-9]{48}$/.test(result.revision))throw Error()
      revision=result.revision
      if(!locked && !dirty){
        cache(false)
        if(!locked)report('Connected · saved to disk')
      }
    }catch(e){
      dirty=true
      if(e.message==='409')conflict()
      else offline(/^\d{3}$/.test(e.message))
    }finally{
      writing=false
      if(dirty && connected && !locked)void flush()
    }
  }
  function save(wait=false){
    dirty=true
    cache(true)
    if(locked)return
    if(!connected){offline();return}
    // A retry is not an acknowledgement. Keep the alert until the save succeeds.
    if(!warning)notify('Connected · saving…','saving')
    clearTimeout(timer)
    if(wait)timer=setTimeout(flush,300)
    else void flush()
  }
  try{
    raw=localStorage.getItem(key)
    revision=localStorage.getItem(mark)||''
    if(raw!==null){
      replace(validateBackup(JSON.parse(raw)))
      dirty=localStorage.getItem(pending)==='yes'
    }
  }catch{
    // An unreadable draft is never an instruction to replace disk state with an empty list.
    dirty=false;revision='';blocked=true
  }

  // Never overwrite another tab's disk revision. Losing the HTTP reply after a
  // successful save is safe when the two snapshots are already identical.
  async function reconnect(){
    const result=await call({action:'read'})
    const disk=validateBackup(result.data)
    if(locked)return
    const same=JSON.stringify(pack())===JSON.stringify(result.data)
    if(dirty && result.revision && revision!==result.revision && !same){
      for(const [id,value] of disk)if(value.pin)items.set(id,{...(items.get(id)||value),pin:true})
      conflict();refresh();return
    }
    // Apply a complete offline draft only to the exact revision it was based on.
    if(!same && !(dirty && revision && result.revision===revision)){
      for(const [id,value] of items){
        const saved=disk.get(id)
        if(!saved && (!revision||!result.revision||dirty))disk.set(id,value)
        else if(saved && !revision && value.pin && !saved.pin)disk.set(id,{...saved,pin:true})
      }
      if(disk.size>2000){conflict();return}
      replace(disk)
    }
    revision=result.revision
    connected=true
    dirty=false
    if(result.recovered||JSON.stringify(pack())!==JSON.stringify(result.data))save()
    else{
      cache(false)
      if(!locked)report('Connected · on disk')
    }
    refresh()
  }
  async function check(){
    if(checking||writing||locked||document.hidden)return
    checking=true
    try{
      if(!connected)await reconnect()
      else if(!(await call({action:'ping'})).ok)throw Error()
    }catch{if(!writing)offline()}
    finally{checking=false}
  }
  window.addEventListener('storage',e=>{if(e.key===key||e.key===null)conflict()})
  window.addEventListener('beforeunload',e=>{
    // Browser storage alone does not confirm that a draft reached disk.
    if(writing || dirty) {void flush();e.preventDefault();e.returnValue=true}
  })
  document.addEventListener('visibilitychange',()=>{if(document.hidden)void flush();else void check()})
  window.addEventListener('pageshow',e=>{if(e.persisted)void check()})
  try{await reconnect()}catch{offline()}
  if(access)setInterval(check,15000)
  return {items,call,pack,check,onRefresh:fn=>{refresh=fn},get locked(){return locked},
    async useDisk(){
      if(!locked)return
      const result=await call({action:'read'})
      const disk=validateBackup(result.data)
      if(!confirm('Replace these edits with the current disk copy? Export JSON first to keep your edits.'))return
      if(!blocked)raw=localStorage.getItem(key)
      replace(disk);revision=result.revision
      dirty=false;locked=false;connected=true;cache(false)
      if(!locked)report('Connected · on disk')
      refresh()
    },
    set(x,wait=false){
      if(locked){conflict();return false}
      if(!items.has(x.id)&&items.size>=2000){report('Item limit · export before editing','limit');return false}
      if(!x.pin&&!x.status&&!x.note)items.delete(x.id)
      else{validateBackup({version:1,items:[x]});items.set(x.id,x)}
      save(wait)
      return true
    },
    merge(incoming){
      if(locked||new Set([...items.keys(),...incoming.keys()]).size>2000)throw Error()
      for(const [id,x] of incoming)items.set(id,{...x,pin:x.pin||!!items.get(id)?.pin})
      save()
    }
  }
}

