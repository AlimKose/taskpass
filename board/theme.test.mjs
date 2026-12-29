import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { personalPage } from './taskpass.mjs'

const html=personalPage({rows:[],warnings:[]},0)
const css=/<style>(.*?)<\/style>/s.exec(html)[1].replace(/url\([^)]*\)|\/\*.*?\*\//gs,'')
const palette=/:root\{color-scheme:light dark;(.*?)\n\}/s.exec(css)?.[1]??''
const colours=new Map([...palette.matchAll(/--([\w-]+):light-dark\((#[0-9a-f]{6}),(#[0-9a-f]{6})\)/g)].map(([,name,light,dark])=>[name,[light,dark]]))

test('every colour stands in the palette, with a light and a dark value',()=>{
  assert.ok(colours.size>40,colours.size+' colours')
  const rest=css.replace(palette,'')
  assert.deepEqual(rest.match(/#[0-9a-f]{3,8}\b(?=[^{}]*[;}])|\b(?:white|black)\b(?!-)|\brgba?\(/gi)??[],[])
  for(const [,name] of rest.matchAll(/var\(--c-([\w-]+)/g))assert.ok(colours.has('c-'+name),name)
})
// WCAG 2.2, 1.4.3: text 4.5 to 1
const light=hex=>{const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b}
const ratio=(a,b)=>{const [x,y]=[light(a),light(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05)}
test('text is readable in both looks',()=>{
  const on={text:'bg card field hover pinned ground chosen',dim:'bg card pinned ground',b:'bg card pinned hover',onfill:'n-go n-go2 e-btn',ok:'bg card',busy:'bg card',warn:'warnbg',bad:'badbg field',termtext:'term',toasttext:'toast',accent:'ground chosen',
    ask:'card field e-bg e-side e-fill e-sel',open:'card field e-bg e-side e-fill e-sel',hold:'card field e-bg e-side e-fill e-sel',done:'card field','e-ink':'e-bg e-side e-fill e-sel','e-dim':'e-bg e-side e-fill e-sel','green-ink':'card field','red-ink':'card field e-bg e-side e-fill e-sel','orange-ink':'card field','blue-ink':'card field e-bg e-side e-fill e-sel','violet-ink':'card field','gray-ink':'card field','neutral-ink':'card field'}
  for(const [ink,grounds] of Object.entries(on))for(const ground of grounds.split(' '))for(const i of [0,1]){
    const r=ratio(colours.get('c-'+ink)[i],colours.get('c-'+ground)[i])
    assert.ok(r>=4.5,`${ink} on ${ground}, ${i?'dark':'light'}: ${r.toFixed(2)}`)
  }
})
// WCAG 2.2, 1.4.11: what is needed to see a shape, 3 to 1
test('the outline of a project can be seen on its card in both looks',()=>{
  for(const i of [0,1])assert.ok(ratio(colours.get('c-heatrim')[i],colours.get('c-card')[i])>=3)
})
test('the counts in the tabs keep the full colour of their text',()=>{
  assert.doesNotMatch(/\nnav span\{([^}]*)\}/.exec(css)[1],/opacity/)
})
test('the look a person chose is set before the page is drawn, by a script the policy names',()=>{
  const head=/<script>(.*?)<\/script><\/head>/s.exec(html)?.[1]
  assert.match(head,/taskpass\.theme/)
  assert.ok(html.includes("'sha256-"+createHash('sha256').update(head).digest('base64')+"'"))
  assert.equal(html.match(/<button class="theme"/g).length,3)
})
// Now, Hours, Work, the map and the windows are one place: the same night, the same glass
test('no page has greys of its own: every ground and line of the dark look is a night blue',()=>{
  for(const name of 'bg card field hover pinned edge rim radar term heat0 ground chosen guide link hub'.split(' ')){
    const [r,,b]=[1,3,5].map(i=>parseInt(colours.get('c-'+name)[1].slice(i,i+2),16))
    assert.ok(b-r>=10,name+' '+colours.get('c-'+name)[1])
  }
})
test('every panel of every page is the same glass over the one picture, and solid for who asks for less of it',()=>{
  const rules=[...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([,,body])=>/backdrop-filter:(?!none)/.test(body)).map(([,name])=>name).join(',')
  for(const name of ['.panel','.table','.both section','dialog','.menu>div','#peek'])assert.ok(rules.split(',').some(s=>s.trim()===name),name)
  assert.match(css,/@media\(prefers-reduced-transparency:reduce\)/)
  assert.equal(/<style>(.*?)<\/style>/s.exec(html)[1].match(/data:image\/webp/g).length,2)
})
// one meaning has one colour, wherever it stands
test('what waits for the person, what goes on, what is on hold and what is late have one colour on every page',()=>{
  for(const names of ['ask violet-ink n-ask','open green-ink n-green','hold orange-ink n-hold','bad red-ink n-bad','blue-ink n-blue']){
    const [first,...rest]=names.split(' ')
    for(const name of rest)assert.deepEqual(colours.get('c-'+name),colours.get('c-'+first),name+' and '+first)
  }
  const rule=name=>[...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([,sel])=>sel.split(',').some(s=>s.trim()===name)).map(m=>m[2]).join(';')
  assert.match(rule('.flag'),/--c-violet-ink/)
  assert.match(rule('.ask'),/--c-n-ask/)
})
test('a status is a word in its colour on the glass, never a filled box',()=>{
  for(const tone of ['green','red','orange','blue','violet','gray','neutral'])assert.ok(!colours.has('c-'+tone+'-bg'),tone)
})
test('the hours go through one violet in both looks',()=>{
  for(let n=1;n<6;n++)for(const i of [0,1]){
    const [r,g,b]=[1,3,5].map(k=>parseInt(colours.get('c-heat'+n)[i].slice(k,k+2),16))
    assert.ok(b>r&&r>=g,'heat'+n+' '+colours.get('c-heat'+n)[i])
  }
})
test('the bright fill is for the main button alone, what is chosen is a tint',()=>{
  const bright=[...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([,,body])=>/background:[^;]*--c-n-go\b/.test(body)).map(m=>m[1]).join(',')
  assert.match(bright,/primary/)
  assert.doesNotMatch(bright,/aria-pressed/)
})
// WCAG 2.2, 1.4.11
test('the lines of the map can be seen on its ground',()=>{
  for(const i of [0,1])assert.ok(ratio(colours.get('c-link')[i],colours.get('c-ground')[i])>=3,colours.get('c-link')[i])
})
