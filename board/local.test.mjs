import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import http from 'node:http'
import {runInNewContext} from 'node:vm'
import {boardKey,buildPage,companion,launch,planFile,planText,storage} from './local.mjs'
import {openBoxes} from '../src/plan.ts'
import {MAX_PLAN_BYTES} from '../scripts/guard.mjs'
import {readPlan} from './scan.mjs'
import {itemsOf} from './steps.mjs'
import {statuses,oldStatuses,validateBackup} from './state.mjs'

const item = {id:'plan:sample',note:'a',pin:true,status:'Release hold'}
const data = {version:1,items:[item]}
test('new and legacy states round trip',()=>{
  for(const status of [...statuses,'Active','Follow','Passive','Continue','Follow up','Snoozed','Ready for deployment','Awaiting prod approval','Code freeze','Deployment freeze','Release hold','Prod','Deployed']){
    const state = validateBackup({version:1,items:[{...item,status}]})
    assert.equal(state.get(item.id).status,status)
    assert.ok(statuses.includes(status)||oldStatuses[status],status)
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
  return {dir,key,access,post,page:access.origin+'/',load:()=>post({action:'page'}),knock:(url=access.origin+'/',dest='document',site='none')=>get(url,{'sec-fetch-dest':dest,'sec-fetch-site':site})}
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
test('the page is made again at each load, and the address answers by this host name only, never to another site',async t=>{
  let n=0
  const {page,access,key,load,knock}=await serve(t,[],{build:async a=>({html:'<!doctype html>'+ ++n+' '+a.token,projects:[]})})
  assert.match(page,/^http:\/\/localhost:\d+\/$/)
  const res=await load()
  assert.equal(res.status,200)
  assert.equal(await res.text(),'<!doctype html>1 '+key)
  assert.match(await (await load()).text(),/>2 /)
  for(const [k,v] of [['cache-control','no-store'],['referrer-policy','no-referrer'],['x-content-type-options','nosniff'],['content-security-policy',"frame-ancestors 'none'"],['cross-origin-resource-policy','same-origin'],['cross-origin-opener-policy','same-origin'],['access-control-allow-origin',null]])assert.equal(res.headers.get(k),v,k)
  const front=await knock(page,'document','cross-site')
  assert.equal(front.status,200)
  for(const h of [front.headers['content-type'],res.headers.get('content-type')])assert.match(h,/^text\/html/)
  assert.equal(front.headers['content-security-policy'],"frame-ancestors 'none'")
  for(const url of ['/x','/?a=1','/'+key+'/','/board'])assert.equal((await knock(access.origin+url)).status,403,url)
  // opened in a tab, by a link too, it is the person's. Embedded or read by a page it is not, nor when the request does not say
  for(const dest of ['iframe','frame','embed','object','script','empty'])assert.equal((await knock(page,dest)).status,403,dest)
  assert.equal((await get(page)).status,403)
  // a foreign name that was made to point here
  const {port}=new URL(page)
  for(const host of ['example.org:'+port,'localhost','localhost.example.org:'+port])assert.equal((await get(page,{host,'sec-fetch-dest':'document'})).status,403,host)
  // the number in place of the name leads to the one address
  const other=await get(page,{host:'127.0.0.1:'+port,'sec-fetch-dest':'document'})
  assert.deepEqual([other.status,other.headers.location],[302,page])
  assert.equal(n,2)
})
test('a program that only asks as a browser does gets no key: that takes a ticket the launcher got with it, once and not for long',async t=>{
  let n=0
  const {page,key,post}=await serve(t,[],{build:async a=>({html:'<!doctype html>'+ ++n+' '+a.token,projects:[]})})
  const bare=await get(page,{'sec-fetch-dest':'document','sec-fetch-site':'none'})
  assert.equal(bare.status,200)
  assert.ok(!bare.text.includes(key),'the key is in the answer')
  assert.equal(n,0)
  for(const token of ['','wrong','0'.repeat(48)])for(const action of ['page','ticket','open'])assert.equal((await post({action},{token})).status,403,action)
  const ticket=async()=>(await (await post({action:'ticket'})).json()).ticket
  const first=await ticket(),second=await ticket()
  for(const x of [first,second]){assert.match(x,/^[0-9a-f]{48}$/);assert.notEqual(x,key)}
  assert.equal((await post({action:'open'},{token:first})).status,403,'a newer one takes its place')
  assert.deepEqual(await (await post({action:'open'},{token:second})).json(),{key})
  assert.equal((await post({action:'open'},{token:second})).status,403,'used')
  // it opens and does nothing else, and is spent by the try
  const third=await ticket()
  assert.equal((await post({action:'page'},{token:third})).status,400)
  assert.equal((await post({action:'open'},{token:third})).status,403)
  const late=await ticket()
  t.mock.timers.enable({apis:['Date'],now:Date.now()+121_000})
  assert.equal((await post({action:'open'},{token:late})).status,403,'too old')
  t.mock.timers.reset()
  assert.equal(n,0)
  assert.equal(await (await post({action:'page'})).text(),'<!doctype html>1 '+key)
})
test('the browser trades the ticket for the key, keeps it for the next load and says what to do without one',async t=>{
  let bad=false
  const {page,access,key,post}=await serve(t,[],{build:async()=>{if(bad)throw Error('no <b>disk</b>');return {html:'<p>board',projects:[]}}})
  const store=new Map()
  async function visit(hash='',{storage=store}={}){
    const {text}=await get(page,{'sec-fetch-dest':'document'}),seen={wrote:'',url:hash},say={textContent:''}
    await runInNewContext(/<script>([\s\S]*)<\/script>/.exec(text)[1],{
      location:{hash,pathname:'/'},history:{replaceState:(a,b,url)=>{seen.url=url}},
      localStorage:{getItem:k=>{if(!storage)throw Error('blocked');return storage.get(k)??null},setItem:(k,v)=>{if(!storage)throw Error('blocked');storage.set(k,v)}},
      document:{getElementById:()=>say,open(){},write:x=>{seen.wrote+=x},close(){}},
      fetch:(url,o)=>fetch(access.origin+url,{...o,headers:{...o.headers,origin:access.origin}})
    })
    return {...seen,said:say.textContent}
  }
  const ticket=async()=>'#open-'+(await (await post({action:'ticket'})).json()).ticket
  const stranger=await visit()
  assert.equal(stranger.wrote,'')
  assert.match(stranger.said,/\/taskpass board/)
  const word=await ticket()
  assert.deepEqual(await visit(word),{wrote:'<p>board',url:'/',said:''})
  assert.deepEqual([...store.values()],[key])
  // a bookmark, a reload with the map open, and the back button on a ticket that is spent
  assert.equal((await visit()).wrote,'<p>board')
  assert.deepEqual(await visit('#map=demo'),{wrote:'<p>board',url:'#map=demo',said:''})
  assert.equal((await visit(word)).wrote,'<p>board')
  // a browser that keeps nothing shows it this once
  assert.equal((await visit(await ticket(),{storage:null})).wrote,'<p>board')
  // a key that is no longer the one of the board
  assert.match((await visit('',{storage:new Map([...store.keys()].map(k=>[k,'0'.repeat(48)]))})).said,/\/taskpass board/)
  bad=true
  const failed=await visit()
  assert.equal(failed.wrote,'')
  assert.match(failed.said,/no <b>disk/)
})
test('loads at the same time share one build, a failed one says why and the next load tries again',async t=>{
  let n=0,bad=false
  const {load}=await serve(t,[],{build:async()=>{n++;await new Promise(r=>setTimeout(r,60));if(bad)throw Error('no <b>disk</b>');return {html:'ok',projects:[]}}})
  assert.deepEqual(await Promise.all([1,2,3].map(async()=>(await load()).status)),[200,200,200])
  assert.equal(n,1)
  bad=true
  const res=await load()
  assert.equal(res.status,503)
  assert.match(res.headers.get('content-type'),/^text\/plain/)
  assert.match(await res.text(),/no <b>disk/)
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
test('the helper does not end by itself, however long nobody uses it',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'board-idle-'))
  const {server}=await companion(dir,{key:boardKey(dir),port:0,build:async()=>({html:'',projects:[]})})
  t.after(()=>{server.close();server.closeAllConnections();fs.rmSync(dir,{recursive:true,force:true})})
  t.mock.timers.tick(7*24*3600_000)
  assert.equal(server.listening,true)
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
// lines: 1 title, 3 a closed step, 4 an open one of two lines, 6 its sub-step, 8 to 10 a fence, 11 and 12 twice the same, 15 a finding
const TEXT='# a <b>ü</b>\n\n- [x] 1. a\n- [ ] 2. b\n  more of b\n  - [ ] 2a. c\n\n'+'~~~\n- [ ] no step\n~~~\n- [ ] 3. d\n- [ ] 3. d\n\n## Findings\n- [ ] F-1. e (on hold: from 2026-12-26)\n\n## HANDOFF 2026-12-29T09:20Z\n- [ ] quoted\n'
test('the text of a plan comes as it is, with the lines of each open step and the key its mark is set by',t=>{
  const dir=project(t),file=path.join(dir,'.task','a-plan.md')
  for(const text of [TEXT,TEXT.replaceAll('\n','\r\n')]){
    fs.writeFileSync(file,text)
    const said=planText(dir,'a-plan.md'),keys=openBoxes(text).map(b=>b.key)
    assert.equal(said.text,text)
    assert.deepEqual(said.open,[{line:4,end:5,key:keys[0]},{line:11,end:11},{line:12,end:12},{line:15,end:15,key:keys[3]}])
    assert.ok(Number.isInteger(keys[0]) && Number.isInteger(keys[3]))
    for(const {line} of said.open)assert.match(text.split(/\r?\n/)[line-1],/^- \[ \] /)
  }
  fs.writeFileSync(file,'')
  assert.deepEqual(planText(dir,'a-plan.md'),{text:'',open:[]})
})
test('the text of a plan comes with the line of its open question, of the newest handoff alone, and its title as the page lists it',t=>{
  const dir=project(t),file=path.join(dir,'.task','a-plan.md')
  const block=(day,ask)=>'\n## HANDOFF '+day+'T10:00Z · abc\nWhere: here\nNext: 1. a\nPitfall: -\nOpen question: '+ask+'\n'
  const ask=text=>{fs.writeFileSync(file,text);return planText(dir,'a-plan.md').ask}
  const head='# a\n- [ ] 1. a\nOpen question: not in a handoff?\n'
  const long='**Which** [colour](x.md) for the door? Red fits.'
  for(const end of ['\n','\r\n']){
    const as=s=>s.replaceAll('\n',end)
    // lines: 1 to 3 the head, 5 the block, 9 its question; the next block starts 6 lines further
    assert.deepEqual(ask(as(head+block('2026-12-28',long))),{line:9,title:'Which colour for the door?'})
    assert.deepEqual(ask(as(head+block('2026-12-28','new?')+block('2026-12-27','old?'))),{line:9,title:'new?'})
    assert.deepEqual(ask(as(head+block('2026-12-27','old?')+block('2026-12-28','new?')+'\n## Notes\nOpen question: later?\n')),{line:15,title:'new?'})
  }
  for(const none of ['-','','none','none (all done)'])assert.equal(ask(head+block('2026-12-27','old?')+block('2026-12-28',none)),undefined,none)
  assert.equal(ask(head),undefined)
  // the same title as the row of the page
  const text=head+block('2026-12-28',long);fs.writeFileSync(file,text)
  assert.equal(planText(dir,'a-plan.md').ask.title,itemsOf(readPlan('a-plan.md',text,fs.statSync(file)),'2026-12-29').find(i=>i.ask).title)
})
test('the text of a plan comes with the line of the next step its newest handoff names, and its title as the page lists it',t=>{
  const dir=project(t),file=path.join(dir,'.task','a-plan.md')
  const block=(day,next)=>'\n## HANDOFF '+day+'T10:00Z · abc\nWhere: here\nNext: '+next+'\nPitfall: -\nOpen question: -\n'
  const said=text=>{fs.writeFileSync(file,text);return planText(dir,'a-plan.md')}
  const head='# a\n- [ ] 1. a\nNext: not in a handoff\n',own='**Ali** says the word, then prod\'a deploy. More of it.'
  for(const end of ['\n','\r\n']){
    const as=s=>s.replaceAll('\n',end)
    // lines: 1 to 3 the head, 5 the block, 7 its next step; the next block starts 6 lines further
    assert.deepEqual(said(as(head+block('2026-12-28',own))).next,{line:7,title:"Ali says the word, then prod'a deploy."})
    assert.deepEqual(said(as(head+block('2026-12-27','old')+block('2026-12-28','new')+'\n## Notes\nNext: later\n')).next,{line:13,title:'new'})
  }
  for(const none of ['-',''])assert.equal(said(head+block('2026-12-27','old')+block('2026-12-28',none)).next,undefined,none)
  assert.equal(said(head).next,undefined)
  // the same title as the row of the page, which has no key
  const text=head+block('2026-12-28',own),row=itemsOf(readPlan('a-plan.md',text,(fs.writeFileSync(file,text),fs.statSync(file))),'2026-12-29').find(i=>i.step)
  assert.equal(row.key,undefined);assert.equal(row.m,undefined);assert.equal(said(text).next.title,row.title)
})
test('no text of another file, of one behind a link or of one that is too large',t=>{
  const dir=project(t),far=project(t),task=path.join(dir,'.task')
  for(const bad of ['gone.md','../a-plan.md','.task/a-plan.md','a.txt','',null,7])assert.throws(()=>planText(dir,bad),String(bad))
  fs.symlinkSync(path.join(far,'.task'),path.join(task,'dir.md'),'junction')
  assert.throws(()=>planText(dir,'dir.md'))
  // a link to a file takes a right of its own on Windows
  let linked=true
  try{fs.symlinkSync(path.join(far,'.task','a-plan.md'),path.join(task,'link.md'))}catch(e){if(e.code!=='EPERM')throw e;linked=false}
  if(linked)assert.throws(()=>planText(dir,'link.md'))
  const other=fs.mkdtempSync(path.join(os.tmpdir(),'board-text-'))
  t.after(()=>fs.rmSync(other,{recursive:true,force:true}))
  fs.symlinkSync(path.join(far,'.task'),path.join(other,'.task'),'junction')
  assert.throws(()=>planText(other,'a-plan.md'))
  fs.writeFileSync(path.join(task,'big.md'),'x'.repeat(MAX_PLAN_BYTES))
  assert.equal(planText(dir,'big.md').text.length,MAX_PLAN_BYTES)
  fs.appendFileSync(path.join(task,'big.md'),'x')
  assert.throws(()=>planText(dir,'big.md'))
})
test('the helper gives the text of a plan only with the key, in the exact form, and as often as it is asked',async t=>{
  const dir=project(t),calls=[]
  fs.writeFileSync(path.join(dir,'.task','a-plan.md'),TEXT)
  const {post}=await serve(t,[{name:'demo',dir}],{invoke:(...args)=>{calls.push(args);return 'OK'}})
  const good={action:'text',project:'demo',file:'a-plan.md'}
  assert.equal((await post(good,{token:'0'.repeat(48)})).status,403)
  assert.equal((await post(good,{origin:'https://example.org'})).status,403)
  for(const bad of [{file:'../a-plan.md'},{file:'gone.md'},{file:undefined},{project:'other'},{line:1}])assert.equal((await post({...good,...bad})).status,400,JSON.stringify(bad))
  // a press just before does not hold it up, nor do many plans one after another
  assert.equal((await post({action:'terminal',project:'demo'})).status,200)
  for(let i=0;i<3;i++){
    const res=await post(good)
    assert.equal(res.status,200)
    assert.match(res.headers.get('content-type'),/^application\/json/)
    assert.equal(res.headers.get('cache-control'),'no-store')
    assert.deepEqual(await res.json(),JSON.parse(JSON.stringify(planText(dir,'a-plan.md'))))
  }
  assert.deepEqual(calls,[['terminal',dir]])
})
