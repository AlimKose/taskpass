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
  const on={text:'bg card field hover head pinned side ground chosen',dim:'bg card head pinned side ground',b:'bg card head pinned hover',onfill:'fill accentfill',ok:'bg card',busy:'bg card',warn:'warnbg',bad:'badbg field',termtext:'term',toasttext:'toast',accent:'side ground chosen',ontag:'ask open hold done',
    'green-ink':'green-bg','red-ink':'red-bg','orange-ink':'orange-bg','blue-ink':'blue-bg','violet-ink':'violet-bg','gray-ink':'gray-bg','neutral-ink':'neutral-bg'}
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
  assert.equal(html.match(/<button class="theme"/g).length,2)
})
// Now, Hours, Work, the map and the windows are one place: the same night, the same glass
test('no page has greys of its own: every ground and line of the dark look is a night blue',()=>{
  for(const name of 'bg card field hover head pinned edge rim radar term neutral-bg neutral-rim gray-bg gray-rim heat0 ground side chosen guide link hub'.split(' ')){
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
