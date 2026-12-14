import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { assemble } from '../src/assemble.js'
import { extractTokenDependencies } from '../src/extract/tokens.js'
import { documentMetadata, documentPages, type ReleaseModel } from '../src/model.js'
import { projectMarkdown } from '../src/project/index.js'
import { fileHashes, mime } from '../src/publish/files.js'
import { checkTables } from '../src/verify/markup.js'
import { archiveNotice, publishDocs, checkRights } from '../src/publish/index.js'
import { serve } from '../src/verify/serve.js'
import { root, status } from './data.js'

const model: ReleaseModel = {
  release: '0.2.0', baseUrl: 'https://example.test/v/0.2.0/', tokens: [], nav: [], items: [], unlistedItems: [], contexts: [], states: {},
}

describe('static release publication', () => {
  const stable = '0.2.0'
  const rc = '0.2.1-rc'
  let dir: string
  let output: string
  let docs: string
  let site: string
  async function prepare(version: string) {
    vi.stubEnv('ANCREL_RELEASE', version)
    const source = join(output, version)
    await mkdir(source)
    await writeFile(join(source, 'model.json'), JSON.stringify({ ...model, release: version }))
    await writeFile(join(source, 'registry.json'), JSON.stringify({ release: version }))
    await writeFile(join(source, 'mime.json'), JSON.stringify(mime))
    await writeFile(join(docs, 'index.html'), 'home ' + version)
    await assemble(dir)
  }
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'ancrel-site-'))
    output = join(dir, '.release')
    site = join(output, 'site')
    docs = join(dir, 'apps/docs/out')
    await mkdir(output)
    await mkdir(docs, { recursive: true })
    await prepare(stable)
  })
  afterEach(async () => {
    vi.unstubAllEnvs()
    await rm(dir, { recursive: true, force: true })
  })

  it('accepts identical retries and promotes or rolls back aliases while retaining both snapshots', async () => {
    const home = join(site, 'v', stable, 'index.html')
    const inode = (await stat(home)).ino
    const original = await fileHashes(site)
    await assemble(dir)
    expect(await fileHashes(site)).toEqual(original)
    await prepare(rc)
    expect(await readFile(join(site, 'registry.json'))).toEqual(await readFile(join(site, 'v', rc, 'registry.json')))
    expect(await readFile(join(site, 'index.html'), 'utf8')).toContain('/v/' + rc + '/')
    const candidate = await fileHashes(join(site, 'v', rc))
    vi.stubEnv('ANCREL_RELEASE', stable)
    await writeFile(join(docs, 'index.html'), 'home ' + stable)
    await assemble(dir)
    const rolledBack = await fileHashes(site)
    for (const [path, hash] of original) expect(rolledBack.get(path)).toBe(hash)
    expect(await fileHashes(join(site, 'v', rc))).toEqual(candidate)
    expect((await stat(home)).ino).toBe(inode)
  })

  it.each(['changed', 'added', 'removed'])('rejects a %s file before changing any published bytes', async change => {
    await prepare(rc)
    const active = await fileHashes(site)
    vi.stubEnv('ANCREL_RELEASE', stable)
    const home = join(docs, 'index.html')
    await writeFile(home, 'home ' + stable)
    if (change === 'changed') await writeFile(home, 'changed')
    if (change === 'added') await writeFile(join(docs, 'new.txt'), 'added')
    if (change === 'removed') await rm(home)
    await expect(assemble(dir)).rejects.toThrow(/immutable snapshot \/v\/0\.2\.0\/: digest mismatch on (index\.html|new\.txt)/)
    expect(await fileHashes(site)).toEqual(active)
    expect((await readdir(output)).sort()).toEqual([stable, rc, 'site'])
  })

  it('serves versioned and alias manifests with short cache lifetimes on GET and HEAD', async () => {
    const server = await serve(site)
    try {
      for (const method of ['HEAD', 'GET']) {
        for (const [path, policy] of [
          ['/v/0.2.0/registry.json', 'public, max-age=300'],
          ['/registry.json', 'public, max-age=300'],
        ]) {
          const response = await fetch(server.baseUrl + path, { method })
          expect(response.status).toBe(200)
          expect(response.headers.get('cache-control')).toBe(policy)
          expect(await response.text()).toBe(method === 'HEAD' ? '' : JSON.stringify({ release: stable }))
        }
      }
    } finally { await server.close() }
  })
})

describe('projected Markdown', () => {
  it.each(['<Callout />', '<Demo id={id} />', '{1 + 1}', 'import thing from "module"', 'export const x = 1'])(
    'rejects %s with the source location', async value => {
      await expect(projectMarkdown(root, 'page.mdx', '# Intro\n\n' + value, model)).rejects.toThrow(/page\.mdx:3:/)
    })
  it('preserves included CRLF and embedded fences, and strips frontmatter', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ancrel-include-'))
    try {
      const contents = 'export const s = "```"\r\n// <Widget />\r\n'
      await writeFile(join(dir, 'example.ts'), contents)
      const result = await projectMarkdown(dir, 'page.mdx', '---\ntitle: Intro\n---\n\n<Include path="example.ts" />', model)
      expect(result.title).toBe('Intro')
      expect(result.body).toContain(contents)
      expect(result.body).not.toContain('title:')
    } finally { await rm(dir, { recursive: true, force: true }) }
  })
})

it('collects public fallback references and rejects undeclared private or unknown public names', () => {
  const index = [{ cssVar: '--ac-sys-size', path: 'sys.size' }]
  const graph = new Map([['sys.size', new Set<string>()]])
  const extract = (css: string) => extractTokenDependencies(css, index, graph).direct
  expect(extract('.a{width:var(--ac-private-size,var(--ac-sys-size));--ac-private-size:0}')).toEqual(['sys.size'])
  for (const layer of ['ref', 'sys', 'comp', 'private']) {
    expect(() => extract('.a{width:var(--ac-' + layer + '-missing)}')).toThrow(/Unknown CSS token/)
  }
})

it('gates pending rights even for unlisted items, and warns in development', () => {
  const item = { id: 'fe.resizable-split', provenance: { mode: 'extracted' as const,
    rights: 'org-internal; approved-by=PENDING; ref=15', origin: 'test', commit: 'fixture', path: 'example', changes: 'fixture' } }
  const snapshot = { ...model, unlistedItems: [item] }
  expect(() => checkRights(snapshot, true)).toThrow(/PENDING.*fe.resizable-split/)
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  try { checkRights(snapshot, false); expect(warn).toHaveBeenCalledWith(expect.stringContaining('PENDING')) }
  finally { warn.mockRestore() }
})

it('keeps multiline public types in one GFM table cell', async () => {
  const modelWithItem: ReleaseModel = { ...model, items: [{
    ...status, schemaVersion: 1, examples: [], tokenDependencies: [],
    package: { ...status.package, version: model.release },
    api: { ...status.api, typeRef: 'api/ui/status-badge/index.d.ts',
      props: [{ name: 'labels', type: 'Partial<{\n  yes: string | number;\n}>', required: false }] },
  }] }
  const { body } = await projectMarkdown(root, 'field.mdx', '<Props item="fe.status-badge" />', modelWithItem)
  expect(body).toContain('| `labels` | `Partial<{ yes: string \\| number; }>` |')
})

it('isolates the historical records while preserving their raw URLs and navigation metadata', async () => {
  const nav = await documentPages(root, [])
  const records = nav.filter(page => /^(adr|rfc)\//.test(page.slug))
  expect(records).toHaveLength(15)
  expect(records.every(page => page.status === 'archived')).toBe(true)
  expect(nav.find(page => page.slug === 'index')?.status).toBe('active')
  expect(documentMetadata('---\nstatus: archived\nsupersededBy: guides/install\n---\n', 'test'))
    .toEqual({ status: 'archived', supersededBy: 'guides/install' })
  expect(() => documentMetadata('---\nstatus: accepted\n---\n', 'test')).toThrow(/status/)
  const dir = await mkdtemp(join(tmpdir(), 'ancrel-archive-'))
  try {
    await writeFile(join(dir, 'old.md'), '# Old design\n\nHistorical example')
    await writeFile(join(dir, 'guide.md'), '# Active guide')
    const docs = new Map<string, string>()
    await publishDocs(dir, { ...model, nav: [
      { source: 'old.md', slug: 'guides/old', raw: 'raw/guides/old.md', status: 'archived' },
      { source: 'guide.md', slug: 'start/guide', raw: 'raw/start/guide.md' },
    ] }, async (path, data) => { docs.set(path, data.toString()) })
    expect(docs.get('raw/guides/old.md')).toBe(archiveNotice + '# Old design\n\nHistorical example\n')
    expect(docs.get('raw/start/guide.md')).toBe('# Active guide\n')
    expect(docs.get('llms.txt')).toContain('llms-archive.txt')
    for (const path of ['llms.txt', 'llms-full.txt']) {
      expect(docs.get(path)).toContain('raw/start/guide.md')
      expect(docs.get(path)).not.toMatch(/old\.md|Historical example|Old design/)
    }
    expect(docs.get('llms-archive.txt')).toContain('raw/guides/old.md')
    expect(docs.get('llms-archive.txt')).not.toContain('guide.md')
  } finally { await rm(dir, { recursive: true, force: true }) }
})

it('validates GFM header, delimiter and body widths without treating fenced samples as tables', () => {
  const header = '| Name | Type |\n| --- | --- |\n'
  checkTables(header + '| x | `A \\| B` |\n| y | a \\| b |\n\n~~~md\n' + header + '| z |\n~~~', 'raw.md')
  for (const source of [header + '| x |', header + '| a | b | c |', header + '| a | `A | B` |',
    '| a | b |\n| --- | --- | --- |\n| x | y |', 'a | b | c\n--- | ---\nx | y']) {
    expect(() => checkTables(source, 'raw.md')).toThrow(/raw\.md:.*column count/)
  }
})
