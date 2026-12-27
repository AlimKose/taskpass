import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import http from 'node:http'
import {boardKey,companion,helperCode} from './local.mjs'
import {ask} from './client.mjs'

const KEY='a1'.repeat(24)
const listen=(server,port,host)=>new Promise((ok,fail)=>{server.once('error',fail);server.listen(port,host,()=>ok(server.address().port))})
const probe=http.createServer(),six=await listen(probe,0,'::1').then(()=>true,()=>false)
probe.close()
// a program that is not the board and writes down all it is sent
async function foreign(t,answer,{port=0,host='127.0.0.1'}={}){
  const got=[]
  const server=http.createServer(async(req,res)=>{
    let body='';for await(const d of req)body+=d
    got.push(JSON.stringify([req.method,req.url,req.headers,body]))
    const [status,text]=answer(req)
    res.writeHead(status);res.end(text)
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
  assert.deepEqual(await ask('ping',key,port),{ok:true,code:helperCode()})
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
