// The site in docs/: what search engines and link previews read, and that every link inside it leads somewhere.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const at = p => fileURLToPath(new URL(`../${p}`, import.meta.url))
const read = p => readFileSync(at(p), 'utf8')
const BASE = 'https://alimkose.github.io/taskpass/'
const files = readdirSync(at('docs')).filter(f => f.endsWith('.html'))
const pages = files.map(file => ({ file, html: read(`docs/${file}`), url: BASE + (file === 'index.html' ? '' : file) }))
const one = (p, re) => {
  const all = [...p.html.matchAll(new RegExp(re, 'g'))]
  assert.equal(all.length, 1, `${p.file}: ${re}`)
  return all[0][1]
}

test('each page has its own title, description, heading and address, the same in the link preview', () => {
  const seen = new Set()
  for (const p of pages) {
    const title = one(p, '<title>([^<]+)</title>')
    const desc = one(p, '<meta name="description" content="([^"]+)">')
    one(p, '<h1>([^<]+)</h1>')
    // longer ones are cut in result lists; the lengths are a habit, not a rule of Google's
    assert.ok(title.length <= 60, `${p.file}: title ${title.length}`)
    assert.ok(desc.length >= 70 && desc.length <= 160, `${p.file}: description ${desc.length}`)
    assert.equal(one(p, '<link rel="canonical" href="([^"]+)">'), p.url)
    assert.equal(one(p, '<meta property="og:url" content="([^"]+)">'), p.url)
    assert.equal(one(p, '<meta property="og:title" content="([^"]+)">'), title)
    assert.equal(one(p, '<meta property="og:description" content="([^"]+)">'), desc)
    for (const x of [title, desc]) assert.ok(!seen.has(x), `${p.file}: used twice`)
    seen.add(title).add(desc)
  }
})

test('the sitemap lists every page and nothing else', () => {
  const locs = [...read('docs/sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1])
  assert.deepEqual(locs.sort(), pages.map(p => p.url).sort())
})

test('links and images inside the site lead to a file, and an anchor to an id', () => {
  for (const p of pages)
    for (const [, link] of p.html.matchAll(/(?:href|src|srcset)="([^"]+)"/g)) {
      if (/^https:/.test(link) && !link.startsWith(BASE)) continue
      const [path, id] = link.replace(BASE, './').split('#')
      const file = path === './' ? 'index.html' : path === '' ? p.file : path.replace(/^\.\//, '')
      assert.ok(existsSync(at(`docs/${file}`)), `${p.file}: ${link}`)
      if (id !== undefined) assert.ok(read(`docs/${file}`).includes(`id="${id}"`), `${p.file}: ${link}`)
    }
})

test('links to the README land on a heading it has', () => {
  const slugs = new Set([...read('README.md').matchAll(/^#{1,6} (.+)$/gm)].map(m => m[1].toLowerCase().replace(/[^\w\- ]/g, '').replace(/ /g, '-')))
  for (const p of pages) for (const [, id] of p.html.matchAll(/github\.com\/AlimKose\/taskpass#([^"]+)"/g)) assert.ok(slugs.has(id), `${p.file}: #${id}`)
})

test('the structured data parses, names the shipped version and claims no rating', () => {
  for (const p of pages) {
    const data = JSON.parse(one(p, '<script type="application/ld\\+json">([^]*?)</script>'))
    if (p.file !== 'index.html') {
      assert.equal(data['@type'], 'BreadcrumbList')
      assert.equal(data.itemListElement.at(-1).item, p.url)
      continue
    }
    assert.equal(data['@type'], 'SoftwareApplication')
    assert.equal(data.softwareVersion, JSON.parse(read('.claude-plugin/plugin.json')).version)
    assert.ok(!('aggregateRating' in data) && !('review' in data))
  }
})

test('the site loads no script and nothing from another host, and stays small', () => {
  for (const p of pages) {
    assert.doesNotMatch(p.html, /<script(?! type="application\/ld\+json")/)
    assert.doesNotMatch(p.html, /<(?:img|source|link rel="(?:icon|stylesheet)")[^>]*https?:/)
    // the page with its style, icon and drawing {0..40 KB}; the preview image is for other sites only
    assert.ok(['style.css', 'icon.svg', 'row-light.svg', p.file].reduce((n, f) => n + statSync(at(`docs/${f}`)).size, 0) < 40_000)
  }
  assert.doesNotMatch(read('docs/style.css'), /@import|url\(/)
})
