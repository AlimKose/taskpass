import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {byDate,chipsOf,needsMe,nextOf,openOf,pageOf,putAway,saysNow,start,tableCSV} from './personal.mjs'
const sky='data:image/webp;base64,'+readFileSync(new URL('./sky.webp',import.meta.url)).toString('base64')
const logo='data:image/svg+xml;base64,'+readFileSync(new URL('../brand/taskpass-logo.svg',import.meta.url)).toString('base64')
import {statuses,validateBackup,openState} from './state.mjs'
import {placeNames,planMap,mapCss} from './map-view.mjs'
import {graphForces} from './graph.mjs'
import {homePage,homeCss,placesAround} from './home.mjs'
import {nowPage,nowCss} from './now.mjs'

const hash=s=>"'sha256-"+createHash('sha256').update(s).digest('base64')+"'"
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
// The two looks of the board, [light, dark]. A colour stands nowhere else
const LOOK={
  text:['#172e53','#dcdcdc'],dim:['#546d90','#a6a6a6'],bg:['#f4f7fc','#1e1e1e'],card:['#ffffff','#262626'],field:['#ffffff','#2d2d2d'],
  b:['#1855bf','#8ab4ff'],fill:['#1855bf','#2b62c4'],onfill:['#ffffff','#ffffff'],hover:['#e4eeff','#353a45'],head:['#edf3fc','#2d2d2d'],pinned:['#f1f6ff','#262c38'],
  edge:['#dce5f1','#3a3a3a'],rim:['#cedcee','#4a4a4a'],focus:['#468cf7','#8ab4ff'],
  ok:['#11673d','#7ad69b'],busy:['#865407','#e9b35f'],warn:['#843b04','#f2b56b'],warnbg:['#fff0d4','#3d2e14'],bad:['#981b2b','#ff9a9f'],badbg:['#fff1f2','#3d1f22'],badrim:['#e3a1ad','#7a3a40'],
  radar:['#e8f1ff','#262d3a'],ring:['#a9c6ef','#47566e'],spot:['#2566d0','#7fb0ff'],term:['#102748','#141414'],termtext:['#e3f1ff','#dcdcdc'],toast:['#133263','#3a4256'],toasttext:['#ffffff','#ffffff'],
  'neutral-ink':['#425774','#c3c3c3'],'neutral-bg':['#ffffff','#2d2d2d'],'neutral-rim':['#d4dfef','#4a4a4a'],
  'green-ink':['#065f36','#86e0a8'],'green-bg':['#dcfce7','#18352a'],'green-rim':['#86d7a9','#2f6b4c'],
  'red-ink':['#a31621','#ff9a9f'],'red-bg':['#ffe4e6','#42201f'],'red-rim':['#f7a5ac','#8a3d42'],
  'orange-ink':['#994006','#f7b267'],'orange-bg':['#ffedd5','#40290f'],'orange-rim':['#ffb568','#8a5a24'],
  'blue-ink':['#1645a1','#9cc1ff'],'blue-bg':['#deebff','#1d2f4f'],'blue-rim':['#a2c5fd','#3b5f9c'],
  'violet-ink':['#6139a2','#c9b2ff'],'violet-bg':['#efe7ff','#31264d'],'violet-rim':['#c8b1f5','#6a4fa8'],
  'gray-ink':['#48556e','#b5bac4'],'gray-bg':['#eef2f6','#303236'],'gray-rim':['#cbd5e1','#50545c'],
  // hours, from none to most
  heat0:['#edf0f5','#2b2d31'],heat1:['#fde2c2','#4b301c'],heat2:['#fbbd7e','#7d481c'],heat3:['#f2913f','#b5641f'],heat4:['#d96a1a','#e8893a'],heat5:['#a8430c','#ffbe80'],heatrim:['#b06a2c','#b5763e'],
  // the map
  ground:['#ffffff','#1e1e1e'],side:['#f3f5f8','#262626'],accent:['#6246c8','#a996ff'],accentfill:['#6f55d9','#6f55d9'],chosen:['#e6e0fb','#36314b'],guide:['#d5dae2','#3d3d3d'],
  link:['#c6cdd8','#4b4b4b'],hub:['#6f7785','#b9bdc6'],sub:['#8d95a3','#9298a3'],root:['#2b2f36','#f2f2f2'],
  ask:['#d02f39','#fb5a60'],open:['#1f6bdb','#5aa2ff'],hold:['#a65a00','#e9973f'],done:['#687181','#858f9c'],ontag:['#ffffff','#161616'],
  // the first page. Its head is a night sky in both looks
  'n-page':['#eff2f8','#0c101c'],'n-panel':['#ffffff','#151b2b'],'n-sub':['#f5f6fb','#1c2336'],'n-ink':['#141d36','#f4f6ff'],'n-dim':['#52607a','#b2bed6'],'n-line':['#e2e6f0','#2b344a'],'n-hover':['#f6f8fc','#1d253b'],'n-active':['#eef0ff','#272f52'],
  'n-accent':['#4939c8','#b3acff'],'n-edge':['#6454ec','#9f94ff'],'n-bad':['#b32e30','#ff968e'],'n-green':['#006c56','#68e2be'],'n-blue':['#195eb5','#86c4ff'],'n-go':['#5543df','#5543df'],'n-go2':['#6040d5','#6040d5'],
  'n-hue0':['#1f59b8','#88c2ff'],'n-tint0':['#e2edff','#203b62'],'n-hue1':['#863aac','#d7a3ff'],'n-tint1':['#f3e8ff','#40285b'],'n-hue2':['#026b59','#6eeacc'],'n-tint2':['#dbf6ee','#163f3f'],'n-hue3':['#a34307','#ffb78d'],'n-tint3':['#ffebdc','#4e3025'],'n-hue4':['#9a2c5c','#ff9fc6'],'n-tint4':['#fde5ef','#4b2338'],
  'n-sky':['#0b112c','#0b112c'],'n-star':['#ffffff','#ffffff'],'n-haze':['#d9dff5','#d9dff5'],'n-glass':['#101936','#101936'],'n-mark':['#7ba2ff','#7ba2ff'],'n-late':['#ff8d5c','#ff8d5c'],'n-due':['#ffb28b','#ffb28b'],'n-word':['#c7b1ff','#c7b1ff'],'n-run':['#6fefca','#6fefca']
}
const palette=':root{color-scheme:light dark;'+Object.entries(LOOK).map(([name,[light,dark]])=>'--c-'+name+':light-dark('+light+','+dark+')').join(';')+'\n}\n:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}'
// before the page is drawn, else the other look or another page flashes up at each load
const early='document.documentElement.dataset.page=('+pageOf.toString()+")(location.hash);try{const t=localStorage.getItem('taskpass.theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch{}"
const css=palette+`
*{box-sizing:border-box}
:root{font:14px/1.45 "Segoe UI",system-ui,sans-serif;color:var(--c-text);background:var(--c-bg);--b:var(--c-b);--edge:var(--c-edge);--dim:var(--c-dim)}
body{margin:0}
a,button,select,input,textarea{color:inherit;font:inherit}
button,a,select{cursor:pointer}
button,a{border:0;background:transparent;text-decoration:none;font-weight:500;padding:5px 7px;border-radius:6px;white-space:nowrap}
button:disabled{opacity:.45;cursor:default}
a:hover,button:hover:not(:disabled){color:var(--c-b);background:var(--c-hover)}
:focus-visible{outline:2px solid var(--c-focus);outline-offset:1px}
input,select,textarea{border:1px solid var(--c-rim);background:var(--c-field);padding:8px 10px;border-radius:7px;min-width:0}
main,header,.top,#home{margin:auto;max-width:1720px;width:95%}
header{display:flex;gap:28px;align-items:center;padding:0 0 8px}
[hidden]{display:none!important}
.head{flex:1;min-width:0}
.top,.filters,nav,footer,.actions{display:flex;align-items:center;gap:8px}
.top{padding:12px 0;margin-bottom:6px}
h1{font-size:24px;letter-spacing:-1px;margin:0;display:flex;align-items:center;gap:10px}
.logo{display:block;width:48px;height:48px;flex:none;background:center/contain no-repeat url(${logo})}
.top a,.top button,.top span:not(.logo),small,footer,#caption{font-size:12px;color:var(--dim)}
#sync{font-weight:600}#sync.connected,.connected{color:var(--c-ok)}
#sync:before{content:"";display:inline-block;width:7px;height:7px;border-radius:50%;background:currentColor;margin-right:6px}
#sync.warning{background:var(--c-badbg);color:var(--c-bad)!important}
#sync.saving,.saving{color:var(--c-busy)}
#syncAlert:not([hidden]){display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:8px;position:sticky;top:0;z-index:5;padding:7px 2.5%;font-size:13px;background:var(--c-badbg);color:var(--c-bad);border-bottom:1px solid var(--c-badrim)}
#syncMessage{font-weight:600}
#syncAlert button{border:1px solid var(--c-badrim);background:var(--c-field);padding:4px 10px}
#syncAlert button:hover{background:var(--c-badbg);color:var(--c-bad)}
#projectBar,#shortcuts,.shortcut{display:flex;align-items:center;gap:7px}
#projectBar{margin-top:10px}#shortcuts{overflow:auto;padding:2px;min-width:0}
#pinProject,#treeOpen,.shortcut{color:var(--b);border:1px solid var(--c-rim);background:var(--c-card);border-radius:8px;font-size:13px;flex:none}
#pinProject,#treeOpen{padding:5px 10px}#pinProject:before{content:"☆";margin-right:5px}
.shortcut{gap:0;overflow:hidden}.shortcut button{padding:5px 8px}
.shortcut button:first-child{max-width:210px;overflow:hidden;text-overflow:ellipsis}
.shortcut [aria-pressed=true]{background:var(--c-fill);color:var(--c-onfill)}
#choices{display:grid;gap:5px;grid-template-columns:repeat(auto-fit,minmax(160px,1fr))}
#choices button{overflow:hidden;text-overflow:ellipsis;text-align:left;padding:9px;background:var(--c-head)}
#choices button:hover{background:var(--c-hover)}
#chooser{max-height:75vh}
.top{flex-wrap:wrap}
.pages{display:flex;gap:4px;margin:0 auto 0 14px}
.top .pages a{font-size:14px;padding:6px 14px;border-radius:8px}
.top .pages a[aria-current]{background:var(--c-fill);color:var(--c-onfill)}
.menu{position:relative}
.menu summary{list-style:none;cursor:pointer;font-size:12px;font-weight:500;color:var(--dim);padding:5px 7px;border-radius:6px}
.menu summary::-webkit-details-marker{display:none}
.menu summary:after{content:"";display:inline-block;width:5px;height:5px;margin:0 2px 3px 7px;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:rotate(45deg)}
.menu summary:hover{color:var(--b);background:var(--c-hover)}
.menu>div{position:absolute;right:0;top:100%;z-index:6;display:grid;min-width:110px;padding:5px;margin-top:4px;background:var(--c-card);border:1px solid var(--c-rim);border-radius:9px}
.top .menu button{font-size:13px;text-align:left;padding:7px 10px}
.filters input{flex:1}
.filters select{max-width:23%}
nav{margin-top:8px;overflow:auto}
nav button{border-radius:7px;padding:6px 11px;color:var(--dim)}
nav span{margin-left:7px;font-size:12px}
.primary,nav [aria-pressed=true]{background:var(--c-fill);color:var(--c-onfill)}
aside{text-align:center;width:204px}
svg{width:164px;height:164px;display:block;margin:auto}
.rings{fill:none;stroke:var(--c-ring);stroke-width:1}
.disc{fill:var(--c-radar)}
#radar text{font-size:12px;text-anchor:middle;fill:var(--c-dim);paint-order:stroke;stroke:var(--c-bg);stroke-width:4}
circle[data-name]{cursor:pointer;fill:var(--c-spot);stroke:var(--c-bg);stroke-width:1.2}
circle[data-name]:hover,circle.chosen,circle[data-name]:focus{fill:var(--c-text);r:6px;stroke:var(--c-focus);stroke-width:3px}
#caption{min-height:18px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.table{border:1px solid var(--edge);border-radius:12px;background:var(--c-card);overflow:auto}
.row{display:grid;grid-template-columns:34px 92px minmax(86px,.62fr) minmax(180px,1.5fr) 50px minmax(220px,2.3fr) 167px minmax(120px,1fr) 170px;align-items:center;gap:7px;padding:0 12px;min-width:1199px;height:46px;border-bottom:1px solid var(--c-edge)}
.row:last-child{border:none}
.row>*{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.row.h{background:var(--c-head);font-size:11px;font-weight:650;letter-spacing:.06em;text-transform:uppercase;color:var(--c-dim);height:35px}
.row.pinned{background:var(--c-pinned)}
.row:not(.h):hover{background:var(--c-hover)}
.row select{padding:5px 3px;font-size:13px}
.row button,.row a{font-size:13px;padding:5px}
select[data-tone],option[data-tone]{color:var(--ink);background-color:var(--bg);border-color:var(--border);font-weight:550}
[data-tone=neutral]{--ink:var(--c-neutral-ink);--bg:var(--c-neutral-bg);--border:var(--c-neutral-rim)}
[data-tone=green]{--ink:var(--c-green-ink);--bg:var(--c-green-bg);--border:var(--c-green-rim)}
[data-tone=red]{--ink:var(--c-red-ink);--bg:var(--c-red-bg);--border:var(--c-red-rim)}
[data-tone=orange]{--ink:var(--c-orange-ink);--bg:var(--c-orange-bg);--border:var(--c-orange-rim)}
[data-tone=blue]{--ink:var(--c-blue-ink);--bg:var(--c-blue-bg);--border:var(--c-blue-rim)}
[data-tone=violet]{--ink:var(--c-violet-ink);--bg:var(--c-violet-bg);--border:var(--c-violet-rim)}
[data-tone=gray]{--ink:var(--c-gray-ink);--bg:var(--c-gray-bg);--border:var(--c-gray-rim)}
.row .star{font-size:21px;color:var(--c-dim)}
.row .star[aria-pressed=true],.row .actions a,.row .actions button{color:var(--b)}
.pick{text-align:left;font-weight:600}
.project,.date{font-size:13px}
.date{color:var(--dim)}
.row.h button{font:inherit;letter-spacing:inherit;text-transform:inherit;text-align:left;color:var(--b);padding:4px 0}
.who{display:grid;justify-items:start}
.row .who>*{max-width:100%;overflow:hidden;text-overflow:ellipsis;padding:1px 5px 1px 0;line-height:19px}
.row .who .file{font-size:12px;line-height:17px}
.now{font-size:13px}.now.none{color:var(--dim)}
.open{font-size:13px;font-variant-numeric:tabular-nums}
.chip{color:var(--ink);background:var(--bg);border:1px solid var(--border);font-size:11px;font-weight:650;padding:1px 6px;margin-right:5px;border-radius:4px}
.file{color:var(--c-dim);font-family:Consolas,monospace}
.row .actions{gap:4px;justify-content:flex-end}
.row.h span:last-child{text-align:right;padding-right:5px}
.row .inline-note{width:100%;min-height:0;height:31px;padding:5px 8px;font-size:13px;line-height:19px;resize:none;white-space:pre;border-color:var(--c-edge)}
.inline-note::placeholder{color:var(--c-dim)}
.inline-note:hover,.inline-note:focus{border-color:var(--c-focus)}
.dot{display:inline-block;background:var(--c-spot);width:7px;height:7px;border-radius:50%;margin-right:7px}
.flag{color:var(--c-warn);background:var(--c-warnbg);font-size:11px;padding:1px 5px;margin-right:5px;border-radius:4px}
footer{padding:14px 2px}
#range{margin-right:auto}
.warning{color:var(--c-warn)!important;background:var(--c-warnbg);border-radius:6px;padding:5px 8px}
dialog{width:min(540px,98vw);padding:24px;border-radius:14px;border:1px solid var(--edge);color:inherit;background:var(--c-card);max-height:94vh;overflow-wrap:anywhere}
dialog::backdrop{background:var(--c-term);opacity:.45}
#panel{margin:auto 0 auto auto;max-height:100vh;height:100vh;border-radius:12px 0 0 12px}
#detail{min-height:90vh}
.close{float:right;font-size:18px}
h2{font-size:19px;margin:5px 0 12px}
h3{font-size:14px;margin:19px 0 6px}
dialog select,textarea{width:100%}
dialog .actions{flex-wrap:wrap;margin:10px 0}
dialog .actions>*{border:1px solid var(--edge);font-size:13px}
textarea{resize:vertical;min-height:80px}
p{margin:5px 0 12px}
.empty{padding:18px}
pre{white-space:pre-wrap;background:var(--c-term);color:var(--c-termtext);font:13px/1.55 Consolas,monospace;padding:14px;border-radius:8px}
#toast:not(:empty){position:fixed;bottom:22px;left:50%;transform:translateX(-50%);background:var(--c-toast);color:var(--c-toasttext);border-radius:9px;padding:10px 16px}
@media(max-width:1060px){.filters{flex-wrap:wrap}.filters select{max-width:44%}.filters input{flex-basis:100%}aside{width:164px}header{gap:10px}}
@media(max-width:670px){header{display:block}.top h1{font-size:21px}aside{display:none}.filters select{flex:1}.row{min-width:1199px}nav{gap:0}}
`
export function personalPage({rows,warnings,access,maps=[],hours={projects:[]}},now){
  const script=('const statuses='+JSON.stringify(statuses)+';\n'+validateBackup.toString()+'\n'+tableCSV.toString()+'\n'+[byDate,putAway,needsMe,nextOf,saysNow,chipsOf,openOf,pageOf].join('\n')+'\n'+openState.toString()+'\n'+graphForces.toString()+'\n'+placesAround.toString()+'\n'+homePage.toString()+'\n'+nowPage.toString()+'\n'+placeNames.toString()+'\n'+planMap.toString()+'\n('+start.toString()+')()').replace(/\r\n?/g,'\n')
  const look=css+mapCss+homeCss+nowCss(sky)
  const policy="default-src 'none'; img-src data:; style-src "+hash(look)+"; script-src "+hash(early)+" "+hash(script)+"; base-uri 'none'; form-action 'none'; connect-src "+(access?.origin || "'none'")
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="${policy}"><meta name="referrer" content="no-referrer"><link rel="icon" href="${logo}"><title>Taskpass · Work queue</title><style>${look}</style><script>${early}</script></head>
<body><div id="syncAlert" hidden><span id="syncMessage" role="alert"></span><button id="saveCopy">Export JSON</button><button id="retry">Retry</button></div>
<div id="masthead"><div class="top"><h1><span class="logo" aria-hidden="true"></span>Taskpass</h1><div class="pages" role="navigation" aria-label="Pages"><a href="#" id="toNow">Now</a><a href="#hours" id="toHours">Hours</a><a href="#work" id="toWork">Work</a></div><small title="When the plans and chats were read. Reload the page to read them again">${esc(new Date(now).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}))}</small>
<span id="sync" role="status" aria-live="polite">Connecting…</span>
<label class="find"><span data-icon="search"></span><input type="search" id="nowFind" placeholder="Search all steps and plans" aria-label="Search all steps and plans" maxlength="120" autocomplete="off"><kbd>/</kbd></label>
<details class="menu" id="exports"><summary>Export</summary><div><button id="export" title="Back up all pins, statuses and notes">JSON</button><button id="csv">CSV</button></div></details><button id="import">Import</button><input type="file" id="backup" hidden accept=".json"><button class="theme"></button></div>
<div id="stats" role="group" aria-label="All projects"></div><div id="days" role="group" aria-label="Steps with a day, late ones left of the sun, coming ones right of it"></div></div><div id="peek" popover="manual"></div>
<main id="now"><div class="queue panel"><div id="views" role="group" aria-label="Views of the steps"></div><label id="nowFilter"><span data-icon="filter"></span><select id="nowProject" aria-label="Filter by project"><option value="">All projects</option></select><span data-icon="down"></span></label><div id="groups"></div></div>
<div class="side"><div id="step" class="panel" role="region" aria-label="The chosen step"></div><div id="running" class="panel"></div><div class="hints"><span><kbd>J</kbd><kbd>K</kbd> Move</span><span><kbd>/</kbd> Search</span><span><kbd>O</kbd> Open plan</span><span><kbd>C</kbd> Copy line</span></div></div></main>
<div id="home"></div>
<header id="workHead"><div class="head"><div class="filters"><input type="search" id="find" aria-label="Search" maxlength="120" placeholder="Search projects, sessions, plans and notes"><select id="project" aria-label="Project"></select><select id="filter" aria-label="Status"></select><button id="clear">Reset</button></div><div id="projectBar"><button id="pinProject">Pin project</button><button id="treeOpen">Plan map</button><div id="shortcuts" aria-label="Pinned projects"></div></div><nav id="tabs"></nav></div>
<aside><svg id="radar" viewBox="0 0 208 208" aria-label="Last project activity. The outer ring includes 30 days and older.">
<circle cx="104" cy="104" r="91" class="disc"/><g class="rings"><circle cx="104" cy="104" r="38"/><circle cx="104" cy="104" r="63"/><circle cx="104" cy="104" r="91"/><path d="M104 13V195M13 104H195" stroke-dasharray="3 4"/></g><text x="104" y="108">Now</text><text x="104" y="70">7d</text><text x="104" y="45">15d</text><text x="104" y="17">30d+</text></svg><div id="caption"></div></aside></header>
<main id="workList">${warnings.map(w=>'<p class="warning">'+esc(w)+'</p>').join('')}<div class="table"><div class="row h"><span>Pin</span><button id="byDate">Date</button><span>Project</span><span>Session / plan</span><span title="Open steps and findings of all">Open</span><span>Question / next step</span><span>Status</span><span>Private note</span><span>Actions</span></div><div id="list"></div></div>
<footer><span id="range"></span><span>Reload the page to refresh</span><button id="prev">Previous</button><button id="next">Next</button></footer></main>
<dialog id="chooser" aria-labelledby="chooserTitle"><button class="close" aria-label="Close">×</button><h2 id="chooserTitle">Pin project</h2><div id="choices"></div></dialog>
<dialog id="tree" aria-labelledby="treeTitle"><button class="close" aria-label="Close">×</button><div class="mapbar"><h2 id="treeTitle">Plan map</h2><select id="mapProject" aria-label="Project"></select>
<label><input type="checkbox" id="mapDone"> <span id="mapDoneText"></span></label><input id="mapFind" type="search" maxlength="60" placeholder="Find a plan" aria-label="Find a plan"><button id="mapFit" title="Bring all of the map into view">Fit all</button>
<div class="key"><span data-tone="ask">waiting for you</span><span data-tone="open">open</span><span data-tone="hold">on hold</span><span data-tone="done">done</span></div><button class="theme"></button></div>
<div id="mapTree" role="group" aria-label="Plans as a tree"></div><div id="mapMain"><svg id="mapSvg" role="group" aria-label="Plans as a graph"><g id="mapView"><g id="mapLinks"></g><g id="mapNodes"></g></g></svg></div><div id="mapSide" aria-live="polite"></div></dialog>
<dialog id="panel"><button class="close" aria-label="Close">×</button><div id="detail"></div></dialog>
<dialog id="copy"><button>Close</button><textarea id="manual" readonly aria-label="Copy manually"></textarea></dialog><div id="toast" role="status"></div>
<script type="application/json" id="data">${JSON.stringify({rows,access,now,maps,hours}).replaceAll('<','\\u003c')}</script><script>${script}</script></body></html>`
}

