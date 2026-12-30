import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import http from 'node:http'
import {fork,spawnSync} from 'node:child_process'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {boardKey,companion,helperCode,proofOf} from './local.mjs'
import {ask,ensure,start} from './client.mjs'

const own=JSON.parse(fs.readFileSync(new URL('../.claude-plugin/plugin.json',import.meta.url),'utf8')).version
const KEY='a1'.repeat(24)
const listen=(server,port,host)=>new Promise((ok,fail)=>{server.once('error',fail);server.listen(port,host,()=>ok(server.address().port))})
const probe=http.createServer(),six=await listen(probe,0,'::1').then(()=>true,()=>false)
probe.close()
// a program that is not the board and writes down all it is sent
async function foreign(t,answer,{port=0,host='127.0.0.1',stop}={}){
  const got=[]
  const server=http.createServer(async(req,res)=>{
    let body='';for await(const d of req)body+=d
    got.push(JSON.stringify([req.method,req.url,req.headers,body]))
    const [status,text]=answer(req)
    res.writeHead(status,{connection:'close'});res.end(text)
    if(stop&&body.includes('stop')){stop();server.close()}
  })
  t.after(()=>{server.close();server.closeAllConnections()})
  return {got,port:await listen(server,port,host)}
}
async function helper(t,port=0){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'board-client-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  const key=boardKey(dir),{server}=await companion(dir,{key,port,build:async()=>({html:'',projects:[]})})
  t.after(()=>{server.close();server.closeAllConnections()})
  return {key,port:server.address().port}
}
test('the launcher reaches the helper with its key, and no one where nothing listens',async t=>{
  const {key,port}=await helper(t)
  assert.deepEqual(await ask('ping',key,port),{ok:true,code:helperCode(),version:own})
  await assert.rejects(ask('ping',KEY,port),/another/)
  assert.deepEqual(await ask('stop',key,port),{ok:true})
  assert.equal(await ask('ping',key,port),null)
})
test('a listener that does not prove it knows the key gets nothing of it',async t=>{
  for(const answer of [()=>[200,'{}'],()=>[200,'{"ok":true,"proof":"'+'0'.repeat(64)+'"}'],()=>[200,'{"proof":7}'],()=>[200,'null'],()=>[403,'{}'],()=>[200,'<p>'],req=>[200,JSON.stringify({proof:req.headers['x-prove']??''})]]){
    const {got,port}=await foreign(t,answer)
    await assert.rejects(ask('ping',KEY,port),/taken/,String(answer))
    assert.ok(got.length>0)
    assert.ok(!got.join().includes(KEY),'the key was sent: '+answer)
  }
})
test('a helper of 0.4.0 or older, which can only show its page, is still reached and stopped',async t=>{
  const {got,port}=await foreign(t,req=>req.method==='GET'?[200,'<script>'+KEY+'</script>']:[req.headers['x-board']===KEY?200:403,'{"ok":true}'])
  assert.deepEqual(await ask('stop',KEY,port),{ok:true})
  assert.match(got.at(-1),/stop/)
})
// a browser may take ::1 for the name localhost: https://www.rfc-editor.org/rfc/rfc6761#section-6.3
test('the helper holds its port on ::1 too, so no other program can answer a browser there',{skip:!six&&'no ::1 here'},async t=>{
  const {port}=await helper(t)
  await assert.rejects(foreign(t,()=>[200,''],{port,host:'::1'}),{code:'EADDRINUSE'})
  const status=await new Promise((ok,fail)=>http.get({host:'::1',port,path:'/',headers:{host:'localhost:'+port,'sec-fetch-dest':'document'}},res=>{res.resume();ok(res.statusCode)}).on('error',fail))
  assert.equal(status,200)
})
test('the helper does not start when another program holds ::1, and stops on both',{skip:!six&&'no ::1 here'},async t=>{
  const other=await foreign(t,()=>[200,''],{host:'::1'})
  await assert.rejects(helper(t,other.port),{code:'EADDRINUSE'})
  assert.equal(await ask('ping',KEY,other.port),null)
  const {key,port}=await helper(t)
  await ask('stop',key,port)
  await foreign(t,()=>[200,''],{port,host:'::1'})
})
const board=fileURLToPath(new URL('./board.mjs',import.meta.url))
test('--again starts and makes nothing for someone who never opened the board',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'board-never-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  const r=spawnSync(process.execPath,[board,'--again'],{encoding:'utf8',env:{...process.env,CLAUDE_CONFIG_DIR:dir}})
  assert.deepEqual([r.status,r.stdout,r.stderr],[0,'',''])
  assert.deepEqual(fs.readdirSync(dir),[])
})
test('two sessions at once bring the address back with one helper, and it holds no project folder',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'board-again-')),key=boardKey(dir)
  const spare=http.createServer(),port=await listen(spare,0,'127.0.0.1')
  await new Promise(ok=>spare.close(ok))
  const cwd=[]
  const begin=(...a)=>start(...a,(file,args,options)=>{cwd.push(options.cwd);return fork(file,args,options)})
  t.after(async()=>{
    await ask('stop',key,port)
    for(let i=0;i<50&&await ask('ping',key,port).catch(()=>true);i++)await new Promise(r=>setTimeout(r,100))
    fs.rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:100})
  })
  await Promise.all([1,2].map(()=>ensure(dir,key,{again:true,port,begin})))
  assert.equal((await ask('ping',key,port)).version,own)
  assert.ok(cwd.length>0&&cwd.every(d=>d===dir),String(cwd))
  const before=cwd.length
  await ensure(dir,key,{again:true,port,begin})
  assert.equal(cwd.length,before)
})
test('--again replaces only a helper of a lower version; the launcher any with another code',async t=>{
  for(const [version,again,replaced] of [['0.0.9',true,true],[own,true,false],['99.0.0',true,false],[undefined,true,false],['x',true,false],[own,false,true]]){
    let stops=0,starts=0
    const old=await foreign(t,req=>req.headers['x-prove']?[200,JSON.stringify({proof:proofOf(KEY,req.headers['x-prove'])})]:[200,JSON.stringify({ok:true,code:'other',version})],{stop:()=>stops++})
    await ensure('',KEY,{again,port:old.port,begin:async()=>{starts++;return {ok:true}}})
    assert.deepEqual([version,again,stops,starts],[version,again,+replaced,+replaced])
  }
})

test('a change in any file the helper runs is another code of it, so the launcher replaces it',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'board-code-')),from=fileURLToPath(new URL('..',import.meta.url))
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
  for(const d of ['board','src','scripts','brand','.claude-plugin'])fs.cpSync(path.join(from,d),path.join(root,d),{recursive:true})
  const {helperCode}=await import(pathToFileURL(path.join(root,'board','local.mjs')).href)
  for(const file of ['board/local.mjs','board/steps.mjs','src/block.ts','src/waits.ts','scripts/guard.mjs']){
    const was=helperCode()
    fs.appendFileSync(path.join(root,file),'\n// changed\n')
    assert.notEqual(helperCode(),was,file)
  }
})
