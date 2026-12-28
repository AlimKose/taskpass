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
      const [article, crumbs] = data['@graph']
      assert.equal(article['@type'], 'TechArticle')
      assert.equal(article.url, p.url)
      assert.equal(article.headline, one(p, '<title>([^<]+)</title>'))
      // the date a reader sees is the one a search engine reads
      assert.equal(article.dateModified, one(p, '<time datetime="([^"]+)">'))
      assert.equal(crumbs['@type'], 'BreadcrumbList')
      assert.equal(crumbs.itemListElement.at(-1).item, p.url)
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
    // the page with its style and icon {0..40 KB}, its pictures in one theme {0..400 KB}; the preview image is for other sites only
    const size = fs => fs.reduce((n, f) => n + statSync(at(`docs/${f}`)).size, 0)
    assert.ok(size(['style.css', 'icon.svg', p.file]) < 40_000, p.file)
    assert.ok(size([...p.html.matchAll(/<img [^>]*src="([^"]+)"/g)].map(m => m[1])) < 400_000, `${p.file}: pictures`)
  }
  assert.doesNotMatch(read('docs/style.css'), /@import|url\(/)
})

test('the pages name the shipped version, and the picture texts show the default numbers', () => {
  const { version } = JSON.parse(read('.claude-plugin/plugin.json'))
  const index = read('docs/index.html')
  assert.ok(index.includes(`Version ${version},`))
  // new pictures belong to each minor version: the caption names the one they were taken of, a patch keeps them
  for (const f of ['README.md', 'docs/index.html']) assert.equal(/taskpass (\d+\.\d+)\.\d+ in VS Code\./.exec(read(f))?.[1], version.replace(/\.\d+$/, ''), f)
  const store = read('src/store.ts')
  const threshold = `${Number(/DEFAULTS: BandSettings = .*threshold: ([\d_]+)/.exec(store)[1].replaceAll('_', '')) / 1000}k`
  const auto = `/${/AUTO_DEFAULTS: AutoChat = .*max: (\d+)/.exec(store)[1]}`
  for (const f of ['README.md', 'docs/index.html', 'docs/context-window-full.html']) assert.match(read(f), new RegExp(`threshold ${threshold}, a box with Auto \\d+${auto}[^\\d]`), f)
})

test('README and site open with the question, then show it, then say how to get and try it, and that Auto is off at first', () => {
  for (const [f, end, shown] of [['README.md', '\n## ', ['https://github.com/user-attachments/assets/', 'Auto is off until you click it']], ['docs/index.html', '<h2', ['Auto is off until you click it', 'handoff-light.webp']]]) {
    const top = read(f).split(end)[0].replace(/\s+/g, ' ')
    const marks = ['Where were we? What happened? What is next?', ...shown, '/plugin marketplace add AlimKose/taskpass /plugin install taskpass@taskpass', 'https://github.com/AlimKose/taskpass-example']
    const places = marks.map(m => top.indexOf(m))
    assert.ok(!places.includes(-1), `${f}: no "${marks[places.indexOf(-1)]}" before the first section`)
    assert.deepEqual(places, [...places].sort((a, b) => a - b), `${f}: order`)
  }
})

test('the film starts only on a click, is small, and stands on the page in words too', () => {
  const index = read('docs/index.html')
  const [tag] = /<video [^>]*>[^]*?<\/video>/.exec(index) ?? []
  assert.ok(tag, 'a film')
  for (const a of ['id="film"', ' controls', ' muted', ' playsinline', 'preload="none"', 'poster="film.webp"', 'src="film.mp4"', 'aria-describedby="film-text"']) assert.ok(tag.includes(a), a)
  assert.doesNotMatch(tag, /autoplay|loop/)
  assert.match(tag, /width="\d+" height="\d+"/)
  // a silent film needs its content in words (WCAG 2.2, 1.2.1)
  assert.match(index, /<p [^>]*id="film-text">[^<]{100,}/)
  // every install clones the repository: film {0..800 KB}, its first picture {0..60 KB}
  assert.ok(statSync(at('docs/film.mp4')).size < 800_000)
  assert.ok(statSync(at('docs/film.webp')).size < 60_000)
  // the first screen leads to it, on the site and in the README
  assert.ok(index.split('<h2')[0].includes('href="#film"'))
  assert.ok(read('README.md').split('\n## ')[0].includes('https://alimkose.github.io/taskpass/#film'))
})

test('the README opens with a film in the player of GitHub, and says in words what it shows', () => {
  // GitHub draws a player only for an uploaded file whose address stands alone in its paragraph
  const [, film, words] = /\n\n(https:\/\/github\.com\/user-attachments\/assets\/[^\s]+)\n\n([^]+?)\n\n/.exec(read('README.md').split('\n## ')[0]) ?? []
  assert.match(film ?? '', /\/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/)
  // a silent film needs its content in words (WCAG 2.2, 1.2.1)
  assert.match(words, /^\*30 seconds, no sound\.[^]{100,}\*$/)
})

test('every picture has a text, a size and a dark twin', () => {
  for (const p of pages)
    for (const [tag] of p.html.matchAll(/<img [^>]*>/g)) {
      assert.match(tag, /alt="[^"]{20,}"/, `${p.file}: ${tag}`)
      assert.match(tag, /width="\d+" height="\d+"/, `${p.file}: ${tag}`)
      const src = /src="([^"]+)-light\.webp"/.exec(tag)?.[1]
      assert.ok(src !== undefined && p.html.includes(`srcset="${src}-dark.webp"`), `${p.file}: ${tag}`)
    }
})

test('every preview image text is the same on all pages', () => {
  assert.equal(new Set(pages.map(p => one(p, '<meta property="og:image:alt" content="([^"]+)">'))).size, 1)
})
