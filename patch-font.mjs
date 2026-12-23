#!/usr/bin/env node
// Optional, run by the font_patch option (off by default) or by hand, and it edits the VS Code extension's own files. The mod API cannot size text in VS Code: the webview never reads
// Text size and its buttons inherit (measured on 2.1.314). This adds rules to the extension's stylesheets, on the class that
// wraps what mods draw and nothing else, so the row and its panes draw 2px under the chat font in a light weight, buttons
// keep a border with no fill (a lit one has blue text, the ticked Accept green), and the chat stays as it is. The extension loads
// newLook.css in place of index.css when its new look is on, so both are patched.
// An extension update replaces the files: the option runs this again by itself, then Developer: Reload Window. A file an older version patched gets
// the new rules in place of its old ones. --undo restores the copy it took. --dir <folder> patches the extensions under that
// folder instead.
// A second rule hides the engine's "From the taskpass plugin" line over the row and nothing else: the API has no switch for it,
// the selector names this plugin and the AbovePrompt site, so any other mod's line and the mark on prompts stay.
import { copyFileSync, existsSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const STEP_PX = 2
// Verdana at 11px (13px chat font minus 2), weight 400
const FAMILY = "Verdana,sans-serif"
// the logo's blue on every theme; 5.4:1 on Dark Modern's #1F1F1F, 3.1:1 on white
const BLUE = '#3794FF'
// the ticked Accept; 4.8:1 on #1F1F1F, 3.5:1 on white
const GREEN = '#2E9E44'
// the webview loads one of these, by the extension's look setting
const SHEETS = ['index.css', 'newLook.css']
const MARK = '/* taskpass font */'
const SPACE_MARK = '/* taskpass space */'
const STYLE_MARK = '/* taskpass style */'
// the [New chat] chat-bubble rule of 9b88bd2 is gone (it did not read as a chat icon); its mark stays so a rerun takes the old
// line out of a sheet that has it
const BUBBLE_MARK = '/* taskpass bubble */'
const ROOT = /\.root_([A-Za-z0-9_-]{6})\{color:var\(--app-primary-foreground\);overflow-wrap:break-word;min-width:0\}/
const NAME_MARK = '/* taskpass name */'
const NAME_RULE = '[aria-label="From the taskpass plugin"]:has(>[data-engine-site="AbovePrompt"])>[data-engine-mark]{display:none}' +
  // the hidden line carried the frame's round corners: with it gone the row's own square ones would cut the frame
  '[aria-label="From the taskpass plugin"]>[data-engine-site="AbovePrompt"]{border-radius:inherit!important}'
// the "Prompt from the taskpass plugin" line has no plugin name in its markup, CSS would hide every mod's: this one
// condition in the bundle empties it for this plugin alone. Empty and not undefined: with no label 2.1.357 draws the prompt
// with the engine's own words around it
const PROMPT = /(function [\w$]+\(e\)\{return e\?\.kind==="plugin")(\?`Prompt from )/
const PROMPT_DONE = '?e.name==="taskpass"?"":`Prompt from '
// what this script wrote before: taken out again
const PROMPT_OLD = '&&e.name!=="taskpass"?`Prompt from '
// several chats start at once after a restart: a file is swapped in whole, so none reads or copies a half-written one
function put(file, text) {
  const part = `${file}.taskpass-${process.pid}`
  writeFileSync(part, text)
  for (let left = 5; ; left--) {
    try {
      return renameSync(part, file)
    } catch (e) {
      // Windows refuses while another process has the file open
      if (left === 0) {
        rmSync(part, { force: true })
        throw e
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100)
    }
  }
}
function patchPrompt(name, js) {
  const now = readFileSync(js, 'utf8')
  if (now.includes(PROMPT_DONE)) return
  const old = now.includes(PROMPT_OLD)
  const text = old ? now.replace(PROMPT_OLD, '?`Prompt from ') : now
  // the bundle changed shape: leave it alone rather than guess
  if (!PROMPT.test(text)) {
    console.error(`${name}: prompt label not found, bundle not written`)
    process.exitCode = 1
    return
  }
  if (!old) put(`${js}.taskpass-bak`, text)
  put(js, text.replace(PROMPT, (_, head, tail) => `${head}?e.name==="taskpass"?"":${tail.slice(1)}`))
  console.log(`${name}: prompt label patched`)
}
// an argument it does not know stops it before any file is touched: a mistyped --undo must not patch
let undo = false
let dir = join(homedir(), '.vscode', 'extensions')
const args = process.argv.slice(2)
while (args.length > 0) {
  const a = args.shift()
  if (a === '--undo') undo = true
  else if (a === '--dir' && args[0] && args[0].length <= 1024 && !args[0].startsWith('--')) dir = args.shift()
  else {
    console.error('usage: patch-font.mjs [--undo] [--dir <folder>]')
    process.exit(2)
  }
}
const found = (existsSync(dir) ? readdirSync(dir) : []).filter(n => n.startsWith('anthropic.claude-code-'))
if (found.length === 0) {
  console.error('no Claude Code extension found')
  process.exit(1)
}
function patchCss(name, css) {
  const copy = `${css}.taskpass-bak`
  const text = readFileSync(css, 'utf8')
  // the copy is of the untouched file, taken once
  if (!text.includes('/* taskpass ')) put(copy, text)
  // this script's own lines go and come back as they are now
  const base = text
    .split('\n')
    .filter(l => !l.startsWith(MARK) && !l.startsWith(SPACE_MARK) && !l.startsWith(STYLE_MARK) && !l.startsWith(BUBBLE_MARK) && !l.startsWith(NAME_MARK))
    .join('\n')
    .replace(/\n+$/, '')
  const h = ROOT.exec(base)?.[1]
  // the stylesheet changed shape: leave size and spacing alone rather than guess a class
  if (h === undefined) {
    console.error(`${name}: wrapper class not found, font and spacing rules not written`)
    process.exitCode = 1
  }
  const font = h !== undefined ? `${MARK}.root_${h},.cellProbe_${h}{font-family:${FAMILY}}.root_${h}{font-size:calc(var(--vscode-chat-font-size,13px) - ${STEP_PX}px)}` : null
  // the buttons mods draw carry the wrapper's hash; written only where this build has both rules
  const buttons = h !== undefined && base.includes(`.button_${h}{white-space:nowrap`) && base.includes(`.buttonDim_${h}{white-space:nowrap`)
  if (h !== undefined && !buttons) console.error(`${name}: button classes not found, spacing rule not written`)
  const space = buttons ? `${SPACE_MARK}.root_${h} .button_${h},.root_${h} .buttonDim_${h}{padding:3px 4px}` : null
  // the weight reaches bold Text too (drawn as an inline 700, so the rule needs !important); the text colour
  // replaces the fill on the buttons that are lit, and the new look sets that fill with a stronger selector (2.1.357), hence
  // !important there too. Accept is found by the key the row gives its button; only a ticked one is not dim
  const style = h !== undefined
    ? `${STYLE_MARK}.root_${h},.root_${h} *{font-weight:400!important}` +
      `.root_${h} .button_${h}{background:none!important;border-color:var(--app-hairline-strong,var(--app-widget-border))!important;color:${BLUE}!important}` +
      `.root_${h} .button_${h}[data-press-key="accept"]{color:${GREEN}!important}` +
      // no grey text: the dim opacity and dim colours go, text takes the theme's brightest ink. The new look greys a
      // dim button with a stronger selector (2.1.357), hence the !important
      `.root_${h}{color:var(--app-ink-strong)}.root_${h} .dim_${h}{opacity:1}` +
      `.root_${h} .buttonDim_${h},.root_${h} .cut_${h}{color:var(--app-ink-strong)!important}`
    : null
  const label = `${NAME_MARK}${NAME_RULE}`
  const out = `${[base, label, font, space, style].filter(x => x !== null).join('\n')}\n`
  if (out === text) {
    console.log(`${name}: already patched`)
    return
  }
  put(css, out)
  console.log(`${name}: patched`)
}
for (const name of found) {
  const sheets = SHEETS.map(f => join(dir, name, 'webview', f)).filter(f => existsSync(f))
  const js = join(dir, name, 'webview', 'index.js')
  const jsCopy = `${js}.taskpass-bak`
  if (undo) {
    for (const css of sheets) {
      const copy = `${css}.taskpass-bak`
      if (existsSync(copy)) copyFileSync(copy, css)
      console.log(`${name}/${css.split(/[\\/]/).pop()}: ${existsSync(copy) ? 'restored' : 'nothing to restore'}`)
    }
    if (existsSync(jsCopy)) copyFileSync(jsCopy, js)
    continue
  }
  patchPrompt(name, js)
  for (const css of sheets) patchCss(`${name}/${css.split(/[\\/]/).pop()}`, css)
}
