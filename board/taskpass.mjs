import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {byDate,chipsOf,needsMe,nextOf,openOf,pageOf,putAway,saysNow,start,tableCSV} from './personal.mjs'
const sky='data:image/webp;base64,'+readFileSync(new URL('./sky.webp',import.meta.url)).toString('base64')
const space='data:image/webp;base64,'+readFileSync(new URL('./space.webp',import.meta.url)).toString('base64')
const logo='data:image/svg+xml;base64,'+readFileSync(new URL('../brand/taskpass-logo.svg',import.meta.url)).toString('base64')
import {statuses,validateBackup,openState} from './state.mjs'
import {placeNames,planMap,mapCss} from './map-view.mjs'
import {graphForces} from './graph.mjs'
import {homePage,homeCss,placesAround} from './home.mjs'
import {nowPage,nowCss} from './now.mjs'
import {editorPage,editorCss,editorHtml} from './editor.mjs'

const hash=s=>"'sha256-"+createHash('sha256').update(s).digest('base64')+"'"
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
// One meaning, one colour, on every page, [light, dark]: what waits for the person, what goes on without them, what is told, what is on hold,
// what is late, blocked or ships to prod
const ASK=['#6b2fb0','#d0b0ff'],GO=['#006c56','#68e2be'],TELL=['#195eb5','#86c4ff'],HOLD=['#8a4b00','#f5bc74'],BAD=['#a8222b','#ff9a96']
// The two looks of the board. A colour stands nowhere else
const LOOK={
  text:['#141d36','#eef1ff'],dim:['#475470','#b2bed6'],bg:['#f1efff','#0b0f1e'],card:['#ffffff','#151b2f'],field:['#ffffff','#1b2239'],
  b:['#4939c8','#b9b2ff'],onfill:['#ffffff','#ffffff'],hover:['#e9e8ff','#262e52'],pinned:['#f3f2ff','#1d2444'],
  edge:['#dfe4f0','#2c3553'],rim:['#ccd3e6','#3d4870'],focus:['#6454ec','#9f94ff'],
  ok:['#11673d','#7ad69b'],busy:['#865407','#e9b35f'],warn:['#843b04','#f2b56b'],warnbg:['#fff0d4','#3d2e14'],bad:BAD,badbg:['#fff1f2','#3d1f22'],badrim:['#e3a1ad','#7a3a40'],
  radar:['#e9ebff','#141a36'],ring:['#aab3e6','#4b5798'],spot:['#6454ec','#a89eff'],term:['#141a38','#070a17'],termtext:['#e6e9ff','#d5dcf5'],toast:['#2c2670','#3a3480'],toasttext:['#ffffff','#ffffff'],
  'neutral-ink':['#46546f','#c5cee4'],'gray-ink':['#4a5670','#b7c1da'],'green-ink':GO,'red-ink':BAD,'orange-ink':HOLD,'blue-ink':TELL,'violet-ink':ASK,
  // hours, from none to most, all of one violet
  heat0:['#e9ecf6','#1d2440'],heat1:['#d9d1fb','#3a2f7c'],heat2:['#b6a5f6','#5946b4'],heat3:['#8c72ea','#7c67e0'],heat4:['#6443cc','#a896ff'],heat5:['#3d2496','#ddd5ff'],heatrim:['#7d66d9','#8f7de0'],
  // the map
  ground:['#f7f8fd','#0b0f1e'],accent:['#5a43cf','#b3acff'],arrow:['#8793b8','#8793b8'],chosen:['#e3dffd','#322b5e'],guide:['#d3d9ea','#36406a'],
  link:['#6d7699','#6b78b8'],hub:['#4f5988','#8995d0'],sub:['#7480a8','#6673ad'],
  ask:ASK,open:GO,hold:HOLD,done:['#5c667f','#98a4c8'],
  // the first page, and the head of all pages, which is a night sky in both looks
  'n-page':['#eff2f8','#0c101c'],'n-panel':['#ffffff','#151b2b'],'n-sub':['#f5f6fb','#1c2336'],'n-ink':['#141d36','#f4f6ff'],'n-dim':['#475470','#b2bed6'],'n-line':['#e2e6f0','#2b344a'],'n-hover':['#f6f8fc','#1d253b'],'n-active':['#eef0ff','#272f52'],
  'n-accent':['#4939c8','#b3acff'],'n-edge':['#6454ec','#9f94ff'],'n-ask':ASK,'n-hold':HOLD,'n-bad':BAD,'n-green':GO,'n-blue':TELL,'n-go':['#5543df','#5543df'],'n-go2':['#6040d5','#6040d5'],
  'n-hue0':['#1f59b8','#88c2ff'],'n-tint0':['#e2edff','#203b62'],'n-hue1':['#863aac','#d7a3ff'],'n-tint1':['#f3e8ff','#40285b'],'n-hue2':['#026b59','#6eeacc'],'n-tint2':['#dbf6ee','#163f3f'],'n-hue3':['#a34307','#ffb78d'],'n-tint3':['#ffebdc','#4e3025'],'n-hue4':['#9a2c5c','#ff9fc6'],'n-tint4':['#fde5ef','#4b2338'],
  'n-sky':['#0b112c','#0b112c'],'n-star':['#ffffff','#ffffff'],'n-haze':['#d9dff5','#d9dff5'],'n-glass':['#101936','#101936'],'n-mark':['#7ba2ff','#7ba2ff'],'n-late':['#ff8d5c','#ff8d5c'],'n-due':['#ffb28b','#ffb28b'],'n-word':[ASK[1],ASK[1]],'n-run':[GO[1],GO[1]],'n-shade':['#2b3566','#03050d'],
  // the Plans page, plain as a code editor
  'e-bg':['#ffffff','#1f1f1f'],'e-side':['#f6f6f6','#181818'],'e-ink':['#262626','#e6e6e6'],'e-dim':['#5f5f5f','#a6a6a6'],'e-line':['#e2e2e2','#333333'],'e-fill':['#e6e9ed','#333538'],'e-acc':['#005fb8','#2f7fd1'],'e-btn':['#005fb8','#1a6bb8'],
  'e-ask':['#6f42b5','#cda6f5'],'e-late':['#a92222','#ff9088'],'e-go':['#1c6b3b','#7fd6a0'],'e-tell':['#0a5aa8','#7cc0ff'],'e-hold':['#805000','#e8bd74']
}
const palette=':root{color-scheme:light dark;'+Object.entries(LOOK).map(([name,[light,dark]])=>'--c-'+name+':light-dark('+light+','+dark+')').join(';')+'\n}\n:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}'
// the arrow of every list to choose from. A picture takes no variable, so it has one grey that can be seen in both looks
const arrow='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="'+LOOK.arrow[0]+'" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>')
// before the page is drawn, else the other look or another page flashes up at each load
const early='document.documentElement.dataset.page=('+pageOf.toString()+")(location.hash);try{const t=localStorage.getItem('taskpass.theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch{}"
const css=palette+`
*{box-sizing:border-box}
:root{font:14px/1.45 "Segoe UI Variable Text","Segoe UI",system-ui,sans-serif;color:var(--c-text);background:var(--c-bg);--b:var(--c-b);--edge:var(--c-edge);--dim:var(--c-dim);
  --space:url(${space});--veil:light-dark(color-mix(in srgb,var(--c-bg) 91%,transparent),color-mix(in srgb,var(--c-bg) 8%,transparent));
  --sheen:light-dark(var(--c-n-star),color-mix(in srgb,var(--c-n-star) 17%,transparent));--glass:light-dark(color-mix(in srgb,var(--c-card) 86%,transparent),color-mix(in srgb,var(--c-card) 60%,transparent));--thin:light-dark(color-mix(in srgb,var(--c-field) 70%,transparent),color-mix(in srgb,var(--c-n-star) 7%,transparent))}
body{margin:0;min-height:100vh}
/* one picture behind every page. A pale veil makes the day of it */
body:before,#tree:before{content:"";position:fixed;inset:0;z-index:-1;background:linear-gradient(var(--veil),var(--veil)),var(--space) center/cover}
/* one glass for every panel: it lets the ground through, blurred, and has the light on its upper edge */
.panel,.table,.both section,dialog,.menu>div,#peek{background:linear-gradient(155deg,color-mix(in srgb,var(--c-n-edge) 13%,transparent),transparent 42%),var(--glass);border:1px solid light-dark(color-mix(in srgb,var(--c-rim) 75%,transparent),color-mix(in srgb,var(--c-n-star) 13%,transparent));box-shadow:inset 0 1px 0 var(--sheen),0 18px 48px -12px light-dark(color-mix(in srgb,var(--c-n-shade) 18%,transparent),color-mix(in srgb,var(--c-n-shade) 75%,transparent));backdrop-filter:blur(22px) saturate(1.5)}
dialog,.menu>div,#peek{--glass:color-mix(in srgb,var(--c-card) 84%,transparent)}
@media(prefers-reduced-transparency:reduce){:root{--glass:var(--c-card);--thin:var(--c-field)}dialog,.menu>div,#peek{--glass:var(--c-card)}.panel,.table,.both section,dialog,.menu>div,#peek{backdrop-filter:none}}
a,button,select,input,textarea{color:inherit;font:inherit}
button,a,select{cursor:pointer}
button,a{border:0;background:transparent;text-decoration:none;font-weight:500;padding:5px 7px;border-radius:6px;white-space:nowrap}
button:disabled{opacity:.45;cursor:default}
a:hover,button:hover:not(:disabled){color:var(--c-b);background:var(--c-hover)}
:focus-visible{outline:3px solid var(--c-focus);outline-offset:2px}
.row :focus-visible,nav :focus-visible{outline-width:2px;outline-offset:-2px}
input,select,textarea{border:1px solid light-dark(var(--c-rim),color-mix(in srgb,var(--c-n-star) 17%,transparent));background:var(--thin);padding:8px 10px;border-radius:10px;min-width:0}
select{appearance:none;background-image:url(${arrow});background-repeat:no-repeat;background-position:right 9px center;background-size:15px;padding-right:29px;text-overflow:ellipsis}
.filters>*,#masthead .theme{height:40px;border-radius:10px}#clear{padding:0 16px}
option{background:var(--c-field);color:var(--c-text)}
::placeholder{color:var(--c-dim);opacity:1}
main,header,.top,#home{margin:auto;max-width:1720px;width:95%}
header{display:flex;gap:28px;align-items:center;padding:4px 0 40px}
[hidden]{display:none!important}
.head{flex:1;min-width:0}
.top,.filters,nav,footer,.actions{display:flex;align-items:center;gap:8px}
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
#pinProject,#treeOpen,.shortcut{color:var(--b);border:1px solid light-dark(var(--c-rim),color-mix(in srgb,var(--c-n-star) 17%,transparent));background:var(--thin);border-radius:10px;font-size:13px;flex:none;height:36px}
#pinProject,#treeOpen{padding:0 13px}#pinProject:before{content:"☆";margin-right:5px}
.shortcut{gap:0;overflow:hidden}.shortcut button{padding:5px 8px}
.shortcut button:first-child{max-width:210px;overflow:hidden;text-overflow:ellipsis}
#choices{display:grid;gap:5px;grid-template-columns:repeat(auto-fit,minmax(160px,1fr))}
#choices button{overflow:hidden;text-overflow:ellipsis;text-align:left;padding:0 13px;min-height:46px;border:1px solid light-dark(var(--c-rim),color-mix(in srgb,var(--c-n-star) 17%,transparent));border-radius:12px;background:var(--thin)}
#choices button:hover{background:var(--c-hover)}
#chooser{max-height:75vh}
.pages{display:flex;gap:4px;margin:0 auto 0 8px}
.top .pages a{font-size:14px;padding:6px 16px;border-radius:9px}
.menu{position:relative}
.menu summary{list-style:none;cursor:pointer;font-size:12px;font-weight:500;color:var(--dim);padding:5px 7px;border-radius:6px}
.menu summary::-webkit-details-marker{display:none}
.menu summary:after{content:"";display:inline-block;width:5px;height:5px;margin:0 2px 3px 7px;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:rotate(45deg)}
.menu summary:hover{color:var(--b);background:var(--c-hover)}
.menu>div{position:absolute;right:0;top:100%;z-index:6;display:grid;min-width:110px;padding:5px;margin-top:4px;border-radius:12px}
.top .menu button{font-size:13px;text-align:left;padding:7px 10px}
.filters input{flex:1}
.filters select{max-width:23%}
nav{margin-top:8px;overflow:auto;width:fit-content;max-width:100%;gap:2px;padding:3px;border-radius:12px;background:color-mix(in srgb,var(--c-n-glass) 88%,transparent);border:1px solid color-mix(in srgb,var(--c-n-star) 20%,transparent)}
nav button{border-radius:9px;padding:0 13px;height:32px;color:var(--dim)}
nav span{margin-left:7px;font-size:12px}
.primary{background:linear-gradient(110deg,var(--c-n-go),var(--c-n-go2));color:var(--c-onfill);box-shadow:inset 0 1px 0 color-mix(in srgb,var(--c-n-star) 30%,transparent),0 4px 16px -4px var(--c-n-go)}
.primary:hover:not(:disabled){background:var(--c-n-go);color:var(--c-onfill)}
/* what is chosen is a tint with an edge, as the modes of the first page have it. The bright fill is for the one main button */
:is(nav,.shortcut,.choice) [aria-pressed=true],:is(nav,.shortcut,.choice) [aria-pressed=true]:hover{color:var(--c-text);background:color-mix(in srgb,var(--c-n-edge) 30%,transparent);box-shadow:inset 0 0 0 1px var(--c-n-edge)}
aside{text-align:center;width:204px}
svg{width:164px;height:164px;display:block;margin:auto}
.rings{fill:none;stroke:var(--c-ring);stroke-width:1}
.disc{fill:color-mix(in srgb,var(--c-radar) 82%,transparent)}
#radar text{font-size:12px;text-anchor:middle;fill:var(--c-text);paint-order:stroke;stroke:var(--c-radar);stroke-width:4}
circle[data-name]{cursor:pointer;fill:var(--c-spot);stroke:var(--c-bg);stroke-width:1.2}
circle[data-name]:hover,circle.chosen,circle[data-name]:focus{fill:var(--c-text);r:6px;stroke:var(--c-focus);stroke-width:3px}
#caption{min-height:18px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.table{border-radius:20px;overflow:auto}
/* where the table fits, its head stays in sight */
@media(min-width:1300px){.table{overflow:clip}.row.h{position:sticky;top:0;z-index:2;backdrop-filter:blur(22px)}}
.row{display:grid;grid-template-columns:31px 92px minmax(86px,.62fr) minmax(180px,1.5fr) 50px minmax(220px,2.3fr) 178px minmax(120px,1fr) 170px;align-items:center;gap:6px;padding:0 12px;min-width:1199px;height:46px;border-bottom:1px solid color-mix(in srgb,var(--c-edge) 75%,transparent)}
.row:last-child{border:none}
.row>*{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.row.h{background:color-mix(in srgb,var(--c-n-edge) 9%,color-mix(in srgb,var(--c-card) 86%,transparent));font-size:11px;font-weight:650;letter-spacing:.06em;text-transform:uppercase;color:var(--c-dim);height:35px}
.row.pinned{background:color-mix(in srgb,var(--c-n-edge) 7%,transparent)}
.row:not(.h):hover{background:color-mix(in srgb,var(--c-n-edge) 17%,transparent)}
.row select{padding:0 21px 0 10px;background-position:right 5px center;height:32px;border-radius:9px;font-size:13px}
.row button,.row a{font-size:13px;padding:5px}
select[data-tone],option[data-tone]{color:var(--ink);font-weight:550}
.row select[data-tone]:not([data-tone=neutral]){border-color:color-mix(in srgb,var(--ink) 42%,transparent);box-shadow:inset 3px 0 var(--ink)}
${['neutral','green','red','orange','blue','violet','gray'].map(t=>`[data-tone=${t}]{--ink:var(--c-${t}-ink)}`).join('')}
.row .star{font-size:21px;color:var(--c-dim)}
.row .star[aria-pressed=true],.row .actions a,.row .actions button{color:var(--b)}
.pick{text-align:left;font-weight:600}
.project,.date{font-size:13px}
.date{color:var(--dim)}
.row.h button{font:inherit;letter-spacing:inherit;text-transform:inherit;text-align:left;color:var(--b);padding:4px 0}
.who{display:grid;justify-items:start}
.row .who>*{max-width:100%;overflow:hidden;text-overflow:ellipsis;padding:1px 5px 1px 0;line-height:19px}
.row .who .file{font-size:12px;line-height:17px}
.now{font-size:13px;line-height:1.35}.row .now{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;white-space:normal}.now.none{color:var(--dim)}
.open{font-size:13px;font-variant-numeric:tabular-nums}
.chip,.flag{display:inline-block;color:var(--ink);background:color-mix(in srgb,var(--ink) 11%,transparent);border:1px solid color-mix(in srgb,var(--ink) 42%,transparent);font-size:11px;line-height:15px;font-weight:650;padding:0 6px;margin-right:5px;border-radius:5px}
.flag{--ink:var(--c-violet-ink)}.flag.check{--ink:var(--c-orange-ink)}
.file{color:var(--c-dim);font-family:Consolas,monospace}
.row .actions{gap:4px;justify-content:flex-end}
.row.h span:last-child{text-align:right;padding-right:5px}
.row .inline-note{width:100%;min-height:0;height:32px;padding:5px 9px;font-size:13px;line-height:20px;resize:none;white-space:pre;border-radius:9px}
.inline-note:hover,.inline-note:focus{border-color:var(--c-focus)}
.dot{display:inline-block;background:var(--c-spot);width:7px;height:7px;border-radius:50%;margin-right:7px}
footer{padding:14px 2px}
#range{margin-right:auto}
.warning{color:var(--c-warn)!important;background:var(--c-warnbg);border-radius:6px;padding:5px 8px}
dialog{width:min(540px,98vw);padding:24px;border-radius:20px;color:inherit;max-height:94vh;overflow-wrap:anywhere}
dialog::backdrop{background:color-mix(in srgb,var(--c-n-shade) 55%,transparent);backdrop-filter:blur(5px)}
#panel{margin:auto 0 auto auto;max-height:100vh;height:100vh;border-radius:20px 0 0 20px}
#detail{min-height:90vh}
.close{float:right;font-size:18px}
h2{font-size:19px;margin:5px 0 12px}
h3{font-size:14px;margin:19px 0 6px}
dialog select,textarea{width:100%}
dialog .actions{flex-wrap:wrap;margin:10px 0}
dialog .actions>*{display:flex;align-items:center;height:38px;padding:0 14px;border:1px solid light-dark(var(--c-rim),color-mix(in srgb,var(--c-n-star) 17%,transparent));border-radius:10px;background-color:var(--thin);font-size:13px;font-weight:600}
dialog .actions>.primary{border-color:transparent}
textarea{resize:vertical;min-height:80px}
p{margin:5px 0 12px}
.empty{padding:18px}
pre{white-space:pre-wrap;background:var(--c-term);color:var(--c-termtext);font:13px/1.55 Consolas,monospace;padding:14px;border-radius:8px}
#toast:not(:empty){position:fixed;bottom:22px;left:50%;transform:translateX(-50%);background:var(--c-toast);color:var(--c-toasttext);border-radius:9px;padding:10px 16px}
@media(max-width:1060px){.filters{flex-wrap:wrap}.filters select{max-width:44%}.filters input{flex-basis:100%}aside{width:164px}header{gap:10px}}
@media(max-width:670px){header{display:block}.top h1{font-size:21px}aside{display:none}.filters select{flex:1}.row{min-width:1199px}nav{gap:0}}
`
export function personalPage({rows,warnings,access,maps=[],hours={projects:[]}},now){
  const script=('const statuses='+JSON.stringify(statuses)+';\n'+validateBackup.toString()+'\n'+tableCSV.toString()+'\n'+[byDate,putAway,needsMe,nextOf,saysNow,chipsOf,openOf,pageOf].join('\n')+'\n'+openState.toString()+'\n'+graphForces.toString()+'\n'+placesAround.toString()+'\n'+homePage.toString()+'\n'+nowPage.toString()+'\n'+editorPage.toString()+'\n'+placeNames.toString()+'\n'+planMap.toString()+'\n('+start.toString()+')()').replace(/\r\n?/g,'\n')
  const look=css+homeCss+nowCss(sky)+mapCss+editorCss
  const policy="default-src 'none'; img-src data:; style-src "+hash(look)+"; script-src "+hash(early)+" "+hash(script)+"; base-uri 'none'; form-action 'none'; connect-src "+(access?.origin || "'none'")
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="${policy}"><meta name="referrer" content="no-referrer"><link rel="icon" href="${logo}"><title>Taskpass · Work queue</title><style>${look}</style><script>${early}</script></head>
<body><div id="syncAlert" hidden><span id="syncMessage" role="alert"></span><button id="saveCopy">Export JSON</button><button id="retry">Retry</button></div>
<div id="top"><div id="masthead"><div class="top"><h1><span class="logo" aria-hidden="true"></span>Taskpass</h1><div class="pages" role="navigation" aria-label="Pages"><a href="#" id="toNow">Now</a><a href="#hours" id="toHours">Hours</a><a href="#work" id="toWork">Work</a><a href="#plans" id="toPlans" title="The new look: every open plan as a tree, with its text">Plans</a></div><small title="When the plans and chats were read. Reload the page to read them again">${esc(new Date(now).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}))}</small>
<span id="sync" role="status" aria-live="polite">Connecting…</span>
<label class="find"><span data-icon="search"></span><input type="search" id="nowFind" placeholder="Search all steps and plans" aria-label="Search all steps and plans" maxlength="120" autocomplete="off"><kbd>/</kbd></label>
<details class="menu" id="exports"><summary>Export</summary><div><button id="export" title="Back up all pins, statuses and notes">JSON</button><button id="csv">CSV</button></div></details><button id="import">Import</button><input type="file" id="backup" hidden accept=".json"><button class="theme"></button></div>
<div id="stats" role="group" aria-label="All projects"></div><div id="days" role="group" aria-label="Steps with a day, late ones left of the sun, coming ones right of it"></div></div>
<header id="workHead"><div class="head"><div class="filters"><input type="search" id="find" aria-label="Search" maxlength="120" placeholder="Search projects, sessions, plans and notes"><select id="project" aria-label="Project"></select><select id="filter" aria-label="Status"></select><button id="clear">Reset</button></div><div id="projectBar"><button id="pinProject">Pin project</button><button id="treeOpen">Plan map</button><div id="shortcuts" aria-label="Pinned projects"></div></div><nav id="tabs"></nav></div>
<aside><svg id="radar" viewBox="0 0 208 208" aria-label="Last project activity. The outer ring includes 30 days and older.">
<circle cx="104" cy="104" r="91" class="disc"/><g class="rings"><circle cx="104" cy="104" r="38"/><circle cx="104" cy="104" r="63"/><circle cx="104" cy="104" r="91"/><path d="M104 13V195M13 104H195" stroke-dasharray="3 4"/></g><text x="104" y="108">Now</text><text x="104" y="70">7d</text><text x="104" y="45">15d</text><text x="104" y="17">30d+</text></svg><div id="caption"></div></aside></header>
</div><div id="peek" popover="manual"></div>
<main id="now"><div class="queue panel"><div id="views" role="group" aria-label="Views of the steps"></div><label id="nowFilter"><span data-icon="filter"></span><select id="nowProject" aria-label="Filter by project"><option value="">All projects</option></select><span data-icon="down"></span></label><div id="modes" role="group" aria-label="Open steps by their mode"></div><div id="groups"></div></div>
<div class="side"><div id="step" class="panel" role="region" aria-label="The chosen step"></div><div id="running" class="panel"></div><div class="hints"><span><kbd>J</kbd><kbd>K</kbd> Move</span><span><kbd>/</kbd> Search</span><span><kbd>O</kbd> Open plan</span><span><kbd>C</kbd> Copy line</span></div></div></main>
<div id="home"></div>
${editorHtml}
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

