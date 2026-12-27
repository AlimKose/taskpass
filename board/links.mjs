export const fileUrl = p => `vscode://file/${p.split(/[\\/]/).map((x, i) => (i === 0 && /^[A-Za-z]:$/.test(x) ? x : encodeURIComponent(x))).join('/')}`
// a chat opens only in the window of its own project; with no window number the link goes to the window used last
export const chatUrl = (sid, win = null) => (/^[A-Za-z0-9-]{1,64}$/.test(sid ?? '') ? `vscode://anthropic.claude-code/open?session=${sid}${Number.isInteger(win) && win > 0 ? `&windowId=${win}` : ''}` : null)
// the project in a window of its own, never in place of the folder another window has open
export const folderUrl = dir => `${fileUrl(dir)}/?windowId=_blank`
