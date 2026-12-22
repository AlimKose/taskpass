// Names the plugin and its scripts must agree on: the plan file's and a folder's.

// The plan file's name: {1..77} characters that need no escaping in a shell word, a
// URL or a git path, then .md, so 80 at most.
export const SAFE_FILE = /^[A-Za-z0-9._-]{1,77}\.md$/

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
