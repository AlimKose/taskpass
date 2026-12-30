// The first answer at the board's address. Any program of this machine can ask for it, so it holds no secret and no plan. In the
// browser it shows the key it kept, or trades the launcher's ticket for it, and gets the board. The key stays in localStorage,
// which belongs to this port alone: a cookie goes to every port of the host (https://www.rfc-editor.org/rfc/rfc6265#section-8.5)
async function enter() {
  const say = text => { document.getElementById('say').textContent = text }
  const ask = (action,word) => fetch('/board',{method:'POST',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',
    headers:{'Content-Type':'application/json','X-Board':word},body:JSON.stringify({action})})
  try {
    let key
    try { key = localStorage.getItem('taskpass.key') } catch {}
    const ticket = /^#open-([0-9a-f]{48})$/.exec(location.hash)?.[1]
    if (ticket) {
      history.replaceState(null,'',location.pathname)
      const res = await ask('open',ticket)
      if (res.ok) {
        key = (await res.json()).key
        try { localStorage.setItem('taskpass.key',key) } catch {}
      }
    }
    const res = key ? await ask('page',key) : null
    if (!res || res.status === 403) return say('This browser has no key to the board yet. Type /taskpass board in Claude Code once: it opens the board in your default browser.')
    const text = await res.text()
    if (!res.ok) return say(text)
    document.open()
    document.write(text)
    document.close()
  } catch { say('The board does not answer. Type /taskpass board in Claude Code.') }
}

export const door = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>Taskpass board</title>
<style>:root{color-scheme:light dark;font:16px/1.5 "Segoe UI",system-ui,sans-serif}body{margin:15vh auto;width:min(90%,40rem)}#say{white-space:pre-wrap}</style>
<p id="say" role="status">Reading your projects…</p>
<script>(${enter})()</script>
</html>
`
