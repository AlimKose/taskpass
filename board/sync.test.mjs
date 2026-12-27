import test from 'node:test'
import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import { openState, validateBackup } from './state.mjs'

const item={id:'plan:a',pin:true,note:'draft',status:'Continue'}
const settle=()=>new Promise(resolve=>setImmediate(resolve))

// Run the same self-contained function that is embedded in the page.
async function start(){
  const events={},store=new Map()
  const disk={revision:'a'.repeat(48),data:{version:1,items:[]}}
  const env={offline:false,fail:0,disk,store}
  const target={addEventListener(name,fn){events[name]=fn}}
  const open=runInNewContext('('+openState.toString()+')',{
    document:target,window:target,validateBackup,AbortSignal,clearTimeout,setTimeout,
    setInterval(fn){env.tick=fn},
    localStorage:{
      getItem:key=>store.get(key)??null,
      setItem(key,value){if(env.full)throw Error();store.set(key,value)},
      removeItem:key=>store.delete(key)
    },
    async fetch(url,opts){
      if(env.offline)throw Error()
      const msg=JSON.parse(opts.body)
      if(msg.action==='save'){
        if(env.fail)return {ok:false,status:env.fail}
        disk.data=msg.data
        disk.revision='b'.repeat(48)
      }
      return {ok:true,json:async()=>msg.action==='ping'?{ok:true}:disk}
    }
  })
  env.db=await open({},(text,issue)=>{env.text=text;env.issue=issue})
  env.warns=()=>{
    let warned=false
    events.beforeunload({preventDefault(){warned=true}})
    return warned
  }
  return env
}

test('closing warns for browser-only edits until an automatic retry saves them',async()=>{
  const e=await start()
  e.offline=true
  await e.tick()
  assert.match(e.text,/Disconnected/)
  assert.equal(e.warns(),false)
  e.db.set(item)
  assert.equal(e.warns(),true)
  assert.equal(e.store.get('taskpass.personal.v1.pending'),'yes')
  e.offline=false
  await e.tick()
  await settle()
  assert.deepEqual(e.disk.data.items,[item])
  assert.match(e.text,/saved to disk/)
  assert.equal(e.warns(),false)
})

test('a rejected save stays visible through a failed retry and clears after acknowledgement',async()=>{
  const e=await start()
  e.fail=503
  e.db.set(item)
  await settle()
  assert.match(e.text,/Save failed/)
  await e.tick()
  await settle()
  assert.match(e.text,/Save failed/)
  assert.equal(e.warns(),true)
  e.fail=0
  await e.db.check()
  await settle()
  assert.match(e.text,/saved to disk/)
  assert.equal(e.warns(),false)
})

test('an offline conflict keeps both copies and warns before leaving',async()=>{
  const e=await start()
  e.offline=true
  await e.tick()
  e.db.set(item)
  e.disk.revision='c'.repeat(48)
  e.disk.data.items.push({...item,note:'other edit'})
  e.offline=false
  await e.tick()
  assert.equal(e.db.locked,true)
  assert.equal(e.warns(),true)
  assert.equal(e.db.pack().items[0].note,'draft')
  assert.equal(e.disk.data.items[0].note,'other edit')
})

test('no storage available means an immediate export warning',async()=>{
  const e=await start()
  e.full=true
  e.offline=true
  await e.tick()
  e.db.set(item)
  assert.match(e.text,/Export JSON now/)
  assert.equal(e.warns(),true)
})
