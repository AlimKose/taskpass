// A plan's own note, written by the person with no turn of the model. They type one line, `note .task/<name>.md: [YYYY-MM-DD ·]
// <text>` (the Open plans window puts it in the prompt box), and at their Enter taskpass writes the Note line into that plan
// file and blocks the prompt: Claude never sees it. An empty text takes the line out. Only a prompt of the person's own origin
// is taken (hooks/register.tsx); the same words from Auto, a plugin or inside a longer prompt go to Claude as any prompt.
import { MAX_TASK_CHARS } from './plan.ts'
import { findTaskDir } from './place.ts'
import { isPlanFile, noteText, splitNote, withNote } from './plans.ts'
import { NAME_CHARS } from './text.ts'

// the line {1..400} characters, the name as a plan file's {1..80}, the text after an optional day {0..MAX_TASK_CHARS}; the plan a
// plain file under 2,000,000 bytes, as everywhere a plan is read
const MAX_LINE_CHARS = 400
const MAX_BYTES = 2_000_000
const LINE = new RegExp(`^note[ \\t]+\\.task/([${NAME_CHARS}]{1,80}\\.md)[ \\t]*:[ \\t]*(.*)$`)
export const isNoteLine = (t: unknown): t is string => typeof t === 'string' && t.length <= MAX_LINE_CHARS && !/[\r\n]/.test(t) && LINE.test(t)
export const noteLine = (file: string, said: string): string => `note .task/${file}: ${said}`

// what the person reads in place of their prompt. The file is looked at again just before the write: a plan another chat changed
// meanwhile is left as it is
export async function writeNote($: any, line: string): Promise<string> {
  const m = LINE.exec(line)
  const file = m?.[1]
  if (!m || file === undefined) return 'taskpass: note not saved'
  const none = `taskpass: note not saved, .task/${file} is no plan file of this project`
  try {
    const dir = isPlanFile(file) ? await findTaskDir($) : null
    if (dir === null) return none
    const p = `${dir}/${file}`
    const st = await $.fs.stat(p).catch(() => null)
    if (st === null || st.isLink === true || !(st.size < MAX_BYTES)) return none
    const { text, due } = splitNote(m[2] ?? '')
    if (text.length > MAX_TASK_CHARS) return `taskpass: note not saved, its text is ${text.length} characters and ${MAX_TASK_CHARS} is the most`
    const was: unknown = await $.fs.read(p).catch(() => null)
    if (typeof was !== 'string') return none
    const said = noteText(text, due)
    const out = withNote(was, said === '' ? null : `Note: ${said}`)
    if (out === null) return `taskpass: .task/${file} has no note`
    const now = await $.fs.stat(p).catch(() => null)
    if (now === null || now.isLink === true || now.size !== st.size || now.mtimeMs !== st.mtimeMs) return `taskpass: note not saved, .task/${file} changed meanwhile: send the line again`
    await $.fs.write(p, out)
    return said === '' ? `taskpass: note taken out of .task/${file}` : `taskpass: note saved in .task/${file}: ${said}`
  } catch {
    return `taskpass: note not saved, .task/${file} could not be written`
  }
}
