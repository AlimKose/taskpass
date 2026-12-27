import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import http from 'node:http'
import {boardKey,buildPage,companion,launch,planFile,storage} from './local.mjs'
import {statuses,validateBackup} from './state.mjs'

const item = {id:'plan:sample',note:'a',pin:true,status:'Release hold'}
const data = {version:1,items:[item]}
test('new and legacy states round trip',()=>{
  for(const status of [...statuses,'Active','Follow','Passive']){
    const state = validateBackup({version:1,items:[{...item,status}]})
    assert.equal(state.get(item.id).status,status)
  }
})
test('project shortcuts persist separately from plan pins and survive a restart',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'board-projects-'))
  const shortcut={id:'project:Demo',pin:true,note:'',status:''}
  const state={version:1,items:[item,shortcut]}
  const result=storage(dir).write('',state)
  assert.deepEqual(storage(dir).read().data,state)
  storage(dir).write(result.revision,data)
  assert.deepEqual(storage(dir).read().data,data)
  for(const patch of [{pin:false},{note:'abc'},{status:'Prod'},{id:'project:../demo'}])
    assert.throws(()=>validateBackup({version:1,items:[{...shortcut,...patch}]}))
})
test('disk recovery, latest mirror and stale saves',()=>{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'board-save-'))
  const db = storage(dir)
  const saved = db.write('',data)
  assert.deepEqual(storage(dir).read().data,data)
  assert.deepEqual(db.write('',{version:1,items:[]}),{conflict:true})
  fs.writeFileSync(path.join(dir,'personal.json'),'{')
  assert.equal(db.read().recovered,true)
  assert.deepEqual(db.read().data,data)
  db.write(saved.revision,data)
  assert.equal(db.read().recovered,false)
  assert.ok(fs.existsSync(path.join(dir,'personal.previous.json')))
})
function project(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'board-plan-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  fs.mkdirSync(path.join(dir,'.task'))
  fs.writeFileSync(path.join(dir,'.task','a-plan.md'),'# a')
  return dir
}
test('a terminal gets a console of its own: started straight from the helper it reads an empty input and closes at once',()=>{
  const t=launch('terminal','C:\\demo')
  assert.match(t.exe,/\\powershell\.exe$/)
  assert.ok(t.args.includes('-NonInteractive'))
  assert.match(t.env.BOARD_HOST,/\\conhost\.exe$/)
  assert.match(t.env.BOARD_ARGS,/^"[^"]+\\powershell\.exe" -NoLogo -NoProfile -NoExit$/)
  assert.equal(t.env.BOARD_DIR,'C:\\demo')
  // the text of the script is fixed: what differs travels in the environment
  assert.deepEqual(t.args,launch('continue','C:\\other','a-plan.md',{claude:'C:\\x\\claude.exe'}).args)
})
test('a chat for a plan starts with one fixed sentence and none of the marks of the chat that ran the launcher',()=>{
  const env={PATH:'x',CLAUDECODE:'1',CLAUDE_CODE_SESSION_ID:'a',ELECTRON_RUN_AS_NODE:'1',VSCODE_PID:'2'}
  const t=launch('continue','C:\\demo','a-plan.md',{claude:'C:\\x\\claude.exe',env})
  assert.equal(t.env.BOARD_ARGS,'"C:\\x\\claude.exe" "continue from .task/a-plan.md"')
  assert.deepEqual(Object.keys(t.env).filter(k=>!k.startsWith('BOARD_')),['PATH'])
  const v=launch('plan','C:\\demo','a-plan.md',{code:'C:\\x\\Code.exe',env})
  assert.deepEqual([v.exe,v.args],['C:\\x\\Code.exe',['C:\\demo','C:\\demo\\.task\\a-plan.md']])
})
test('only a plain plan file of the project itself is opened',t=>{
  const dir=project(t)
  assert.equal(planFile(dir,'a-plan.md'),'a-plan.md')
  for(const bad of ['gone.md','../a-plan.md','a-plan.md" & calc','.task/a-plan.md','a.txt','',null,7,'x'.repeat(90)+'.md'])assert.throws(()=>planFile(dir,bad),String(bad))
})
// a helper on a free port, its page made here and not by a scan
async function serve(t,projects,{invoke,build=async()=>({html:'<!doctype html>',projects})}={}){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'board-api-')),key=boardKey(dir)
  const {server,access}=await companion(dir,{key,build,invoke,port:0})
  t.after(()=>{server.close();server.closeAllConnections();fs.rmSync(dir,{recursive:true,force:true})})
  const post=(body,{token=access.token,origin=access.origin}={})=>fetch(access.origin+'/board',{method:'POST',headers:{'content-type':'application/json','x-board':token,origin},body:JSON.stringify(body)})
  return {dir,key,access,post,page:access.origin+'/',load:(url=access.origin+'/',dest='document',site='none')=>get(url,{'sec-fetch-dest':dest,'sec-fetch-site':site})}
}
// the request as a browser sends it: fetch may not set these headers
const get=(url,headers={})=>new Promise((ok,fail)=>http.get(url,{headers},async res=>{let text='';for await(const d of res)text+=d;ok({status:res.statusCode,headers:res.headers,text})}).on('error',fail))
test('the key of the page lives through a restart, a damaged one is replaced',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'board-key-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  const key=boardKey(dir)
  assert.match(key,/^[0-9a-f]{48}$/)
  assert.equal(boardKey(dir),key)
  fs.writeFileSync(path.join(dir,'key'),'../x')
  assert.match(boardKey(dir),/^[0-9a-f]{48}$/)
})
test('the page is made again at each load and is given by this host name only, never to another site',async t=>{
  let n=0
  const {page,access,key,load}=await serve(t,[],{build:async a=>({html:'<!doctype html>'+ ++n+' '+a.token,projects:[]})})
  assert.match(page,/^http:\/\/localhost:\d+\/$/)
  const res=await load()
  assert.equal(res.status,200)
  assert.equal(res.text,'<!doctype html>1 '+key)
  assert.match(res.headers['content-type'],/^text\/html/)
  for(const [k,v] of [['cache-control','no-store'],['referrer-policy','no-referrer'],['x-content-type-options','nosniff'],['content-security-policy',"frame-ancestors 'none'"],['cross-origin-resource-policy','same-origin'],['cross-origin-opener-policy','same-origin'],['access-control-allow-origin',undefined]])assert.equal(res.headers[k],v,k)
  assert.match((await load(page,'document','cross-site')).text,/>2 /)
  for(const url of ['/x','/?a=1','/'+key+'/','/board'])assert.equal((await load(access.origin+url)).status,403,url)
  // opened in a tab, by a link too, it is the person's. Embedded or read by a page it is not, nor when the request does not say
  for(const dest of ['iframe','frame','embed','object','script','empty'])assert.equal((await load(page,dest)).status,403,dest)
  assert.equal((await get(page)).status,403)
  // a foreign name that was made to point here
  const {port}=new URL(page)
  for(const host of ['example.org:'+port,'localhost','localhost.example.org:'+port])assert.equal((await get(page,{host,'sec-fetch-dest':'document'})).status,403,host)
  // the number in place of the name leads to the one address
  const other=await get(page,{host:'127.0.0.1:'+port,'sec-fetch-dest':'document'})
  assert.deepEqual([other.status,other.headers.location],[302,page])
  assert.equal(n,2)
})
test('loads at the same time share one build, a failed one says why and the next load tries again',async t=>{
  let n=0,bad=false
  const {load}=await serve(t,[],{build:async()=>{n++;await new Promise(r=>setTimeout(r,60));if(bad)throw Error('no <b>disk</b>');return {html:'ok',projects:[]}}})
  assert.deepEqual(await Promise.all([1,2,3].map(async()=>(await load()).status)),[200,200,200])
  assert.equal(n,1)
  bad=true
  const res=await load()
  assert.equal(res.status,503)
  assert.match(res.headers['content-type'],/^text\/plain/)
  assert.match(res.text,/no <b>disk/)
  bad=false
  assert.equal((await load()).status,200)
})
test('a child process makes the page; one that dies or hangs is an error, not a blank page',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'board-child-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  const child=(name,text)=>{fs.writeFileSync(path.join(dir,name),text);return new URL('file:///'+path.join(dir,name).replaceAll('\\','/'))}
  const good=child('good.mjs',"process.once('message',m=>process.send({html:m.access.token,projects:[]},()=>process.disconnect()))")
  assert.deepEqual(await buildPage(dir,{token:'k'},{file:good}),{html:'k',projects:[]})
  await assert.rejects(buildPage(dir,{},{file:child('dies.mjs',"throw Error('no scan')")}),/no scan/)
  await assert.rejects(buildPage(dir,{},{file:child('hangs.mjs','setInterval(()=>{},1000)'),limit:400}),/took longer/)
})
test('the helper stops only for the key',async t=>{
  const {post,load}=await serve(t,[])
  assert.equal((await post({action:'stop'},{token:'wrong'})).status,403)
  assert.equal((await load()).status,200)
  assert.equal((await post({action:'stop'})).status,200)
  await assert.rejects(load())
})
test('a plan action names its file, the others do not',async t=>{
  const dir=project(t),calls=[]
  const {post}=await serve(t,[{name:'demo',dir}],{invoke:(...args)=>{calls.push(args);return 'OK'}})
  for(const body of [{action:'plan',project:'demo'},{action:'continue',project:'demo',file:'../a.md'},{action:'terminal',project:'demo',file:'a-plan.md'},{action:'plan',project:'demo',file:'a-plan.md',line:1}])
    assert.equal((await post(body)).status,400,JSON.stringify(body))
  assert.equal((await post({action:'plan',project:'demo',file:'a-plan.md'})).status,200)
  assert.deepEqual(calls,[['plan',dir,'a-plan.md']])
})
test('only a local capability and a fixed tool in a listed project can launch',async t=>{
  const calls=[],home=project(t)
  const {dir,key,access,post}=await serve(t,[{name:'demo',dir:home}],{invoke:(...args)=>{calls.push(args);return 'OK'}})
  assert.equal((await post({action:'ping'},{token:'wrong'})).status,403)
  assert.equal((await (await post({action:'ping'})).json()).ok,true)
  assert.equal((await post({action:'ping',extra:true})).status,400)
  assert.deepEqual(fs.readdirSync(dir),['key'])
  const cmd={project:'demo',action:'terminal'}
  for(const token of ['wrong','é'.repeat(48),'0'.repeat(48)])assert.equal((await post(cmd,{token})).status,403)
  // another site, a page from a file or a frame, another local server
  for(const origin of ['https://example.org','null','http://127.0.0.1:3000',access.origin.replace('localhost','127.0.0.1')])assert.equal((await post(cmd,{origin})).status,403,origin)
  assert.equal((await fetch(access.origin+'/board',{method:'OPTIONS',headers:{origin:access.origin}})).status,403)
  assert.equal((await post({...cmd,command:'extra'})).status,400)
  assert.equal((await post({...cmd,action:'unknown'})).status,400)
  assert.equal((await post({...cmd,project:'other'})).status,400)
  // the helper knows the projects without a load of the page before
  assert.equal((await post(cmd)).status,200)
  assert.deepEqual(calls,[['terminal',home]])
  assert.equal((await post(cmd)).status,429)
  assert.equal((await post({action:'save',revision:'',data})).status,200)
  assert.equal((await post({action:'save',revision:'',data})).status,409)
  assert.deepEqual((await (await post({action:'read'})).json()).data,data)
  assert.equal(access.token,key)
})
