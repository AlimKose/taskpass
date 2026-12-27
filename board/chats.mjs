import path from 'node:path'
export const keyOf = p => path.resolve(p).toLowerCase()
// Claude Code's folder name for a project: every character that is no letter or digit is a dash
export const folderOf = dir => path.resolve(dir).replace(/[^A-Za-z0-9]/g, '-').toLowerCase()
export const stem = f => f.replace(/\.md$/, '').replace(/-20\d\d-\d\d(?:-\d\d)?$/, '')

// the plan a title names, among the project's own files; a cut name counts from 16 letters, and only when one plan fits
export function planOfTitle(title, names) {
  // a plan named the new way and its chats have one name
  const same = /^(\S+)\u00b7\d+(?:\s|$)/.exec(String(title ?? ''))?.[1]
  if (same !== undefined) return names.includes(`${same}.md`) ? `${same}.md` : null
  const t = /^[a-z0-9]{2,4}-(.{4,}?)-\d+(?:\s|$)/.exec(String(title ?? '').toLowerCase())?.[1]
  if (t === undefined) return null
  const exact = names.filter(n => stem(n).toLowerCase() === t || n.toLowerCase() === `${t}.md`)
  if (exact.length > 0) return exact.length === 1 ? exact[0] : null
  const near = names.filter(n => { const s = n.toLowerCase(); return s.startsWith(`${t}-`) || (t.length >= 16 && s.startsWith(t)) })
  return near.length === 1 ? near[0] : null
}
