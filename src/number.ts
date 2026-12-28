// The number of a new plan. A chat writes .task/sr_·local.md and the file is made as sr12·local.md: the letter of the project, the letters
// of the branch, the branch's next number {1..999}, never given twice.
import { TASK_PATH } from './bind.ts'
import { findTaskDir, homeDir } from './place.ts'
import { planLinks } from './plans.ts'
import { saneCount, thrice } from './store.ts'
import { GOALS_FILE } from './tree.ts'
import { asksNumber, isUint, MAX_NO, nameId, normPath, numberedName, plainName, planName, projectLetter, SAFE_FILE, samePath, utcDay } from './text.ts'

// a program of its own with two git calls of 5 s at most
const NUMBERS_TIMEOUT_MS = 12_000
// a repo path of 1,024 characters and a number for each of the 23 letters and their pairs
const MAX_NUMBERS_CHARS = 20_000
// a lost compare-and-set means another chat got a number: {1..10} rounds
const MAX_ROUNDS = 10

// what the names on disk say, the repo they are in, the plan that already has the front of `file`, and whether the project has a main
// plan (not said = not known, so nothing is told of it); null = not read to the end
type Disk = { repo: string; tops: Record<string, unknown>; twin: string | null; main: boolean }
async function onDisk($: any, dir: string, file?: string): Promise<Disk | null> {
  const r = await $.process.run(['node', `${$.plugin.root}/scripts/top-number.mjs`, '--dir', dir, ...(file === undefined ? [] : ['--name', file])], { timeoutMs: NUMBERS_TIMEOUT_MS })
  if (r.exitCode !== 0 || typeof r.stdout !== 'string' || r.stdout.length > MAX_NUMBERS_CHARS) return null
  const { repo, tops, twin = null, main } = JSON.parse(r.stdout) ?? {}
  if (typeof repo !== 'string' || repo === '' || repo.length > 1_024 || tops === null || typeof tops !== 'object') return null
  return twin === null || (typeof twin === 'string' && SAFE_FILE.test(twin)) ? { repo, tops, twin, main: main !== false } : null
}
// planNo:<git's common folder>#<branch> = the last number given, one for all worktrees of the repo, moved by compare-and-set alone. The next
// number is above it and above every name on disk, so a lost or bad counter costs nothing. A number taken for a write that then
// fails is not given again. null = none known: a guess could name two plans alike
async function takeNumber($: any, disk: Disk | null, branch: string): Promise<{ name: string; n: number } | null> {
  const letter = disk === null ? null : projectLetter(disk.repo)
  const top = disk !== null && Object.hasOwn(disk.tops, branch) ? disk.tops[branch] : 0
  if (disk === null || letter === null || !isUint(top, MAX_NO)) return null
  const key = `planNo:${normPath(disk.repo)}#${branch}`
  for (let i = 0; i < MAX_ROUNDS; i++) {
    const held: any = await thrice(() => $.store.get(key, { isVersioned: true }))
    // a store with no compare-and-set cannot tell two chats apart
    if (!Number.isInteger(held?.version)) return null
    const n = Math.max(saneCount(held.value, MAX_NO), top as number) + 1
    if (n > MAX_NO) {
      await sayOut($, `${normPath(disk.repo)}#${branch}`, letter + branch)
      return null
    }
    const r: any = await thrice(() => $.store.set(key, n, { ifVersion: held.version }))
    if (r?.isSet === true) return { name: `${letter}${branch}${n}`, n }
  }
  return null
}
// once a day, as the plan codes do
async function sayOut($: any, at: string, name: string): Promise<void> {
  const day = utcDay(await $.clock.now())
  if ((await $.store.get(`planNoOut:${at}`)) === day) return
  await $.store.set(`planNoOut:${at}`, day)
  await Promise.resolve($.ui.toast(`taskpass: ${name}${MAX_NO} is the last number of its branch, new plans there get none`)).catch(() => {})
}

// the name a new plan is made under: the number in place of its _. null = none known
export async function withNumber($: any, dir: string, file: string): Promise<{ file: string; n: number; disk: Disk } | null> {
  const asks = asksNumber(file)
  if (asks === null) return null
  const disk = await onDisk($, dir).catch(() => null)
  const got = await takeNumber($, disk, asks.branch).catch(() => null)
  return got === null || disk === null ? null : { file: planName(got.name, asks.rest), n: got.n, disk }
}
// a new plan of a project with no main plan: a Parent line that names it hangs the plan nowhere, and the person may want one. That is
// offered once per repo, and not where goals.md has the aims. null = nothing to say
async function mainNote($: any, dir: string, file: string, text: unknown, disk: Disk): Promise<string | null> {
  const no = numberedName(file)
  const letter = projectLetter(disk.repo)
  if (disk.main || no === null || no.n === 0 || letter === null) return null
  const main = `${letter}0`
  const goals = (await $.fs.stat(`${dir}/${GOALS_FILE}`).catch(() => null)) !== null
  const said: string[] = []
  if (typeof text === 'string' && planLinks(text).parent === main)
    said.push(`This project has no main plan, so \`Parent: ${main}\` names nothing: take that line out${goals ? ` or name a goal of ${GOALS_FILE}` : ''}.`)
  const key = `mainOffered:${normPath(disk.repo)}`
  if (!goals && no.branch === '' && (await $.store.get(key)) !== true) {
    await $.store.set(key, true)
    said.push(`Ask the person once whether this project gets a main plan: .task/${main}·<words>.md with a \`Goal:\` line, the aim in their own words.`)
  }
  return said.length > 0 ? said.join(' ') : null
}

const uncheckedNote = (file: string, id: string) => `taskpass: it could not check whether another plan has the front ${id} of .task/${file}. Go on with that name and tell the person.`
// a number or a branch letter the chat wrote itself: free = the name as it is and no note. One another plan has: the next number for a
// numbered plan; a second plan of a branch or a second main plan keeps its name, as only the person knows which one stays.
// kept = the name to write when no other is given: the one said, where a plan with its plain form is there and would be written over
async function checked($: any, dir: string, file: string, id: string, kept: string): Promise<{ file: string; note: string | null; disk: Disk | null }> {
  const unread = { file: kept, note: uncheckedNote(kept, id), disk: null }
  const disk = await onDisk($, dir, file).catch(() => null)
  if (disk === null) return unread
  const twin = disk.twin ?? (kept === file ? null : file)
  if (twin === null) return { file, note: null, disk }
  const no = numberedName(file)
  if (no === null || no.n === 0)
    return { file: kept, note: `taskpass: .task/${kept} is written, but ${twin} has the front ${id} too, so \`Parent: ${id}\` names two plans. Tell the person, who says which one stays.`, disk }
  const got = await takeNumber($, disk, no.branch).catch(() => null)
  if (got === null) return unread
  const name = planName(got.name, file.slice(id.length))
  return { file: name, disk, note: `taskpass: ${twin} already has the number of .task/${file}, so this plan got the number ${got.n} and the file just written is .task/${name}. Use that name from now on.` }
}

// a Write that makes a plan with a _ for its number: the call with the number in the path, and the note that tells the chat the name.
// Only a new file of this project's .task, which the first plan may still have to make. With no number the file keeps its _. A name with
// accents is taken in plain letters: no part of taskpass reads the other, so the plan would have no number, no bond and no handoff
export async function numbered($: any, e: any): Promise<{ e: any; note: string | null }> {
  const m = typeof e.file_path === 'string' ? TASK_PATH.exec(e.file_path) : null
  const said = m?.[2] ?? ''
  const file = plainName(said)
  const id = nameId(file)
  if (!m || (asksNumber(file) === null && id === null) || !SAFE_FILE.test(file)) return { e, note: null }
  // one note, headed once
  const also = async (dir: string, name: string, disk: Disk | null, note: string | null) => {
    const more = disk === null ? null : await mainNote($, dir, name, e.content, disk).catch(() => null)
    return more === null ? note : note === null ? `taskpass: ${more}` : `${note} ${more}`
  }
  const as = (name: string) => (name === said ? e : { ...e, file_path: `${e.file_path.slice(0, -said.length)}${name}` })
  let kept = said
  try {
    const dir = (await findTaskDir($)) ?? `${await homeDir($)}/.task`
    const there = async (name: string) => (await $.fs.stat(`${dir}/${name}`).catch(() => null)) !== null
    if (!samePath(dir, m[1] ?? '') || (await there(said))) return { e, note: null }
    if (file !== said && !(await there(file))) kept = file
    if (id !== null) {
      const now = await checked($, dir, file, id, kept)
      const plain = now.note === null && now.file !== said ? `taskpass: a plan's name has plain letters only, so the file just written is .task/${now.file}, not .task/${said}. Use that name from now on.` : now.note
      return { e: as(now.file), note: await also(dir, now.file, now.disk, plain) }
    }
    const got = await withNumber($, dir, file)
    if (got !== null) {
      const name = got.file
      return {
        e: as(name),
        note: await also(dir, name, got.disk, `taskpass: this plan got the number ${got.n}, so the file just written is .task/${name}, not .task/${said}. Use that name from now on.`),
      }
    }
  } catch {}
  if (id !== null) return { e: as(kept), note: uncheckedNote(kept, id) }
  return { e: as(kept), note: `taskpass: no number is known for this plan now, so the file is .task/${kept}${kept === said ? ' as written' : ''}. Go on with that name and tell the person that it has no number.` }
}
