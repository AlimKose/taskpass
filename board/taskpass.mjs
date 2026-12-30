import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {byDate,badgesOf,needsMe,nextOf,openOf,pageOf,putAway,saysNow,start,tableCSV} from './personal.mjs'
const logo='data:image/svg+xml;base64,'+readFileSync(new URL('../brand/taskpass-logo.svg',import.meta.url)).toString('base64')
import {statuses,oldStatuses,validateBackup,openState} from './state.mjs'
import {placeNames,planMap,mapCss} from './map-view.mjs'
import {graphForces} from './graph.mjs'
import {homePage,homeCss,placesAround} from './home.mjs'
import {nowPage,nowCss} from './now.mjs'
import {editorPage,editorCss,editorHtml} from './editor.mjs'

const hash=s=>"'sha256-"+createHash('sha256').update(s).digest('base64')+"'"
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
// The two looks of the board, [light, dark], plain as a code editor. A colour stands nowhere else, and one meaning has one colour on
// every page: what waits for the person, what goes on without them, what is told, what is on hold, what is late, blocked or ships to prod
const LOOK={
  bg:['#ffffff','#1f1f1f'],side:['#f6f6f6','#181818'],fill:['#e6e9ed','#333538'],edge:['#e2e2e2','#333333'],rim:['#c6c6c6','#4d4d4d'],
  text:['#262626','#e6e6e6'],dim:['#5f5f5f','#a6a6a6'],b:['#005fb8','#79b8f3'],acc:['#005fb8','#2f7fd1'],btn:['#005fb8','#1a6bb8'],onfill:['#ffffff','#ffffff'],
  ask:['#6f42b5','#cda6f5'],go:['#1c6b3b','#7fd6a0'],tell:['#0a5aa8','#7cc0ff'],hold:['#805000','#e8bd74'],bad:['#a92222','#ff9088'],badbg:['#fdeeee','#3c2222'],
  // hours, from none to most, all of one blue
  heat0:['#ededed','#292929'],heat1:['#c5dcf0','#1f3a56'],heat2:['#8fbbe0','#28587f'],heat3:['#699fcf','#316c9a'],heat4:['#4a8cc4','#3a80b4'],heat5:['#17578f','#7cbdec'],heatrim:['#3f77a8','#6aa3d0'],
  // the map, and the arrow of the lists
  link:['#8a8a8a','#757575'],hub:['#6a6a6a','#9a9a9a'],sub:['#8a8a8a','#7d7d7d'],guide:['#d6d6d6','#404040'],done:['#666666','#969696'],arrow:['#858585','#858585'],
  toast:['#262626','#e6e6e6'],toasttext:['#ffffff','#1f1f1f'],shade:['#000000','#000000']
}
// the words a status and a dot of the map have for a meaning
const TONES={green:'go',open:'go',red:'bad',orange:'hold',hold:'hold',blue:'tell',violet:'ask',ask:'ask',gray:'dim',neutral:'dim',done:'done'}
const palette=':root{color-scheme:light dark;'+Object.entries(LOOK).map(([name,[light,dark]])=>'--c-'+name+':light-dark('+light+','+dark+')').join(';')+'\n}\n:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}'
// the arrow of every list to choose from. A picture takes no variable, so it has one grey that can be seen in both looks
const arrow='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="'+LOOK.arrow[0]+'" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>')
// before the page is drawn, else the other look or another page flashes up at each load
const early='document.documentElement.dataset.page=('+pageOf.toString()+")(location.hash);try{const t=localStorage.getItem('taskpass.theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch{}"
const css=palette+`
*{box-sizing:border-box}
:root{font:13px/1.45 "Segoe UI Variable Text","Segoe UI",system-ui,sans-serif;color:var(--c-text);background:var(--c-bg);font-variant-numeric:tabular-nums}
body{margin:0;display:flex;flex-direction:column;height:100vh;overflow:hidden}
[hidden]{display:none!important}
a,button,select,input,textarea{color:inherit;font:inherit}
button,a,select{cursor:pointer}
button,a{border:0;background:transparent;text-decoration:none;padding:4px 8px;border-radius:3px;white-space:nowrap}
button:disabled{opacity:.45;cursor:default}
:is(button,a):hover:not(:disabled){background:var(--c-fill)}
:focus-visible{outline:2px solid var(--c-acc);outline-offset:-2px}
input,select,textarea{border:1px solid var(--c-edge);background:var(--c-bg);padding:0 9px;height:28px;border-radius:3px;min-width:0}
:is(input,select,textarea):hover{border-color:var(--c-rim)}
select{appearance:none;background-image:url(${arrow});background-repeat:no-repeat;background-position:right 7px center;background-size:14px;padding-right:25px;text-overflow:ellipsis}
option{background:var(--c-bg);color:var(--c-text)}
::placeholder{color:var(--c-dim);opacity:1}
h1,h2,h3,p{margin:0}
h2{font-size:16px;font-weight:600}
h3{font-size:12px;font-weight:600;color:var(--c-dim);margin:16px 0 4px}
small{font-size:12px;color:var(--c-dim)}
svg{display:block;flex:none;width:16px;height:16px}
kbd{font:11px/16px inherit;font-family:inherit;border:1px solid var(--c-edge);padding:0 5px;min-width:18px;text-align:center;border-radius:3px;color:var(--c-dim)}
${Object.entries(TONES).map(([t,c])=>`[data-tone=${t}]{--ink:var(--c-${c})}`).join('')}
.primary,.primary:hover:not(:disabled){background:var(--c-btn);color:var(--c-onfill)}
.primary:hover:not(:disabled){text-decoration:underline}
/* the menu bar at the top and the status bar below are the same on every page, one page stands between them */
#menubar{flex:none;display:flex;align-items:center;gap:2px;padding:0 14px;background:var(--c-side);border-bottom:1px solid var(--c-edge)}
#menubar h1{display:flex;align-items:center;gap:6px;font-size:17px;font-weight:700;letter-spacing:-.5px;margin-right:10px}
#menubar h1:after{content:"";height:20px;border-right:1px solid var(--c-rim);margin-left:12px}
.logo{width:32px;height:32px;flex:none;background:center/contain no-repeat url(${logo})}
.pages{display:flex;height:43px;margin-right:auto}
#menubar .pages a{display:grid;place-items:center;padding:0 14px;border-radius:0;color:var(--c-dim);font-weight:500}
#menubar .pages a:hover{color:var(--c-text)}
#menubar .pages [aria-current]{color:var(--c-b);background:var(--c-bg);box-shadow:inset 0 -2px var(--c-acc);font-weight:600}
:is(#import,.menu summary,#menubar .theme){color:var(--c-dim)}
:is(#import,.menu summary,#menubar .theme):hover{color:var(--c-text)}
.menu{position:relative}
.menu summary{list-style:none;cursor:pointer;padding:4px 8px;border-radius:3px}
.menu summary::-webkit-details-marker{display:none}
.menu summary:hover,.menu[open] summary{background:var(--c-fill)}
.menu>div{position:absolute;right:0;top:100%;z-index:6;display:grid;min-width:120px;padding:4px;margin-top:4px}
.menu button{text-align:left}
.menu>div,#peek,dialog{background:var(--c-bg);color:var(--c-text);border:1px solid var(--c-rim);border-radius:4px;box-shadow:0 6px 20px color-mix(in srgb,var(--c-shade) 22%,transparent)}
#edBar{flex:none;height:24px;display:flex;align-items:center;gap:20px;padding:0 14px;font-size:12px;white-space:nowrap;color:var(--c-onfill);background:var(--c-btn)}
#edCounts{display:flex;align-items:center;gap:20px;margin-right:auto}
#edBar button{height:24px;padding:0}
#edBar button:hover{background:none;text-decoration:underline}
#edBar :focus-visible{outline-color:var(--c-onfill)}
#sync.warning{padding:0 8px;line-height:24px;font-weight:600;background:var(--c-badbg);color:var(--c-bad)}
#syncAlert:not([hidden]){flex:none;display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:8px;padding:6px 14px;background:var(--c-badbg);color:var(--c-bad);border-bottom:1px solid var(--c-bad)}
#syncMessage{font-weight:600}
#syncAlert button{border:1px solid var(--c-bad)}
:is(#now,#home,#workPage,#tree){flex:1;min-height:0;min-width:0;scrollbar-width:thin;scrollbar-color:var(--c-rim) transparent}
:root:not([data-page=now]) #now,:root:not([data-page=hours]) #home,:root:not([data-page=work]) #workPage,:root:not([data-page=map]) #tree,#plans:not([open]){display:none}
/* Now and the plan dialog share a sidebar, tabs and a detail panel. */
:is(#now,#plans){display:grid;grid-template:minmax(0,1fr)/268px minmax(0,1fr);
  *{min-width:0;min-height:0;scrollbar-width:thin;scrollbar-color:var(--c-rim) transparent}
  :is(p,dl,dd){margin:0}
  :is(button,a){border-radius:0;padding:0}
  .left{display:flex;flex-direction:column;background:var(--c-side);border-right:1px solid var(--c-edge)}
  .desk{display:grid;grid-template:36px minmax(0,1fr) auto/minmax(0,1fr) 330px}
  .strip{grid-column:1/-1;display:flex;overflow:auto hidden;scrollbar-width:none;background:var(--c-side);border-bottom:1px solid var(--c-edge)}
  .strip button{height:36px;padding:0 16px;border-right:1px solid var(--c-edge);color:var(--c-dim);overflow:hidden;text-overflow:ellipsis}
  .strip [aria-pressed=true]{flex:none;color:var(--c-text);background:var(--c-bg);box-shadow:inset 0 2px var(--c-acc)}
  .ask,.word{color:var(--c-ask)}.hold{color:var(--c-hold)}.do,.go{color:var(--c-go)}.tell{color:var(--c-tell)}:is(.bad,.late,.prod){color:var(--c-bad)}
  .dim,.count{color:var(--c-dim)}
  .none{padding:10px 14px;color:var(--c-dim)}
  .side{overflow:auto;padding:16px 18px;border-left:1px solid var(--c-edge);overflow-wrap:anywhere}
  .side h2{font-size:17px;line-height:1.28;margin:4px 0 10px;text-wrap:pretty}
  .way{color:var(--c-dim)}
  dt{margin-top:12px;color:var(--c-dim)}
  .set{display:flex;gap:4px;margin:16px 0 8px}
  .set button{flex:1;color:var(--c-text);display:flex;gap:6px;align-items:center;justify-content:center;height:28px;border:1px solid var(--c-edge);border-radius:3px}
  .set [aria-pressed=true]{border-color:var(--c-acc);background:var(--c-fill);font-weight:600}
  .actions{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:16px}
  .actions>*{display:grid;place-items:center;height:30px;border-radius:3px;background:var(--c-fill)}
  .actions>.primary,.actions>.primary:hover:not(:disabled){grid-column:1/-1;background:var(--c-btn)}
  .below{grid-column:1/-1;border-top:1px solid var(--c-edge);overflow:auto}
  .below h2{font-size:12px}
}
/* Work */
:root[data-page=work] #workPage{display:flex;flex-direction:column}
#workHead{flex:none;display:flex;flex-wrap:wrap;align-items:center;gap:9px 14px;padding:12px 16px;border-bottom:1px solid var(--c-edge)}
#workHead button,.filters :is(input,select){height:32px;border-radius:5px}
#tabs{display:flex;gap:3px}
#tabs button{display:flex;align-items:center;justify-content:center;color:var(--c-dim);padding:0 9px;font-weight:500}
#tabs span{margin-left:6px;min-width:19px;padding:0 5px;line-height:19px;background:var(--c-side);border-radius:6px;font-size:12px}
:is(#tabs,.shortcut,.choice) [aria-pressed=true]{color:var(--c-text);background:var(--c-fill)}
#tabs [aria-pressed=true]{color:var(--c-b);font-weight:600;background:color-mix(in srgb,var(--c-b) 10%,var(--c-bg))}
#tabs [aria-pressed=true] span{background:var(--c-bg)}
.filters{display:flex;flex:1 1 440px;justify-content:flex-end;gap:6px}
.filters input{flex:1;max-width:330px}
.filters select{flex:0 1 150px;max-width:24%}
#clear{color:var(--c-dim)}
#projectBar{flex:1 0 100%;display:flex;align-items:center;gap:6px;min-width:0}
#shortcuts{display:flex;gap:6px;overflow:auto;scrollbar-width:thin}
#pinProject,.shortcut{flex:none;border:1px solid var(--c-edge);border-radius:5px}
#workHead #pinProject{height:28px;color:var(--c-b)}
#pinProject:before{content:"☆";margin-right:5px}
.shortcut{display:flex;background:var(--c-side)}
#workHead .shortcut button{height:26px;color:var(--c-dim);padding:0 8px}
#workHead .shortcut [aria-pressed=true]{color:var(--c-text)}
.shortcut button:first-child{max-width:210px;overflow:hidden;text-overflow:ellipsis}
#workList{flex:1;min-height:0;overflow:auto;scrollbar-width:thin}
.row{display:grid;grid-template-columns:28px 88px minmax(86px,.8fr) minmax(170px,1.5fr) 144px minmax(210px,2.3fr) 126px minmax(110px,1fr) 152px;align-items:center;gap:8px;padding:0 16px;min-height:52px;border-bottom:1px solid var(--c-edge)}
.row>*{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.row.h{position:sticky;top:0;z-index:2;min-height:34px;color:var(--c-dim);background:var(--c-side);font-size:12px;font-weight:600}
.row.pinned{box-shadow:inset 3px 0 var(--c-hold)}
.row:not(.h):is(:hover,:focus-within){background:var(--c-side)}
.row.h button{text-align:left;padding:4px 0;color:var(--c-text)}
.row :is(select,.inline-note){border-color:transparent;border-radius:5px;background-color:transparent}
.row select:not([data-tone=neutral]){font-weight:500;background-color:color-mix(in srgb,var(--ink) 9%,var(--c-bg))}
.row:is(:hover,:focus-within) :is(select,.inline-note){border-color:var(--c-rim)}
select[data-tone],option[data-tone]{color:var(--ink)}
.row .star{padding:4px 0;font-size:17px;line-height:1;color:var(--c-dim)}
.row .star[aria-pressed=true]{color:var(--c-hold)}
.pick{text-align:left;font-weight:600}
.row :is(.date,.open){color:var(--c-dim);font-size:12px}
.row .project{font-weight:500}
.who{display:grid;justify-items:start}
.row .who>*{max-width:100%;overflow:hidden;text-overflow:ellipsis;padding:0;line-height:18px}
.row .who>:hover{background:none;text-decoration:underline}
.row .who .file{font-size:12px;line-height:17px}
.file{color:var(--c-dim);font-family:"Cascadia Mono",Consolas,monospace}
.now{line-height:1.35}.row .now{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;white-space:normal}.now.none{color:var(--c-dim)}
.badge,.flag{color:var(--ink);font-weight:600;font-size:12px;border-radius:4px;padding:0 4px;background:color-mix(in srgb,var(--ink) 10%,var(--c-bg))}
.flag{--ink:var(--c-ask);margin-right:7px}
.row .open{display:flex;align-items:center;gap:8px}.count{min-width:46px}.badges{display:grid;justify-items:start;gap:2px;line-height:18px}
.flag.check{--ink:var(--c-hold)}
.row .actions{display:flex;justify-content:flex-end}
.row .actions>*{padding:4px 6px;color:var(--c-dim)}
.row .actions>:first-child{color:var(--c-b)}
.row .actions>:hover{color:var(--c-text)}
.row.h span:last-child{text-align:right;padding-right:6px}
.row .inline-note{width:100%;min-height:0;height:28px;padding:4px 7px;line-height:18px;resize:none;white-space:pre}
.dot{display:inline-block;background:var(--c-go);width:7px;height:7px;border-radius:50%;margin-right:7px}
footer{flex:none;display:flex;align-items:center;gap:8px;padding:5px 14px;color:var(--c-dim);border-top:1px solid var(--c-edge)}
#range{margin-right:auto}
.warning{color:var(--c-hold)}
#workList>.warning{padding:7px 14px;border-bottom:1px solid var(--c-edge)}
.empty{padding:18px 14px}.empty button{margin-left:8px}
/* the windows */
dialog{width:min(540px,98vw);padding:18px 20px;max-height:94vh;overflow-wrap:anywhere}
dialog::backdrop{background:color-mix(in srgb,var(--c-shade) 45%,transparent)}
dialog h2{margin:2px 0 10px}
dialog p{margin:4px 0 10px}
#panel{margin:0 0 0 auto;max-height:100vh;height:100vh;border-width:0 0 0 1px;border-radius:0;scrollbar-width:thin}
#detail{min-height:90vh}
.close{float:right;font-size:18px;line-height:1}
#chooser{max-height:75vh}
#choices{display:grid;gap:4px;grid-template-columns:repeat(auto-fit,minmax(160px,1fr))}
#choices button{overflow:hidden;text-overflow:ellipsis;text-align:left;height:30px;border:1px solid var(--c-edge)}
dialog>#detail select,textarea{width:100%}
:is(dialog,#mapSide) .actions{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0}
:is(dialog,#mapSide) .actions>:is(a,button){display:flex;align-items:center;height:30px;padding:0 12px;background-color:var(--c-fill)}
:is(dialog,#mapSide) .actions>.primary{background:var(--c-btn)}
textarea{height:auto;padding:8px 9px;resize:vertical;min-height:80px}
pre{white-space:pre-wrap;background:var(--c-side);border:1px solid var(--c-edge);font:13px/1.55 "Cascadia Mono",Consolas,monospace;padding:12px;border-radius:3px}
#toast:not(:empty){position:fixed;bottom:38px;left:50%;transform:translateX(-50%);z-index:9;background:var(--c-toast);color:var(--c-toasttext);border-radius:3px;padding:8px 14px}
/* the other look opens as a circle from its button */
:root[data-turn]::view-transition-old(root){animation:none}
:root[data-turn]::view-transition-new(root){animation:turn .42s cubic-bezier(.3,.7,.2,1)}
@keyframes turn{from{clip-path:circle(0 at var(--tx) var(--ty))}to{clip-path:circle(150vmax at var(--tx) var(--ty))}}
@media(max-width:1220px){
  #workHead{gap:7px;padding:8px 12px}
  .filters{flex-basis:100%}.filters input{max-width:none}
  .row{grid-template-columns:28px minmax(0,1fr) 92px minmax(0,1.5fr) 166px;gap:4px 10px;padding:8px 12px}
  .row.h{display:flex;justify-content:space-between;padding-block:2px}
  .row.h span:not(:nth-child(4)){display:none}
  .row.h button{order:1}
  .row:not(.h){grid-template-areas:"pin project date note state" "pin who who step actions" "pin who who step count"}
  .row .star{grid-area:pin;align-self:start}
  .row .date{grid-area:date;text-align:right}
  .row .project{grid-area:project;color:var(--c-b)}
  .row .who{grid-area:who}
  .row .open{grid-area:count;justify-content:flex-end;flex-wrap:wrap;gap:2px 8px}
  .row .count:before{content:"Open "}
  .count{min-width:0;flex:none}.badges{display:flex}
  .row .now{grid-area:step;-webkit-line-clamp:3}
  .row select{grid-area:state}
  .row .inline-note{grid-area:note;border-color:var(--c-edge)}
  .row .actions{grid-area:actions}
}
@media(max-width:800px){
  #menubar{flex-wrap:wrap;padding:2px 8px 0}
  #menubar h1{margin-right:auto;font-size:16px}#menubar h1:after{display:none}
  #menubar .pages{order:1;width:100%;height:34px}
  #menubar .pages a{flex:auto;padding:0 4px}
  #edRead{display:none}
  :is(#now,#plans){grid-template:minmax(0,2fr) minmax(0,3fr)/minmax(0,1fr);
    .left{border-right:0;border-bottom:1px solid var(--c-edge)}
    .desk{grid-template:36px minmax(0,1fr) minmax(0,1fr)/minmax(0,1fr)}
    .side{border-left:0;border-top:1px solid var(--c-edge)}
    .below{display:none}
  }
}
@media(max-width:680px){
  #menubar :is(.menu summary,button){padding-inline:5px}
  #edBar{height:auto;flex-wrap:wrap;justify-content:center;gap:0 12px;padding:0 6px}
  #edCounts{gap:12px;margin:0}#sync{line-height:22px}
  #workHead{padding:6px 8px;gap:6px;max-height:45vh;overflow:auto}
  #tabs{display:grid;grid-template-columns:repeat(3,1fr);width:100%}
  #tabs button{padding:0 3px}
  .filters{flex-wrap:wrap}.filters input{flex-basis:100%}.filters select{flex:1;max-width:none}
  .row{grid-template-columns:28px minmax(0,1fr) auto auto;gap:6px;padding:10px}
  .row:not(.h){grid-template-areas:"pin project date date" "who who who who" "step step step step" "state state note note" "count count actions actions"}
  .row .open{justify-content:flex-start}
  .row .now{font-size:14px}
  .row .actions>*{padding:6px 9px}
  .row .who>*{line-height:22px}
  .row .pick{font-size:15px}
  .row :is(select,.inline-note){height:32px}
  footer{padding:3px 10px}
}
`
export function personalPage({rows,warnings,access,maps=[],hours={projects:[]}},now){
  const script=('const statuses='+JSON.stringify(statuses)+',oldStatuses='+JSON.stringify(oldStatuses)+';\n'+validateBackup.toString()+'\n'+tableCSV.toString()+'\n'+[byDate,putAway,needsMe,nextOf,saysNow,badgesOf,openOf,pageOf].join('\n')+'\n'+openState.toString()+'\n'+graphForces.toString()+'\n'+placesAround.toString()+'\n'+homePage.toString()+'\n'+nowPage.toString()+'\n'+editorPage.toString()+'\n'+placeNames.toString()+'\n'+planMap.toString()+'\n('+start.toString()+')()').replace(/\r\n?/g,'\n')
  const look=css+homeCss+nowCss+mapCss+editorCss
  const policy="default-src 'none'; img-src data:; style-src "+hash(look)+"; script-src "+hash(early)+" "+hash(script)+"; base-uri 'none'; form-action 'none'; connect-src "+(access?.origin || "'none'")
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="${policy}"><meta name="referrer" content="no-referrer"><link rel="icon" href="${logo}"><title>Taskpass · Work queue</title><style>${look}</style><script>${early}</script></head>
<body><div id="syncAlert" hidden><span id="syncMessage" role="alert"></span><button id="saveCopy">Export JSON</button><button id="retry">Retry</button></div>
<div id="menubar"><h1><span class="logo" aria-hidden="true"></span>Taskpass</h1><div class="pages" role="navigation" aria-label="Pages"><a href="#" id="toNow">Now</a><a href="#work" id="toWork">Work</a><a href="#map" id="toMap">Plan map</a><a href="#hours" id="toHours">Hours</a></div>
<details class="menu" id="exports"><summary>Export</summary><div><button id="export" title="Back up all pins, statuses and notes">JSON</button><button id="csv">CSV</button></div></details><button id="import">Import</button><input type="file" id="backup" hidden accept=".json"><button class="theme"></button></div>
<main id="now"><div class="left"><label class="find"><input type="search" id="nowFind" placeholder="Search steps and plans" aria-label="Search all steps and plans" maxlength="120" autocomplete="off"><kbd>/</kbd></label>
<select id="nowProject" aria-label="Filter by project"><option value="">All projects</option></select>
<div id="views" class="lists" role="group" aria-label="Views of the steps"></div><div id="stats" class="lists" role="group" aria-label="Steps and chats in the selected projects"></div><h3>By mode</h3><div id="modes" class="lists" role="group" aria-label="Open steps by their mode"></div>
<div class="hints"><span><kbd>J</kbd><kbd>K</kbd> Move</span><span><kbd>/</kbd> Search</span><span><kbd>O</kbd> Open plan</span><span><kbd>C</kbd> Copy line</span></div></div>
<div class="desk"><div id="days" class="strip" role="group" aria-label="Steps with a day"></div><div id="running" role="region" aria-label="Chats writing at the last scan" hidden></div><div id="groups"></div><div id="step" class="side" role="region" aria-label="The chosen step"></div></div></main>
${editorHtml}
<main id="home"></main>
<main id="workPage"><div id="workHead"><div id="tabs" role="group" aria-label="Lists"></div><div class="filters"><input type="search" id="find" aria-label="Search" maxlength="120" placeholder="Search projects, sessions, plans and notes"><select id="project" aria-label="Project"></select><select id="filter" aria-label="Status"></select><button id="clear">Reset</button></div><div id="projectBar"><button id="pinProject">Pin project</button><div id="shortcuts" role="group" aria-label="Pinned projects"></div></div></div>
<div id="workList">${warnings.map(w=>'<p class="warning">'+esc(w)+'</p>').join('')}<div class="row h"><span>Pin</span><button id="byDate">Date</button><span>Project</span><span>Session / plan</span><span title="Open steps and findings of all, and what the plan says of itself">Open</span><span>Question / next step</span><span>Status</span><span>Private note</span><span>Actions</span></div><div id="list"></div></div>
<footer><span id="range"></span><button id="prev">Previous</button><button id="next">Next</button></footer></main>
<main id="tree"><div class="mapbar"><select id="mapProject" aria-label="Project"></select>
<label><input type="checkbox" id="mapDone"> <span id="mapDoneText"></span></label><input id="mapFind" type="search" maxlength="60" placeholder="Find a plan" aria-label="Find a plan"><button id="mapFit" title="Bring all of the map into view">Fit all</button>
<div class="key"><span data-tone="ask">waiting for you</span><span data-tone="open">open</span><span data-tone="hold">on hold</span><span data-tone="done">done</span></div></div>
<div id="mapTree" role="group" aria-label="Plans as a tree"></div><div id="mapMain"><svg id="mapSvg" role="group" aria-label="Plans as a graph"><g id="mapView"><g id="mapLinks"></g><g id="mapNodes"></g></g></svg></div><div id="mapSide" aria-live="polite"></div></main>
<div id="edBar"><div id="edCounts"></div><span id="sync" role="status" aria-live="polite">Connecting…</span><span title="When the plans and chats were read. Reload the page to read them again" id="edRead">Read ${esc(new Date(now).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}))}</span></div>
<div id="peek" popover="manual"></div>
<dialog id="chooser" aria-labelledby="chooserTitle"><button class="close" aria-label="Close">×</button><h2 id="chooserTitle">Pin project</h2><div id="choices"></div></dialog>
<dialog id="panel"><button class="close" aria-label="Close">×</button><div id="detail"></div></dialog>
<dialog id="copy"><button>Close</button><textarea id="manual" readonly aria-label="Copy manually"></textarea></dialog><div id="toast" role="status"></div>
<script type="application/json" id="data">${JSON.stringify({rows,access,now,maps,hours}).replaceAll('<','\\u003c')}</script><script>${script}</script></body></html>`
}

