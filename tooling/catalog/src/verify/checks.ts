import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { snapshotContractPath } from '../adapters/backend.js'
import { loadDescriptors } from '../descriptor.js'
import { documentPages, type ReleaseModel } from '../model.js'
import { projectMarkdown } from '../project/index.js'
import { archiveNotice } from '../publish/index.js'
import { digest, files, isMain, mime, releaseVersion } from '../publish/files.js'
import { schemaNames, validateSchema } from '../schemas.js'
import type { Descriptor, RegistryItem } from '../types.js'
import { checkTables, markdownLinks, parseHtml } from './markup.js'
import { repoRoot, serve, siteRoot } from './serve.js'

const jsonMime = 'application/json; charset=utf-8'
const mdMime = 'text/markdown; charset=utf-8'
const txtMime = 'text/plain; charset=utf-8'
const htmlMime = 'text/html; charset=utf-8'
const schemaMime = 'application/schema+json; charset=utf-8'
const utf8 = new TextDecoder('utf-8', { fatal: true })

interface IndexEntry {
  id: string
  href: string
  sha256: string
  version: string
}
interface Context { theme: string; density: string; file: string }

export function checkCatalogMinimums(version: string, descriptors: readonly Pick<Descriptor, 'id' | 'layer'>[]) {
  const ids = new Set(descriptors.map(d => d.id))
  assert.equal(ids.size, descriptors.length, 'Duplicate catalog IDs')
  const frontend = descriptors.filter(d => d.layer === 'frontend').length
  const backend = descriptors.filter(d => d.layer === 'backend').length
  const [major, minor, patch] = version.split(/[-+]/, 1)[0].split('.').map(Number)
  const prerelease = version.split('+', 1)[0].includes('-')
  function atLeast(targetMajor: number, targetMinor: number, targetPatch: number, includePrerelease = false) {
    const order = major - targetMajor || minor - targetMinor || patch - targetPatch
    return order > 0 || (order === 0 && (includePrerelease || !prerelease))
  }
  assert(frontend >= 32, 'Missing Wave 1b frontend descriptors')
  if (atLeast(0, 3, 0, true)) {
    for (const id of ['be.task-runtime', 'be.rsi-kernel', 'be.rsi-studio-template']) {
      assert(ids.has(id), 'Missing Wave 2 backend descriptor: ' + id)
    }
  }
  if (atLeast(0, 4, 0)) {
    assert(backend >= 5, 'Expected at least five public backend items')
    assert(ids.size >= 37, 'Expected at least 37 public items')
    for (const id of ['be.rsi-evolution', 'be.rsi-solver-starter']) {
      assert(ids.has(id), 'Missing published backend descriptor: ' + id)
    }
  }
  if (atLeast(0, 4, 1)) {
    assert(frontend >= 33, 'Expected at least 33 public frontend items')
    assert(ids.size >= 38, 'Expected at least 38 public items')
    assert(ids.has('fe.math'), 'Missing published frontend descriptor: fe.math')
  }
  if (atLeast(0, 4, 3, true)) {
    assert(frontend >= 34, 'Expected at least 34 public frontend items')
    assert(ids.size >= 39, 'Expected at least 39 public items')
    assert(ids.has('fe.nav-tree'), 'Missing published frontend descriptor: fe.nav-tree')
  }
  if (atLeast(0, 4, 4)) {
    assert(frontend >= 36, 'Expected at least 36 public frontend items')
    assert(ids.size >= 41, 'Expected at least 41 public items')
    for (const id of ['fe.bottom-sheet', 'fe.chip-bar']) {
      assert(ids.has(id), 'Missing published frontend descriptor: ' + id)
    }
  }
  if (atLeast(0, 6, 0)) {
    assert(frontend >= 48, 'Expected at least 48 public frontend items')
    assert(ids.size >= 53, 'Expected at least 53 public items')
    for (const id of ['fe.model-picker', 'fe.provider-connection-tester', 'fe.provider-config-form',
      'fe.provider-manager', 'fe.model-role-matrix']) {
      assert(descriptors.some(d => d.layer === 'frontend' && d.id === id), 'Missing published frontend descriptor: ' + id)
    }
  }
  if (atLeast(0, 5, 0)) {
    assert(frontend >= 43, 'Expected at least 43 public frontend items')
    assert(ids.size >= 48, 'Expected at least 48 public items')
    for (const id of ['fe.code-block', 'fe.split-button', 'fe.steps', 'fe.domain-bar', 'fe.page-outline',
      'fe.metadata-strip', 'fe.showcase-stage']) {
      assert(descriptors.some(d => d.layer === 'frontend' && d.id === id), 'Missing published frontend descriptor: ' + id)
    }
  }
  if (atLeast(0, 8, 0)) {
    assert(frontend >= 49, 'Expected at least 49 public frontend items')
    assert(descriptors.some(d => d.layer === 'frontend' && d.id === 'fe.layout'), 'Missing published frontend descriptor: fe.layout')
  }
  if (atLeast(0, 9, 0)) {
    assert(frontend >= 52, 'Expected at least 52 public frontend items')
    assert(ids.size >= 57, 'Expected at least 57 public items')
    for (const id of ['fe.segmented-control', 'fe.choice-group', 'fe.slider']) {
      assert(descriptors.some(d => d.layer === 'frontend' && d.id === id), 'Missing published frontend descriptor: ' + id)
    }
  }
  if (atLeast(0, 10, 0)) {
    assert(backend >= 6, 'Expected at least six public backend items')
    assert(ids.size >= 58, 'Expected at least 58 public items')
    assert(descriptors.some(d => d.layer === 'backend' && d.id === 'be.research-workflow'),
      'Missing published backend descriptor: be.research-workflow')
  }
  if (atLeast(0, 11, 0)) {
    assert(frontend >= 55, 'Expected at least 55 public frontend items')
    assert(ids.size >= 61, 'Expected at least 61 public items')
    for (const id of ['fe.work-dispatch-tree', 'fe.collapsible-split', 'fe.scope-policy-matrix']) {
      assert(descriptors.some(d => d.layer === 'frontend' && d.id === id), 'Missing published frontend descriptor: ' + id)
    }
  }
  if (atLeast(0, 12, 0)) {
    assert(frontend >= 56, 'Expected at least 56 public frontend items')
    assert(ids.size >= 62, 'Expected at least 62 public items')
    assert(descriptors.some(d => d.layer === 'frontend' && d.id === 'fe.region-overlay'),
      'Missing published frontend descriptor: fe.region-overlay')
  }
  if (atLeast(0, 13, 0)) {
    assert(frontend >= 57, 'Expected at least 57 public frontend items')
    assert(ids.size >= 63, 'Expected at least 63 public items')
    assert(descriptors.some(d => d.layer === 'frontend' && d.id === 'fe.flow'),
      'Missing published frontend descriptor: fe.flow')
  }
}

export async function checks(site = siteRoot, root = repoRoot, allowMachineOnly = false) {
  const server = await serve(site)
  try {
    await checkSite(site, root, server.baseUrl, allowMachineOnly)
  } finally {
    await server.close()
  }
}

async function checkSite(site: string, root: string, local: string, allowMachineOnly: boolean) {
  const version = releaseVersion()
  const prefix = '/v/' + version + '/'
  const origin = new URL(process.env.ANCREL_ORIGIN ?? 'https://ancrel.prts.dev').origin
  const base = origin + prefix
  const snapshot = join(site, prefix)
  const paths = await files(snapshot)
  const rawFiles = paths.filter(p => p.startsWith('raw/') && p.endsWith('.md'))
  const checked = new Set<string>()
  for (const method of ['HEAD', 'GET']) {
    for (const [path, policy] of [
      [prefix + 'registry.json', 'public, max-age=300'],
      [prefix + 'diagrams/rsi/01-rsi-architecture-overview.svg', 'public, max-age=31536000, immutable'],
      ['/registry.json', 'public, max-age=300'],
    ]) {
      const response = await fetch(local + path, { method, redirect: 'manual' })
      assert.equal(response.status, 200, method + ' ' + path)
      assert.equal(response.headers.get('cache-control'), policy, method + ' ' + path + ' cache policy')
      await response.body?.cancel()
    }
  }
  async function get(path: string, mime: string) {
    const response = await fetch(local + path, { redirect: 'manual' })
    assert.equal(response.status, 200, path + ' HTTP ' + response.status)
    assert.equal(response.headers.get('content-type'), mime, path + ' MIME mismatch')
    const bytes = Buffer.from(await response.arrayBuffer())
    const text = utf8.decode(bytes)
    checked.add(path)
    return { bytes, text }
  }
  async function machine(path: string, mime: string) {
    const file = await get(prefix + path, mime)
    const alias = await get('/' + path, mime)
    assert(alias.bytes.equals(file.bytes), 'Root alias differs from snapshot: ' + path)
    return file
  }
  const index = JSON.parse((await machine('registry.json', jsonMime)).text)
  validateSchema('registry-index', index)
  assert.equal(index.baseUrl, base)
  assert.equal(index.release, version)
  const items: IndexEntry[] = index.items
  const allDescriptors = await loadDescriptors(root)
  const descriptors = allDescriptors.filter(d => !d.unlisted)
  const ids = descriptors.map(d => d.id).sort()
  assert.deepEqual(items.map(i => i.id), ids, 'Registry IDs differ from the published catalog')
  checkCatalogMinimums(version, descriptors)
  assert.deepEqual(paths.filter(p => p.startsWith('registry/')), ids.map(id => 'registry/' + id + '.json'))
  const itemDocs: string[] = []
  const pageLinks = new Map<string, string[]>()
  for (const entry of items) {
    assert.equal(entry.href, 'registry/' + entry.id + '.json')
    const file = await get(prefix + entry.href, jsonMime)
    assert.equal(digest(file.bytes), entry.sha256, 'SHA-256 mismatch: ' + entry.href)
    assert.equal(digest((await get('/' + entry.href, jsonMime)).bytes), entry.sha256, 'Root SHA-256 mismatch: ' + entry.href)
    const item: RegistryItem = JSON.parse(file.text)
    validateSchema('registry-item', item, entry.href)
    assert.equal(item.id, entry.id)
    assert(!(item.provenance.mode === 'extracted' && item.provenance.rights.includes('PENDING')), 'Pending rights: ' + item.id)
    assert(!item.unlisted && item.id !== 'be.example-queue', 'Unlisted item: ' + item.id)
    assert.equal(item.package.version, entry.version)
    assert.equal(item.docs, 'raw/' + item.layer + '/' + item.id.slice(3) + '.md')
    itemDocs.push(item.docs)
    const targets = [item.docs, entry.href]
    if (item.layer === 'backend') {
      const contract = snapshotContractPath(item.api.contractRef)
      const key = /^schemas\/[^/]+\.json$/.test(contract) ? 'schemas/*.json' : extname(contract)
      assert(Object.hasOwn(mime, key), 'Unknown contract MIME: ' + contract)
      await get(prefix + contract, mime[key as keyof typeof mime])
      targets.push(contract)
      const sourcePaths = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard',
        '--', 'examples/' + item.id + '/'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean)
      for (const path of sourcePaths) {
        assert((await readFile(join(snapshot, path))).equals(await readFile(join(root, path))), 'Published example differs: ' + path)
      }
      for (const example of item.examples) {
        const type = mime[extname(example.entry) as keyof typeof mime]
        assert.equal((await get(prefix + example.entry, type)).text, example.code)
      }
    }
    pageLinks.set('docs/' + item.layer + '/' + item.id.slice(3) + '/index.html', targets)
  }
  assert.deepEqual(rawFiles.filter(p => /^raw\/(?:frontend|backend)\//.test(p)), itemDocs.sort())
  for (const path of ['registry/fe.nonexistent.json', 'registry/be.example-queue.json', 'raw/backend/example-queue.md', 'docs/backend/example-queue/', 'playground/be.example-queue/']) {
    for (const route of ['/', prefix]) {
      const response = await fetch(local + route + path, { method: 'HEAD' })
      assert.equal(response.status, 404, route + path)
    }
  }

  const home = existsSync(join(snapshot, 'index.html')) ? (await get(prefix, htmlMime)).text : ''
  assert(home || allowMachineOnly, 'Missing documentation snapshot home page')
  // These authored links target later milestones. Only the identified M0 export may omit them.
  const stub = !home || home.includes('The documentation site is scheduled for milestone M3.')
  if (!stub) {
    for (const { layer, id } of descriptors) {
      assert(paths.includes('docs/' + layer + '/' + id.slice(3) + '/index.html'), 'Missing reference page: ' + id)
      if (layer === 'frontend') assert(paths.includes('playground/' + id + '/index.html'), 'Missing playground: ' + id)
    }
  }
  const planned = new Set(['docs/catalog/', 'tokens/', 'playground/fe.button/', 'showcase/build-log/'])
  async function link(href: string, source: string, discovery = false) {
    const url = new URL(href, origin + source)
    if (discovery) assert(href.startsWith(base), source + ' requires an absolute snapshot URL: ' + href)
    if (url.origin !== origin) return
    assert(url.pathname.startsWith(prefix), source + ' cross-version link: ' + href)
    const path = url.pathname
    if (checked.has(path)) return
    if (stub && !discovery && planned.has(path.slice(prefix.length))) return
    const response = await fetch(local + path, { method: 'HEAD', redirect: 'manual' })
    assert.equal(response.status, 200, source + ' links to ' + path + ' (HTTP ' + response.status + ')')
    checked.add(path)
  }
  const model: ReleaseModel = JSON.parse((await machine('model.json', jsonMime)).text)
  assert.equal(model.release, version)
  assert.equal(model.baseUrl, base)
  const nav = await documentPages(root, allDescriptors)
  assert.deepEqual(model.nav, nav, 'Document metadata differs from source frontmatter')
  assert.deepEqual(rawFiles, nav.map(page => page.raw).sort(), 'Raw document set differs from navigation')
  const listing = (await machine('llms.txt', txtMime)).text
  const archive = (await machine('llms-archive.txt', txtMime)).text
  const urls = markdownLinks(listing, 'llms.txt')
  const archivedUrls = markdownLinks(archive, 'llms-archive.txt')
  for (const href of urls) await link(href, prefix + 'llms.txt', true)
  for (const href of archivedUrls) await link(href, prefix + 'llms-archive.txt', true)
  const active = nav.filter(page => page.status !== 'archived')
  const archived = nav.filter(page => page.status === 'archived')
  assert.deepEqual(urls.filter(url => url.startsWith(base + 'raw/')).sort(), active.map(p => base + p.raw).sort(),
    'llms.txt must list exactly the active documents')
  assert.deepEqual(urls.filter(url => url === base + 'llms-archive.txt'), [base + 'llms-archive.txt'])
  assert.deepEqual(archivedUrls.sort(), archived.map(p => base + p.raw).sort(), 'Incorrect archive index')

  const chapters: string[] = []
  const volumes = new Map<string, string[]>()
  for (const page of nav) {
    const path = page.raw
    const file = await get(prefix + path, mdMime)
    const raw = file.text
    checkTables(raw, path)
    for (const href of markdownLinks(raw, path, true)) await link(href, prefix + path)
    assert((await get('/' + path, mdMime)).bytes.equals(file.bytes), 'Root raw alias mismatch: ' + path)
    const { title, body } = await projectMarkdown(root, page.source, await readFile(join(root, page.source), 'utf8'), model)
    if (page.status === 'archived') {
      assert(raw === archiveNotice + body, 'Incorrect archived projection: ' + path)
      continue
    }
    assert(raw === body, 'Incorrect active projection: ' + path)
    const chapter = '# ' + title + '\n\nSource: ' + base + path + '\nRelease: ' + version + '\n\n' + raw
    chapters.push(chapter)
    const layer = /^(frontend|backend)\//.exec(page.slug)?.[1] ?? 'start'
    if (!volumes.has(layer)) volumes.set(layer, [])
    volumes.get(layer)!.push(chapter)
  }
  const full = (await machine('llms-full.txt', txtMime)).text
  checkTables(full, 'llms-full.txt')
  const volumePaths = paths.filter(path => /^llms-full\..+\.txt$/.test(path))
  if (volumePaths.length) {
    assert.deepEqual(volumePaths, [...volumes.keys()].map(layer => 'llms-full.' + layer + '.txt').sort())
    const index = [...volumes.keys()].map(layer => '- [' + layer + '](' + base + 'llms-full.' + layer + '.txt)')
    assert.equal(full, '# Ancrel documentation · ' + version + '\n\n' + index.join('\n') + '\n', 'Unexpected llms-full index')
    for (const [layer, content] of volumes) {
      const path = 'llms-full.' + layer + '.txt'
      const volume = (await machine(path, txtMime)).text
      checkTables(volume, path)
      assert(volume === content.join('\n'), 'Expected exactly the active chapters in ' + path)
    }
  } else {
    assert(full === chapters.join('\n'), 'Expected exactly the active chapters in llms-full.txt')
  }

  const manifest = JSON.parse((await machine('tokens/index.json', jsonMime)).text)
  assert.equal(manifest.version, items.find(i => i.id === 'fe.tokens')?.version)
  assert.equal(manifest.default, 'dark/comfortable')
  assert.deepEqual([...manifest.axes.theme].sort(), ['dark', 'light'])
  assert.deepEqual([...manifest.axes.density].sort(), ['comfortable', 'compact', 'spacious'])
  assert.deepEqual([...manifest.axes.appearance].sort(), ['crisp', 'soft'])
  assert.deepEqual([...manifest.axes.accent].sort(), ['amber', 'indigo', 'mono', 'rose', 'teal'])
  const contexts: Context[] = manifest.contexts
  assert.deepEqual(contexts.map(c => c.theme + '/' + c.density).sort(),
    ['dark/comfortable', 'dark/compact', 'dark/spacious', 'light/comfortable', 'light/compact', 'light/spacious'])
  const defaults = await machine('tokens.json', jsonMime)
  validateSchema('dtcg-profile', JSON.parse(defaults.text), 'tokens.json')
  for (const context of contexts) {
    assert.equal(context.file, context.theme + '/' + context.density + '.json')
    const path = 'tokens/' + context.file
    const document = await machine(path, jsonMime)
    validateSchema('dtcg-profile', JSON.parse(document.text), path)
    if (context.file === manifest.default + '.json') assert(defaults.bytes.equals(document.bytes), 'Default token alias differs')
  }
  for (const name of schemaNames) {
    const path = 'schemas/' + name + '.v1.json'
    const schema = await machine(path, schemaMime)
    assert(schema.bytes.equals(await readFile(join(root, path))), 'Published schema differs: ' + path)
  }
  await machine('skills/ancrel/SKILL.md', mdMime)
  await machine('mime.json', jsonMime)

  // Example fixtures contain unbuilt HTML entrypoints for their own dev servers.
  const pages = paths.filter(p => p.endsWith('.html') && !p.startsWith('examples/')).map(path => prefix + path)
  if (home) {
    pages.push('/index.html')
    for (const path of paths.filter(p => p.startsWith('docs/') && p.endsWith('.html'))) pages.push('/' + path)
  }
  for (const path of pages) {
    const page = path.replace(/(?:^|(?<=\/))index\.html$/, '')
    const document = parseHtml((await get(page, htmlMime)).text)
    const baseHref = document.querySelector('base[href]')?.getAttribute('href')
    const pageUrl = new URL(baseHref ?? '', origin + page)
    const anchors = new Set(Array.from(document.querySelectorAll('a[href]'), anchor =>
      new URL(anchor.getAttribute('href')!, pageUrl).href))
    if (!path.startsWith(prefix)) {
      assert(anchors.has(base + page.slice(1)), 'Missing versioned redirect link: ' + page)
    } else {
      for (const target of pageLinks.get(path.slice(prefix.length)) ?? []) {
        assert(anchors.has(base + target), page + ' missing link to ' + target)
      }
    }
    for (const element of document.querySelectorAll('[href], [src]')) {
      for (const attr of ['href', 'src']) {
        const href = element.getAttribute(attr)
        if (href?.startsWith('#') && href.length > 1) {
          assert(document.getElementById(decodeURIComponent(href.slice(1))), page + ' missing fragment ' + href)
        }
        if (href !== null) await link(new URL(href, pageUrl).href, page)
      }
    }
  }
  // Check the machine manifest last so a corrupt payload gets its most specific error first.
  const release = JSON.parse((await get(prefix + 'release.json', jsonMime)).text)
  assert.equal(release.release, version)
  assert.equal(release.builtAt, null)
  assert.match(release.sourceSha, /^[a-f0-9]{40}$/)
  const listed = new Set<string>()
  for (const entry of release.files) {
    assert(paths.includes(entry.path) && !listed.has(entry.path), 'Invalid release manifest path: ' + entry.path)
    listed.add(entry.path)
    const data = await readFile(join(snapshot, entry.path))
    assert.equal(data.length, entry.bytes, 'Manifest byte count: ' + entry.path)
    assert.equal(digest(data), entry.sha256, 'Manifest SHA-256 mismatch: ' + entry.path)
  }
  for (const path of paths.filter(p => /^(?:raw|api|schemas|registry|examples|skills)\//.test(p) ||
    /^(?:model|mime|registry|tokens)\.json$|^tokens\/.*\.json$|^llms.*\.txt$/.test(p))) {
    assert(listed.has(path), 'Missing release manifest entry: ' + path)
  }
}

if (isMain(import.meta.url)) await checks()
