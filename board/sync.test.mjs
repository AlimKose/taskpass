import test from 'node:test'
import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import { openState, validateBackup } from './state.mjs'
import { proofOf } from './local.mjs'

const item={id:'plan:a',pin:true,note:'draft',status:'Continue'}
const KEY='a1'.repeat(24)
// a call that nobody waits for makes its hash outside this thread
const settle=()=>new Promise(resolve=>setTimeout(resolve,100))

// Run the same self-contained function that is embedded in the page.
async function start(){
  const events={},store=new Map()
  const disk={revision:'a'.repeat(48),data:{version:1,items:[]}}
  const env={offline:false,fail:0,disk,store,got:[]}
  const target={addEventListener(name,fn){events[name]=fn}}
  const open=runInNewContext('('+openState.toString()+')',{
    document:target,window:target,validateBackup,AbortSignal,crypto,TextEncoder,clearTimeout,setTimeout,
    setInterval(fn){env.tick=fn},
    localStorage:{
      getItem:key=>store.get(key)??null,
      setItem(key,value){if(env.full)throw Error();store.set(key,value)},
      removeItem:key=>store.delete(key)
    },
    async fetch(url,opts){
      if(env.offline)throw Error()
      const nonce=opts.headers['X-Prove']
      // another program on the port: it says yes to all and gives back what it can
      if(env.foreign){env.got.push(JSON.stringify([url,opts]));return {ok:true,status:200,json:async()=>({...disk,ok:true,proof:nonce})}}
      if(nonce)return {ok:true,status:200,json:async()=>({proof:proofOf(KEY,nonce)})}
      assert.equal(opts.headers['X-Board'],KEY)
      const msg=JSON.parse(opts.body)
      if(msg.action==='save'){
        if(env.fail)return {ok:false,status:env.fail}
        disk.data=msg.data
        disk.revision='b'.repeat(48)
      }
      return {ok:true,json:async()=>msg.action==='ping'?{ok:true}:disk}
    }
  })
  env.db=await open({origin:'http://localhost:1',token:KEY},(text,issue)=>{env.text=text;env.issue=issue})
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

test('an open tab sends neither its key nor an edit to a program that took the port of the helper',async()=>{
  const e=await start()
  assert.match(e.text,/Connected/)
  e.foreign=true
  await e.tick()
  assert.match(e.text,/Disconnected/)
  e.db.set(item)
  await e.tick()
  await assert.rejects(e.db.call({action:'terminal',project:'demo'}))
  assert.ok(e.got.length>=3)
  for(const secret of [KEY,'draft','demo'])assert.ok(!e.got.join().includes(secret),secret+' was sent')
  assert.equal(e.warns(),true)
  // the helper is back
  e.foreign=false
  await e.tick()
  await settle()
  assert.deepEqual(e.disk.data.items,[item])
  assert.match(e.text,/saved to disk/)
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
