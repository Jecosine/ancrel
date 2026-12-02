import { execFileSync } from 'node:child_process'
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { snapshotContractPath } from '../src/adapters/backend.js'
import { buildReleaseModel } from '../src/model.js'
import { digest, releaseVersion } from '../src/publish/files.js'
import { publish } from '../src/publish/index.js'
import { serve } from '../src/verify/serve.js'
import { root } from './data.js'

let repo: string
const version = releaseVersion()
const jsonFile = async (file: string) => JSON.parse(await readFile(file, 'utf8'))
async function put(path: string, data: string | object) {
  const file = join(repo, path)
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, typeof data === 'string' ? data : JSON.stringify(data))
}

beforeAll(async () => {
  const temp = join(root, '.turbo')
  await mkdir(temp, { recursive: true })
  repo = await mkdtemp(join(temp, 'backend-contract-'))
  const git = (...args: string[]) => execFileSync('git', args, { cwd: repo })
  git('init', '-q')
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'fixture', '--allow-empty')
  for (const path of ['packages/frontend/tokens/dist', 'packages/frontend/tokens/package.json',
    'schemas', 'skills/ancrel/SKILL.md']) {
    await cp(join(root, path), join(repo, path), { recursive: true })
  }
  await put('content/backend/hidden.mdx', '# Private draft')
  for (const [slug, kind] of [['sample-service', 'service-template'], ['sample-sdk', 'library']]) {
    const id = 'be.' + slug
    const entry = 'examples/' + id + '/demo.py'
    const docs = 'content/backend/' + slug + '.mdx'
    await put(docs, '# ' + slug)
    await put(entry, 'print("sample")\n')
    await put('catalog/items/' + id + '.json', { id, kind, layer: 'backend', language: 'python',
      owner: 'sample', summary: 'Sample native export.', stability: 'experimental', docs,
      package: { name: slug, ecosystem: 'pypi' }, provenance: { mode: 'original', origin: 'ancrel' },
      constraints: ['Single host.'], antiPatterns: ['Sharing local storage across hosts.'],
      examples: [{ id: 'demo', entry, fixture: dirname(entry), command: 'python demo.py' }] })
    await put('packages/backend/python/' + slug + '/ancrel.export.json', { id, ecosystem: 'pypi',
      language: 'python', name: slug, version: '0.3.0', entrypoint: slug.replace('-', '_'),
      contractRef: '/schemas/rsi-task.v1.json', testCommand: 'uv run pytest' })
  }
})
afterAll(async () => { if (repo) await rm(repo, { recursive: true, force: true }) })

it('publishes both native branches with versioned contracts, discovery links and byte hashes', async () => {
  await publish(repo, true)
  const snapshot = join(repo, '.release', version)
  const index = await jsonFile(join(snapshot, 'registry.json'))
  expect(index.items.map((i: { kind: string }) => i.kind)).toEqual(['library', 'service-template'])
  const listing = await readFile(join(snapshot, 'llms.txt'), 'utf8')
  expect(listing).not.toContain('hidden')
  const server = await serve(snapshot)
  try {
    for (const entry of index.items) {
      const bytes = await readFile(join(snapshot, entry.href))
      expect(digest(bytes)).toBe(entry.sha256)
      const item = JSON.parse(bytes.toString('utf8'))
      expect(item.api.contractRef).toBe('schemas/rsi-task.v1.json')
      expect(listing).toContain(index.baseUrl + item.docs)
      for (const [file, mime] of [[item.api.contractRef, 'application/schema+json'], [item.examples[0].entry, 'text/plain']]) {
        const response = await fetch(server.baseUrl + '/' + file)
        expect(response.status).toBe(200)
        expect(response.headers.get('content-type')).toBe(mime + '; charset=utf-8')
        expect(await response.text()).toBe(await readFile(join(repo, file), 'utf8'))
      }
    }
  } finally { await server.close() }
})

it('rejects conflicting native and descriptor visibility', async () => {
  const path = 'packages/backend/python/sample-sdk/ancrel.export.json'
  const artifact = await jsonFile(join(repo, path))
  await put(path, { ...artifact, unlisted: true })
  try {
    await expect(buildReleaseModel({ root: repo, release: version, origin: 'https://catalog.example' }))
      .rejects.toThrow(/visibility does not match descriptor/)
  } finally { await put(path, artifact) }
})

it('resolves snapshot shorthands and rejects ambiguous or external reference paths', () => {
  expect(snapshotContractPath('./examples/be.sample/demo.yaml')).toBe('examples/be.sample/demo.yaml')
  for (const ref of ['raw/backend/sample.md', '/raw/backend/sample.md', '/schemas/rsi-eval.v1.json',
    'examples/be.sample/demo.yaml']) expect(snapshotContractPath(ref)).toBe(ref.replace(/^\//, ''))
  for (const ref of ['/etc/passwd', '//example.test/x', '../x', 'raw/../x', 'raw/%2e%2e/x', 'raw\\x',
    'https://example.test', 'C:/x', 'raw//x', 'schemas/x#fragment', 'raw/x?download=1']) {
    expect(() => snapshotContractPath(ref)).toThrow(/contractRef/)
  }
})
