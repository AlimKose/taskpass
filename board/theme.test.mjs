import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { personalPage } from './taskpass.mjs'

const html=personalPage({rows:[],warnings:[]},0)
const css=/<style>(.*?)<\/style>/s.exec(html)[1].replace(/url\([^)]*\)|\/\*.*?\*\//gs,'')
const palette=/:root\{color-scheme:light dark;(.*?)\n\}/s.exec(css)?.[1]??''
const colours=new Map([...palette.matchAll(/--([\w-]+):light-dark\((#[0-9a-f]{6}),(#[0-9a-f]{6})\)/g)].map(([,name,light,dark])=>[name,[light,dark]]))

test('every colour stands in the palette, with a light and a dark value',()=>{
  assert.ok(colours.size>25,colours.size+' colours')
  const rest=css.replace(palette,'')
  assert.deepEqual(rest.match(/#[0-9a-f]{3,8}\b(?=[^{}]*[;}])|\b(?:white|black)\b(?!-)|\brgba?\(/gi)??[],[])
  for(const [,name] of rest.matchAll(/var\(--c-([\w-]+)/g))assert.ok(colours.has('c-'+name),name)
})
// WCAG 2.2, 1.4.3: text 4.5 to 1
const light=hex=>{const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b}
const ratio=(a,b)=>{const [x,y]=[light(a),light(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05)}
test('text is readable in both looks',()=>{
  const on={...Object.fromEntries('text dim b ask go tell run hold bad'.split(' ').map(n=>[n,'bg side fill'])),onfill:'btn',bad:'badbg bg side fill',done:'bg side',toasttext:'toast'}
  for(const [ink,grounds] of Object.entries(on))for(const ground of grounds.split(' '))for(const i of [0,1]){
    const r=ratio(colours.get('c-'+ink)[i],colours.get('c-'+ground)[i])
    assert.ok(r>=4.5,`${ink} on ${ground}, ${i?'dark':'light'}: ${r.toFixed(2)}`)
  }
})
// WCAG 2.2, 1.4.11: what is needed to see a shape, 3 to 1
test('the outline of a project can be seen on its ground in both looks',()=>{
  for(const i of [0,1])assert.ok(ratio(colours.get('c-heatrim')[i],colours.get('c-bg')[i])>=3)
})
test('the counts in the tabs keep the full colour of their text',()=>{
  assert.doesNotMatch(/\n#tabs span\{([^}]*)\}/.exec(css)[1],/opacity/)
})
test('the look a person chose is set before the page is drawn, by a script the policy names',()=>{
  const head=/<script>(.*?)<\/script><\/head>/s.exec(html)?.[1]
  assert.match(head,/taskpass\.theme/)
  assert.ok(html.includes("'sha256-"+createHash('sha256').update(head).digest('base64')+"'"))
  assert.equal(html.match(/<button class="theme"/g).length,1)
})
// Now, Plans, Hours, Work, the map and the windows are one code editor
test('every ground and line is a plain grey in both looks',()=>{
  for(const name of 'bg side fill edge rim heat0 link hub sub guide'.split(' '))for(const i of [0,1]){
    const c=[1,3,5].map(k=>parseInt(colours.get('c-'+name)[i].slice(k,k+2),16))
    assert.ok(Math.max(...c)-Math.min(...c)<=8,name+' '+colours.get('c-'+name)[i])
  }
})
test('nothing of the old look is left: no picture, no glass, no run of colours, no glow',()=>{
  assert.doesNotMatch(html,/data:image\/webp/)
  assert.doesNotMatch(css,/backdrop-filter|gradient\(|drop-shadow|--c-n-|--c-e-|--glass|--thin/)
})
// one meaning has one colour, wherever it stands
test('what waits for the person, what goes on, what is on hold and what is late have one colour on every page',()=>{
  const all=[...colours.entries()].filter(([name])=>!/heat|toast/.test(name)),same=name=>all.filter(([,v])=>String(v)===String(colours.get('c-'+name))).map(([n])=>n)
  for(const name of ['ask','go','tell','run','hold','bad'])assert.deepEqual(same(name),['c-'+name])
  for(const [tone,name] of Object.entries({green:'go',red:'bad',orange:'hold',blue:'run',violet:'ask',open:'go',ask:'ask',hold:'hold'}))assert.match(css,new RegExp('\\[data-tone='+tone+'\\]\\{--ink:var\\(--c-'+name+'\\)'),tone)
})
test('the hours go through one blue in both looks',()=>{
  for(let n=1;n<6;n++)for(const i of [0,1]){
    const [r,g,b]=[1,3,5].map(k=>parseInt(colours.get('c-heat'+n)[i].slice(k,k+2),16))
    assert.ok(b>g&&g>r,'heat'+n+' '+colours.get('c-heat'+n)[i])
  }
})
test('the filled button is the main one alone, what is chosen is a tint',()=>{
  const filled=[...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([,,body])=>/background:[^;]*--c-btn\b/.test(body)).map(m=>m[1]).join(',')
  assert.match(filled,/primary/)
  assert.doesNotMatch(filled,/aria-pressed/)
})
// WCAG 2.2, 1.4.11
test('the lines of the map can be seen on its ground',()=>{
  for(const i of [0,1])assert.ok(ratio(colours.get('c-link')[i],colours.get('c-bg')[i])>=3,colours.get('c-link')[i])
})
