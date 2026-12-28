// Names the plugin and its scripts must agree on: the plan file's, its code's and a folder's.

// The plan file's name: {1..77} characters that need no quoting in a shell word, then .md, so 80 at most. The middle dot, U+00B7,
// parts a new name (s36·local·sweep.md). It is the one sign outside ASCII and has no second Unicode form. NAME_CHARS goes inside [ ]
export const NAME_CHARS = 'A-Za-z0-9._\u00b7-'
export const SAFE_FILE = new RegExp(`^[${NAME_CHARS}]{1,77}\\.md$`)

// letters Unicode does not take apart into a base letter and a mark
/** @type {Record<string, string>} */
const LETTERS = { ı: 'i', ß: 'ss', ø: 'o', Ø: 'O', æ: 'ae', Æ: 'AE', œ: 'oe', Œ: 'OE', ł: 'l', Ł: 'L', đ: 'd', Đ: 'D' }
/**
 * @param {string} file
 * @returns {string} the name with its accents off, farkı as farki; a sign of another script stays, and SAFE_FILE refuses it
 */
export function plainName(file) {
  return file.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\0-\x7f]/g, c => LETTERS[c] ?? c)
}

// git prints the middle dot as its two bytes in octal, \302\267, unless core.quotepath is off
// (https://git-scm.com/docs/git-config, core.quotePath)
/**
 * @param {string} text
 * @returns {string}
 */
export function unescapeDots(text) {
  return text.split('\\302\\267').join('\u00b7')
}

// a dot that ends the sentence is no part of the name; .md.bak still is one
export const TASK_REF = new RegExp(`\\.task[\\\\/]([${NAME_CHARS}]{1,80}\\.md)(?![A-Za-z0-9_\u00b7-]|\\.[${NAME_CHARS}])`, 'g')
/**
 * @param {string} text
 * @returns {string[]} each file the text names as .task/<file>.md, once; the caller checks it with SAFE_FILE
 */
export function taskRefs(text) {
  return [...new Set([...unescapeDots(text).matchAll(TASK_REF)].map(m => m[1] ?? ''))]
}

// A numbered plan: <project><branch><number>·<words>.md, as in s36·local·sweep.md or, on branch r, sr12·local.md. Project: one letter
// a-z. Branch: none, or its letter and one more for a part of it, never the look-alikes l i o. Number {1..999}; <project>0 is the
// project's main plan. sr·repricer.md, with no number, is the plan of branch r itself
export const MAX_NO = 999
const BRANCH = '[a-hjkmnp-z]{0,2}'
const WORDS = `(?:\u00b7[A-Za-z0-9._-]+)+\\.md`
const NUMBERED = new RegExp(`^([a-z])(${BRANCH})([1-9][0-9]{0,2})${WORDS}$`)
const MAIN = new RegExp(`^([a-z])0(?:\\.md|${WORDS})$`)
// a plan named the new way, with a number or not: a middle dot in the name, or the main plan. Its chats carry the file's own name
/**
 * @param {string} file
 * @returns {boolean}
 */
export function isNewName(file) {
  return file.includes('\u00b7') || MAIN.test(file)
}
// a name taskpass numbers is {4..20} characters before .md, the number in them: a VS Code tab shows 24, so ·<chat> up to 999 stays in
// sight. A longer one is cut after its last whole word, a first word too long at the bound
const MAX_PLAN_CHARS = 20
/**
 * @param {string} id the letters and the number, sr12
 * @param {string} rest ·<words>.md
 * @returns {string} the file's name
 */
export function planName(id, rest) {
  const words = rest.slice(0, -3)
  const max = MAX_PLAN_CHARS - id.length
  if (words.length <= max) return id + rest
  const at = words.lastIndexOf('\u00b7', max)
  return `${id}${words.slice(0, at > 0 ? at : max)}.md`
}
/**
 * @param {string} file
 * @returns {{ letter: string, branch: string, n: number } | null}
 */
export function numberedName(file) {
  const main = MAIN.exec(file)
  if (main) return { letter: main[1] ?? '', branch: '', n: 0 }
  const m = NUMBERED.exec(file)
  return m ? { letter: m[1] ?? '', branch: m[2] ?? '', n: Number(m[3]) } : null
}
const BRANCH_PLAN = new RegExp(`^([a-z][a-hjkmnp-z]{1,2})${WORDS}$`)
/**
 * @param {string} file
 * @returns {string | null} the ID a new plan has by its name: s0, sr, s36, sr12; null for an old name and one with no number
 */
export function nameId(file) {
  const p = numberedName(file)
  return p !== null ? `${p.letter}${p.branch}${p.n}` : (BRANCH_PLAN.exec(file)?.[1] ?? null)
}
/**
 * @param {string[]} files the plan names of the repo
 * @param {string} file
 * @returns {string | null} another plan with the same front, s12·one.md for s12·two.md. The same name in another worktree is the same plan
 */
export function planTwin(files, file) {
  const id = nameId(file)
  return id === null || files.includes(file) ? null : (files.find(f => nameId(f) === id) ?? null)
}
// a new plan asks for its number with a _ in its place, sr_·local.md: a sign no number and no branch has, and on a disk that ignores
// case it is no other plan's name, as a capital letter would be
const ASKS = new RegExp(`^[a-z](${BRANCH})_(${WORDS})$`)
/**
 * @param {string} file
 * @returns {{ branch: string, rest: string } | null} rest = the words as said, and .md
 */
export function asksNumber(file) {
  const m = ASKS.exec(file)
  return m ? { branch: m[1] ?? '', rest: m[2] ?? '' } : null
}
/**
 * a chat may still say sr_·local.md for the plan that was made as sr12·local.md
 * @param {string} said
 * @param {string} file
 * @returns {boolean} said names that file, by its name or by the one it was asked for with
 */
export function namesPlan(said, file) {
  if (said === file) return true
  const asks = asksNumber(said)
  const no = asks === null ? null : numberedName(file)
  return asks !== null && no !== null && no.branch === asks.branch && file === planName(`${no.letter}${no.branch}${no.n}`, asks.rest)
}
/**
 * @param {string[]} files
 * @param {string} letter the project's
 * @returns {Record<string, number>} the highest number of each branch, '' = the project's own
 */
export function topNumbers(files, letter) {
  /** @type {Record<string, number>} */
  const tops = {}
  for (const file of files) {
    const p = numberedName(file)
    if (p !== null && p.letter === letter) tops[p.branch] = Math.max(tops[p.branch] ?? 0, p.n)
  }
  return tops
}
/**
 * @param {string[]} files
 * @param {string} letter the project's
 * @returns {boolean} one of them is the project's main plan, s0.md or s0·shop.md
 */
export function mainThere(files, letter) {
  return files.some(file => {
    const p = numberedName(file)
    return p !== null && p.letter === letter && p.branch === '' && p.n === 0
  })
}
// what scripts/sweep-plans.mjs keeps of the plans it deleted, a line each. An archive by its name, so no reader takes it for a plan
export const CLOSED_FILE = 'closed-archive.md'
const CLOSED_LINE = new RegExp(`^- \`([${NAME_CHARS}]{1,77}\\.md)\` `, 'gm')
/**
 * @param {string} text that file's
 * @returns {string[]} the names in it, whose numbers stay taken
 */
export function closedNames(text) {
  return [...text.matchAll(CLOSED_LINE)].map(m => m[1] ?? '')
}
// the first letter a-z of the project's folder, an accent off. repo = git's common folder, the same for every worktree
// (<project>/.git, <project>.git, a submodule's .git/modules/<name>), or the project's own folder where there is no git
/**
 * @param {string} repo
 * @returns {string | null}
 */
export function projectLetter(repo) {
  const name = repo.split('\\').join('/').replace(/\/+$/, '').replace(/\/\.git$/, '').split('/').pop() ?? ''
  return /[a-z]/.exec(name.normalize('NFD').toLowerCase())?.[0] ?? null
}

// A plan's 2-character code (src/title.ts) and the line that holds it, in the head of the file: the lines before its first ## section.
export const SANE_CODE = /^[a-hjkmnp-z2-9]{2}$/
// a chat's title reaches /rename: {3..48} characters. An old plan's is <code>-<stem>-<n>, the code one of the 961 or an old T<n>; a new
// one's is <file name>·<n>, 20 + 1 + 4 at most where taskpass gave the number. Chat n {1..9999}
export const MAX_TITLE_CHARS = 48
export const SANE_TITLE = /^(?:(?:(?:[a-hjkmnp-z2-9]{2}|T[1-9][0-9]{0,5})-)?[a-z0-9]+(?:-[a-z0-9]+)*-|[a-z][A-Za-z0-9._-]*(?:\u00b7[A-Za-z0-9._-]+)*\u00b7)[1-9][0-9]{0,3}$/
const CODE_LINE = /^Code:(.*)$/m
/**
 * @param {string} text
 * @returns {string | undefined} what the line says, in its bounds or not; undefined when there is none
 */
export function saidCode(text) {
  const at = text.search(/^## /m)
  return CODE_LINE.exec(at === -1 ? text : text.slice(0, at))?.[1]?.trim()
}

// A folder as a store key. Windows and a Mac's own volumes ignore case, so one folder typed two ways is one key; on Linux /srv/Repo
// and /srv/repo are two folders, so the case stays. Told by the path's form, not by asking for the system: the plugin and the scripts
// must build the same key, also before the system is known. A Mac folder outside the three roots below keeps its case too
const KEEPS_CASE = /^\/(?!\/|(?:Users|Volumes|private)(?:\/|$))/i
/**
 * @param {string} p
 * @param {string} [inside] the folder a relative p is in, whose case rule it takes
 * @returns {string}
 */
export function normPath(p, inside = p) {
  const s = p.split('\\').join('/').replace(/\/+$/, '')
  return KEEPS_CASE.test(inside.split('\\').join('/')) ? s : s.toLowerCase()
}
