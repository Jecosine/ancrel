import { aliases, archivedVersions } from '../src/aliases.ts'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { after, before, test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { resolveReleaseVersion } from '../../../tooling/catalog/release.mjs'
import { serve, siteRoot } from '../../../tooling/catalog/dist/verify/serve.js'
import worker, { prefersMarkdown } from '../src/worker.ts'

const version = '/v/' + resolveReleaseVersion()
const immutable = 'public, max-age=31536000, immutable'
const latest = 'public, max-age=300'
const origin = 'https://docs.example.test'
let server: Awaited<ReturnType<typeof serve>>
const reads: string[] = []

before(async () => { server = await serve() })
after(async () => { await server?.close() })
const env = { ASSETS: {
  async fetch(request: Request) {
    const url = new URL(request.url)
    reads.push(url.pathname)
    const asset = await fetch(server.baseUrl + url.pathname + url.search, { method: request.method })
    // The binding may supply generic MIME and its own Vary header.
    return new Response(asset.body, { status: asset.status, headers: { 'Content-Type': 'application/octet-stream', Vary: 'Accept-Encoding' } })
  },
} }
function get(path: string, accept = '*/*', method = 'GET', userAgent = 'test') {
  const headers = new Headers({ 'User-Agent': userAgent })
  if (accept) headers.set('Accept', accept)
  return worker.fetch(new Request(origin + path, { method, headers }), env)
}

test('redirects only the two archived template reports to their matching tags', async () => {
  const report = '/research/experiments/prompt-studio-l2-blind-test.md'
  for (const tag of ['0.4.3', '0.4.4']) {
    for (const method of ['GET', 'HEAD']) {
      const response = await get('/v/' + tag + report, 'text/markdown', method)
      assert.equal(response.status, 302)
      assert.equal(response.headers.get('Location'), 'https://github.com/Jecosine/ancrel/blob/v' + tag + report)
      assert.equal(response.headers.get('Cache-Control'), latest)
      assert.equal(response.body, null)
    }
  }
  for (const path of [report, version + report, '/v/0.4.2' + report, '/v/0.4.4' + report + '/']) {
    const response = await get(path)
    assert.equal(response.headers.has('Location'), false, path)
    await response.body?.cancel()
  }
})

test('honors UTF-8 parameters and valid weights on matching media ranges', () => {
  for (const header of ['text/markdown;q=0',
    'text/html;q=0.9, text/markdown;q=0.5', 'text/markdown;q=1.001', 'text/markdown;q=0.9999',
    'text/markdown;q=invalid', 'text/markdown; charset=ascii', 'text/markdown, text/markdown;charset=utf-8;q=0',
    'text/plain; note="x, text/markdown, y"']) assert.equal(prefersMarkdown(header), false, header)
  for (const header of ['TEXT/MARKDOWN;Charset="UTF-8";Q=0.750, text/html;q=0.75',
    'text/html;q=1, text/html;charset=utf-8;q=0, text/markdown;q=0.1']) assert.equal(prefersMarkdown(header), true, header)
})

test('every alias and snapshot doc serves its exact Markdown bytes and declares its versioned twin in HTML', async () => {
  const model: { nav: { slug: string; raw: string }[] } = JSON.parse(await readFile(siteRoot + '/model.json', 'utf8'))
  for (const { slug, raw } of model.nav) {
    const path = slug === 'index' ? '/' : '/docs/' + slug + '/'
    for (const prefix of ['', version]) {
      const response = await get(prefix + path, 'text/markdown')
      assert.equal(response.status, 200, path)
      assert.equal(response.headers.get('Content-Type'), 'text/markdown; charset=utf-8')
      assert.equal(response.headers.get('Cache-Control'), latest)
      assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff')
      assert.equal(response.headers.get('X-Ancrel-Served-As'), 'markdown')
      assert.equal(response.headers.get('Link'), '<' + version + path + '>; rel="canonical"')
      assert.equal(response.headers.get('Vary'), 'Accept-Encoding, Accept')
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), await readFile(siteRoot + prefix + '/' + raw))
      const head = (await readFile(siteRoot + prefix + path + 'index.html', 'utf8')).split('</head>', 1)[0]
      assert.ok(head.includes('<link rel="alternate" type="text/markdown" href="' + version + '/' + raw + '"'), path)
    }
  }
  assert.deepEqual(reads.filter(path => path.endsWith('/model.json')), ['/model.json'])
  assert.equal(reads.filter(path => path === '/mime.json').length, 1)
})

test('HTML, wildcard and lower-weight Markdown requests keep HTML and advertise the alternate', async () => {
  for (const [prefix, slug] of [['', 'backend/rsi-studio-template'], [version, 'guides/rsi-architecture']]) {
    for (const accept of ['text/html,application/xhtml+xml,*/*;q=0.8', 'text/html;q=0.9,text/markdown;q=0.5', '*/*']) {
      const path = prefix + '/docs/' + slug + '/'
      const response = await get(path, accept, 'GET', 'curl/8.7.1')
      assert.equal(response.status, 200)
      assert.equal(response.headers.get('Content-Type'), 'text/html; charset=utf-8')
      assert.equal(response.headers.get('Cache-Control'), latest)
      assert.equal(response.headers.get('Vary'), 'Accept-Encoding, Accept')
      assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff')
      assert.equal(response.headers.get('Link'), '<' + prefix + '/raw/' + slug + '.md>; rel="alternate"; type="text/markdown"')
      assert.equal(await response.text(), await readFile(siteRoot + path + 'index.html', 'utf8'))
    }
  }
})

test('versioned pages expire after five minutes and versioned graphics and chunks stay immutable', async () => {
  for (const path of ['/', '/docs/guides/rsi-architecture/', '/docs/frontend/math/', '/docs/recipes/anchored-side-chat/']) {
    for (const accept of ['text/html', 'text/markdown']) {
      const response = await get(version + path, accept)
      assert.equal(response.status, 200)
      assert.equal(response.headers.get('Cache-Control'), latest)
      assert.equal(response.headers.get('Vary'), 'Accept-Encoding, Accept')
      assert.ok(response.headers.get('Content-Type')?.startsWith(accept))
    }
  }
  const chunks = '/_next/static/chunks/'
  const chunk = (await readdir(siteRoot + version + chunks)).find(file => file.endsWith('.js'))
  assert.ok(chunk)
  const media = '/_next/static/media/'
  const fonts = (await readdir(siteRoot + version + media)).filter(file => file.includes('KaTeX'))
  assert.ok(fonts.some(file => file.endsWith('.woff2')))
  for (const path of ['/diagrams/rsi/01-rsi-architecture-overview.svg', chunks + chunk, ...fonts.map(file => media + file)]) {
    const response = await get(version + path)
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('Cache-Control'), immutable)
    if (path.startsWith(media)) assert.equal(response.headers.get('Content-Type'), 'font/' + path.split('.').at(-1))
    await response.body?.cancel()
  }
})

test('selects each representation using its most specific Accept range', async () => {
  const path = '/docs/guides/rsi-architecture/'
  const html = await readFile(siteRoot + path + 'index.html')
  const markdown = await readFile(siteRoot + '/raw/guides/rsi-architecture.md')
  const cases = [
    ['text/markdown;q=0.2, text/*;q=0.8', 'html'],
    ['text/markdown;q=0.2, */*;q=0.8', 'html'],
    ['text/markdown;q=0.001, */*', 'html'],
    ['text/html;q=0, text/*;q=1', 'markdown'],
    ['text/html;q=0, */*;q=1', 'markdown'],
    ['text/markdown, */*', 'markdown'],
    ['*/*', 'html'],
    ['text/*', 'html'],
    ['text/html, text/markdown', 'html'],
    ['', 'html'],
    ['text/markdown', 'markdown'],
    ['text/markdown;q=0.5, text/*;q=0.1, */*', 'markdown'],
    ['text/markdown;q=0.9, text/markdown;q=0.1, text/html;q=0.8', 'markdown'],
    ['text/markdown;q=0.1, text/markdown;q=0.9, text/html;q=0.8', 'markdown'],
  ] as const
  for (const [accept, type] of cases) {
    const response = await get(path, accept, 'GET', 'curl/8.7.1')
    assert.equal(response.status, 200, accept)
    assert.equal(response.headers.get('Content-Type'), 'text/' + type + '; charset=utf-8', accept)
    assert.equal(response.headers.get('Vary'), 'Accept-Encoding, Accept')
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), type === 'html' ? html : markdown, accept)
  }
})

test('HEAD has the same representation headers as GET and no body', async () => {
  for (const accept of ['text/markdown', 'text/html']) {
    const head = await get(version + '/', accept, 'HEAD')
    const body = await get(version + '/', accept)
    assert.equal(head.status, 200)
    assert.deepEqual([...head.headers], [...body.headers])
    assert.equal(await head.text(), '')
    await body.body?.cancel()
  }
})

test('negotiates slashless and index.html page URLs', async () => {
  for (const path of ['/docs/frontend/button', '/docs/frontend/button/index.html']) {
    const response = await get(path, 'text/markdown')
    assert.equal(response.status, 200)
    assert.equal(await response.text(), await readFile(siteRoot + '/raw/frontend/button.md', 'utf8'))
  }
})

test('reads independent version manifests and uses their declared raw paths', async () => {
  const loaded: string[] = []
  const assets = { async fetch(request: Request) {
    const path = new URL(request.url).pathname
    loaded.push(path)
    if (path === '/mime.json') return Response.json({ '.md': 'text/markdown; charset=utf-8' })
    if (path === '/v/0.2.0/model.json') return Response.json({ release: '0.2.0', nav: [{ slug: 'guides/intro', raw: 'raw/intro-en.md' }] })
    if (path === '/v/0.2.0/raw/intro-en.md') return new Response('# Intro')
    return new Response(null, { status: 404 })
  } }
  for (let i = 0; i < 2; i++) {
    const response = await worker.fetch(new Request(origin + '/v/0.2.0/docs/guides/intro/', { headers: { Accept: 'text/markdown' } }), { ASSETS: assets })
    assert.equal(response.status, 200)
    assert.equal(await response.text(), '# Intro')
  }
  assert.deepEqual(loaded, ['/v/0.2.0/model.json', '/v/0.2.0/raw/intro-en.md', '/mime.json', '/v/0.2.0/raw/intro-en.md'])
})

test('direct release assets use the published MIME table and cache policy', async () => {
  for (const [path, type] of [
    ['/raw/backend/rsi-studio-template.md', 'text/markdown; charset=utf-8'],
    [version + '/schemas/cli-envelope.v1.json', 'application/schema+json; charset=utf-8'],
    [version + '/registry.json', 'application/json; charset=utf-8'],
    [version + '/raw/backend/rsi-studio-template.md', 'text/markdown; charset=utf-8'],
    ['/registry.json', 'application/json; charset=utf-8'], ['/llms.txt', 'text/plain; charset=utf-8'],
    ...['be.task-runtime/demo.py', 'fe.button/App.tsx', 'be.rsi-studio-template/walkthrough.sh',
      'be.rsi-studio-template/console/vite.config.ts'].map(name => [version + '/examples/' + name, 'text/plain; charset=utf-8']),
  ]) {
    const response = await get(path, 'text/markdown')
    assert.equal(response.status, 200, path)
    assert.equal(response.headers.get('Content-Type'), type)
    assert.equal(response.headers.get('Cache-Control'), path.startsWith('/v/') && type === 'text/plain; charset=utf-8' ? immutable : latest)
    assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff')
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), await readFile(siteRoot + path))
  }
})

test('raw RSI image links resolve to the approved SVGs for both release and alias requests', async () => {
  const raw = await (await get('/docs/guides/rsi-architecture/', 'text/markdown')).text()
  const links = [...raw.matchAll(/!\[图 [123]：[^\]]+\]\(([^)]+)\)/g)]
  assert.equal(links.length, 3)
  for (const [, href] of links) {
    const path = new URL(href).pathname
    assert.ok(path.startsWith(version + '/diagrams/rsi/'))
    const local = path.slice(version.length)
    const approved = await readFile(new URL('../../../research' + local, import.meta.url))
    for (const prefix of ['', version]) {
      const response = await get(prefix + local)
      assert.equal(response.status, 200)
      assert.equal(response.headers.get('Content-Type'), 'image/svg+xml')
      assert.equal(response.headers.get('Cache-Control'), prefix ? immutable : latest)
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), approved)
    }
  }
})

test('the public catalog redirect retains the original query and fragment', async () => {
  const response = await get('/docs/catalog/?layer=backend', 'text/markdown')
  assert.equal(response.status, 200)
  const html = await response.text()
  const script = /<script>(.*?)<\/script>/.exec(html)![1]
  let target
  runInNewContext(script, { window: { location: { replace: (url: string) => { target = url }, search: '?layer=backend', hash: '#results' } } })
  assert.equal(target, version + '/docs/catalog/?layer=backend#results')
})

test('serves YAML sources with the MIME type defined by the release', async () => {
  const mime = await readFile(siteRoot + '/mime.json', 'utf8')
  const assets = { async fetch(request: Request) {
    return new Response(new URL(request.url).pathname === '/mime.json' ? mime : 'name: sample')
  } }
  for (const ext of ['.yaml', '.yml']) {
    const response = await worker.fetch(new Request(origin + version + '/examples/sample' + ext), { ASSETS: assets })
    assert.equal(response.headers.get('Content-Type'), 'text/plain; charset=utf-8')
    assert.equal(await response.text(), 'name: sample')
  }
})

test('rejects unsupported verbs, unlisted fixtures, missing versions and unsafe paths', async () => {
  const response = await get('/', '*/*', 'POST')
  assert.equal(response.status, 405)
  assert.equal(response.headers.get('Allow'), 'GET, HEAD')
  for (const path of ['/registry/be.example-queue.json', version + '/docs/backend/example-queue/',
    '/v/9.9.9/docs/backend/rsi-kernel/', '/docs/%2e%2e%2fregistry.json', '/docs/%5Cindex.html', '/docs/%00', '/docs/%ZZ']) {
    assert.equal((await get(path, 'text/markdown')).status, 404, path)
  }
})

test('serves aliased Next payloads without redirecting or crossing release boundaries', async () => {
  const path = version + '/docs/catalog/__next._index.txt'
  const target = version + '/__next._index.txt'
  aliases.set(path, target)
  try {
    const response = await get(path + '?_rsc=abc')
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('Content-Type'), 'text/plain; charset=utf-8')
    assert.equal(response.headers.get('Cache-Control'), immutable)
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), await readFile(siteRoot + target))
    assert.equal(reads.at(-1), target)
    const head = await get(path, '*/*', 'HEAD')
    assert.equal(head.status, 200)
    assert.equal(head.body, null)
    assert.equal((await get('/v/9.9.9/docs/catalog/__next._index.txt')).status, 404)
  } finally {
    aliases.delete(path)
  }
})

test('redirects archived releases to their GitHub release tags while preserving report redirects and 404s', async () => {
  archivedVersions.add('0.4.3')
  archivedVersions.add('0.10.0')
  try {
    for (const tag of ['0.4.3', '0.10.0']) {
      for (const path of ['/v/' + tag + '/', '/v/' + tag + '/docs/frontend/button/']) {
        for (const method of ['GET', 'HEAD']) {
          const response = await get(path, 'text/html', method)
          assert.equal(response.status, 302, path)
          assert.equal(response.headers.get('Location'), 'https://github.com/Jecosine/ancrel/releases/tag/v' + tag)
          assert.equal(response.headers.get('Cache-Control'), latest)
          assert.equal(response.body, null)
        }
      }
    }
    const report = await get('/v/0.4.3/research/experiments/prompt-studio-l2-blind-test.md', 'text/markdown')
    assert.equal(report.status, 302)
    assert.equal(report.headers.get('Location'), 'https://github.com/Jecosine/ancrel/blob/v0.4.3/research/experiments/prompt-studio-l2-blind-test.md')
    assert.equal((await get('/v/9.9.9/docs/backend/rsi-kernel/')).status, 404)
  } finally {
    archivedVersions.delete('0.4.3')
    archivedVersions.delete('0.10.0')
  }
})
