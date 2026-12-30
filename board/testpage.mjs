// For the tests: the page's own script on a small document, with no browser and no dependency
import { runInNewContext } from 'node:vm'
import { personalPage } from './taskpass.mjs'
import { proofOf } from './local.mjs'

// Just enough of a document to run the page's own script: a tree, attributes, simple selectors, no layout
class El {
  constructor(tag){this.tagName=tag;this.kids=[];this.at={};this.dataset={};this.style={};this.value='';this.own='';this.hidden=false;this.open=false}
  get id(){return this.at.id??''} set id(v){this.at.id=v}
  get className(){return this.at.class??''} set className(v){this.at.class=v}
  get classList(){return {toggle:(name,on)=>{const list=this.className.split(' ').filter(x=>x&&x!==name);this.className=(on?[...list,name]:list).join(' ')}}}
  get textContent(){return this.own+this.kids.map(k=>typeof k==='string'?k:k.textContent).join('')}
  set textContent(v){this.own=String(v);this.kids=[]}
  get firstChild(){return this.kids[0]}
  get options(){return this.kids} get children(){return this.kids.filter(k=>k instanceof El)}
  put(list,first){for(const k of list){if(k instanceof El){k.remove();k.up=this}this.kids[first?'unshift':'push'](k)}}
  append(...list){this.put(list)} prepend(...list){this.put(list,true)} add(k){this.put([k])}
  replaceChildren(...list){this.own='';for(const k of this.kids)if(k instanceof El)k.up=null;this.kids=[];this.put(list)}
  remove(){if(this.up){this.up.kids=this.up.kids.filter(k=>k!==this);this.up=null}}
  setAttribute(k,v){this.at[k]=String(v)} getAttribute(k){return this.at[k]??null} removeAttribute(k){delete this.at[k]}
  addEventListener(type,fn){this['on'+type]=fn} focus(){} click(){this.onclick?.({preventDefault(){}})} showPopover(){} hidePopover(){} showModal(){this.open=true} close(){this.open=false;this.onclose?.()}
  getBoundingClientRect(){return {left:0,top:0,x:0,y:0,width:1000,height:700}} getComputedTextLength(){return this.textContent.length*6} scrollIntoView(){} get parentElement(){return this.up??null} get childElementCount(){return this.kids.filter(k=>k instanceof El).length} closest(s){for(let e=this;e;e=e.up)if(e.is(s))return e;return null} matches(){return false}
  contains(e){for(;e;e=e.up)if(e===this)return true;return false}
  get all(){return this.kids.flatMap(k=>k instanceof El?[k,...k.all]:[])}
  is(s){
    const m=/^((?:[a-z]+\d?)?)((?:[#.][\w-]+)*)(?:\[([\w-]+)\])?$/.exec(s)
    return (!m[1]||m[1]===this.tagName)&&(!m[3]||m[3] in this.at||m[3].slice(5) in this.dataset)&&(m[2].match(/[#.][\w-]+/g)??[]).every(x=>x[0]==='#'?this.id===x.slice(1):this.className.split(' ').includes(x.slice(1)))
  }
  // a > takes the children alone, :scope is the element itself
  querySelectorAll(s){return s.replace(':scope','').replaceAll('>',' >').trim().split(' ').reduce((list,part)=>[...new Set(list.flatMap(e=>(part[0]==='>'?e.kids.filter(k=>k instanceof El):e.all).filter(k=>k.is(part.replace('>','')))))],[this])}
  querySelector(s){return this.querySelectorAll(s)[0]??null}
}
const VOID=/^(?:meta|link|input|circle|path|!doctype)$/
function read(html){
  const root=new El('root');let on=root
  for(const [,close,tag,rest,text] of html.replace(/<(style|script)>[\s\S]*?<\/\1>/g,'').matchAll(/<(\/?)([!\w]+)([^>]*)>|([^<]+)/g)){
    if(text){on.kids.push(text);continue}
    if(close){on=on.up;continue}
    const e=new El(tag)
    for(const [,k,v] of rest.matchAll(/([\w-]+)(?:="([^"]*)")?/g))e.at[k]=v??''
    on.append(e)
    if(!VOID.test(tag))on=e
  }
  return root
}
// call = the helper's part: it gets each message that reads or changes a plan and gives the answer, or throws the status
export async function page(rows,{hours,maps=[],now=0,hash='#work',call,items=[]}={}){
  const html=personalPage({rows,warnings:[],maps,...(hours?{hours}:{}),...(call?{access:{origin:'http://localhost:1',token:'0'.repeat(48)}}:{})},now),root=read(html),store=new Map(items.length?[['taskpass.personal.v1',JSON.stringify({version:1,items})]]:[])
  const document={title:'',body:root,documentElement:new El('html'),activeElement:null,createElement:t=>new El(t),createElementNS:(_,t)=>new El(t),
    getElementById:id=>root.querySelector('#'+id),querySelectorAll:s=>root.querySelectorAll(s),querySelector:s=>root.querySelector(s),addEventListener(){}}
  document.getElementById('data').textContent=/id="data">([\s\S]*?)<\/script>/.exec(html)[1]
  const window={addEventListener(){}},location={hash},heard={}
  // the page asks for the proof of the key first, then it sends
  const answer=(status,data)=>({ok:status===200,status,json:async()=>data})
  async function fetch(url,{headers,body}){
    if(headers['X-Prove'])return answer(200,{proof:proofOf('0'.repeat(48),headers['X-Prove'])})
    const msg=JSON.parse(body)
    if(msg.action!=='mode'&&msg.action!=='text')return answer(msg.action==='read'?200:503,{revision:'',data:{version:1,items:[]}})
    try{return answer(200,await call(msg))}catch(e){return answer(Number(e.message),{})}
  }
  await runInNewContext(html.slice(html.lastIndexOf('<script>')+8,html.lastIndexOf('</script>')),{
    document,window,Intl,addEventListener(type,fn){heard[type]=fn},scrollTo(){},history:{replaceState(a,b,url){location.hash=url}},matchMedia:q=>({matches:q.includes('reduce'),addEventListener(){}}),location,setTimeout,clearTimeout,...(call?{fetch,crypto,TextEncoder,AbortSignal,setInterval(){}}:{}),
    MutationObserver:class{observe(){}disconnect(){}},Option:class extends El{constructor(text,value){super('option');this.textContent=text;this.value=value}},
    localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},confirm:()=>true
  })
  const $=document.getElementById
  return {$,location,root:document.documentElement,turn:()=>heard.hashchange(),rows:()=>$('list').querySelectorAll('.row'),tab:name=>$('tabs').kids.find(b=>b.textContent.startsWith(name)),
    chosen:()=>$('tabs').kids.find(b=>b.at['aria-pressed']==='true').textContent.replace(/\d+$/,''),
    type(id,value,event='oninput'){$(id).value=value;$(id)[event]()}}
}
