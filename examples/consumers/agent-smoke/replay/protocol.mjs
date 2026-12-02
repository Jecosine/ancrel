import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { digest } from '../../../../tooling/catalog/dist/publish/files.js'
import { compileSchemas } from '../../../../tooling/catalog/dist/schemas.js'
import { readJson, root } from './prepare.mjs'

const catalog = createRequire(join(root, 'tooling/catalog/package.json'))
const { parse } = catalog('yaml')
export const capability = 'fe.status-badge'

export class Gap extends Error {
  constructor(context, reason, evidence, needed, exitCode = 1) {
    const installed = Object.entries(context.versions).map(([name, version]) => name + '@' + version)
    super([
      'Ancrel gap report',
      'Reason: ' + reason,
      'Requested capability or item ID: ' + context.id,
      'Snapshot: ' + context.snapshot,
      'Installed versions: ' + installed.join(', '),
      'Evidence: ' + evidence,
      'Needed from maintainer: ' + needed,
    ].join('\n'))
    this.exitCode = exitCode
  }
}

export async function readContext(directory, id = capability) {
  const { catalogBase, release, packageVersions = {} } = await readJson(join(directory, '.ancrel.json'))
  const lock = parse(await readFile(join(directory, 'pnpm-lock.yaml'), 'utf8'))
  const importer = lock.importers['.']
  const context = { id, release, snapshot: new URL('/v/' + release + '/', catalogBase).href, versions: {} }
  const dependencies = { ...importer.dependencies, ...importer.devDependencies }
  for (const name of Object.keys(dependencies).filter(name => name.startsWith('@ancrel/')).sort()) {
    const locator = dependencies[name].version.split('(')[0]
    const pkg = lock.packages[name + '@' + locator]
    assert.ok(pkg, 'Missing active importer resolution for ' + name)
    const installed = await readJson(join(directory, 'node_modules', name, 'package.json'))
    assert.equal(installed.name, name)
    assert.equal(installed.version, pkg.version, 'Installed tarball differs from lockfile for ' + name)
    context.versions[name] = pkg.version
  }
  for (const [name, version] of Object.entries(context.versions)) {
    if (packageVersions[name] && version !== packageVersions[name]) throw new Gap(context, 'release/lockfile mismatch',
      name + ' lockfile ' + version + ', configured package ' + packageVersions[name], 'Confirm the intended release.', 2)
  }
  return context
}

export function snapshotClient(context, requests) {
  return async function get(path, mime) {
    const url = new URL(path, context.snapshot)
    assert.ok(url.href.startsWith(context.snapshot), 'Discovery escaped the snapshot')
    assert.doesNotMatch(url.pathname, /\.html?$/i)
    requests.push(url.href)
    assert.ok(requests.length <= 6, 'Discovery request budget exceeded')
    console.log('GET', url.href)
    const response = await fetch(url, { redirect: 'error' })
    if (!response.ok) {
      const missing = response.status === 404 && path === 'registry/' + context.id + '.json'
      throw new Gap(context, missing ? 'no matching item' : 'unavailable data',
        'GET ' + url.pathname + ' returned HTTP ' + response.status,
        missing ? 'Publish a matching registry item.' : 'Restore the snapshot resource.')
    }
    assert.equal(response.headers.get('content-type').split(';')[0], mime)
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff')
    return Buffer.from(await response.arrayBuffer())
  }
}

export async function discoverBackend(context, validate) {
  const id = 'be.rsi-studio-template'
  const requests = []
  const get = snapshotClient({ ...context, id }, requests)
  const index = JSON.parse(await get('registry.json', 'application/json'))
  validate('registry-index', index)
  assert.equal(index.release, context.release)
  assert.equal(index.baseUrl, context.snapshot)
  const entry = index.items.find(i => i.id === id)
  assert.equal(entry?.layer, 'backend')
  const bytes = await get(entry.href, 'application/json')
  assert.equal(digest(bytes), entry.sha256)
  const item = JSON.parse(bytes)
  validate('registry-item', item)
  assert.equal(item.id, id)
  assert.equal(item.package.name, entry.package)
  assert.equal(item.package.version, entry.version)
  const locked = JSON.parse(execFileSync('python3', ['-c',
    'import json,sys,tomllib; print(json.dumps(tomllib.load(sys.stdin.buffer)["package"]))',
  ], { input: await readFile(join(root, 'packages/backend/python/uv.lock')), encoding: 'utf8' }))
  assert.deepEqual(locked.filter(pkg => pkg.name === entry.package).map(pkg => pkg.version), [entry.version])
  const raw = await get(item.docs, 'text/markdown')
  assert.ok(raw.toString().includes(context.snapshot + item.api.contractRef))
  const schema = JSON.parse(await get(item.api.contractRef, 'application/schema+json'))
  assert.equal(schema.$id, 'cli-envelope.v1.json')
  assert.deepEqual(requests, ['registry.json', 'registry/' + id + '.json', 'raw/backend/rsi-studio-template.md',
    'schemas/cli-envelope.v1.json'].map(path => context.snapshot + path))
  return { requests, sha256: entry.sha256, version: entry.version }
}

export async function discover(context, validate) {
  const requests = []
  const get = snapshotClient(context, requests)
  const overview = await get('llms.txt', 'text/plain')
  const indexUrl = context.snapshot + 'registry.json'
  assert.ok(overview.toString().includes('(' + indexUrl + ')'))
  const index = JSON.parse(await get(indexUrl, 'application/json'))
  validate('registry-index', index)
  assert.equal(index.release, context.release)
  assert.equal(index.baseUrl, context.snapshot)
  const entry = index.items.find(i => i.id === context.id)
  const bytes = await get(entry?.href ?? 'registry/' + context.id + '.json', 'application/json')
  if (!entry) throw new Gap(context, 'no matching item', 'Item missing from registry.json', 'List the item in the snapshot.')
  const sha256 = digest(bytes)
  if (sha256 !== entry.sha256) throw new Gap(context, 'integrity mismatch',
    'Expected ' + entry.sha256 + ', received ' + sha256, 'Verify the published detail bytes.')
  const item = JSON.parse(bytes)
  validate('registry-item', item)
  assert.equal(item.id, entry.id)
  assert.equal(item.layer, 'frontend')
  assert.equal(item.package.name, entry.package)
  assert.equal(item.package.version, entry.version)
  assert.equal(entry.version, context.versions[entry.package])
  assert.equal(item.api.importPath, '@ancrel/ui')
  assert.equal(item.api.symbol, 'StatusBadge')
  const raw = await get(item.docs, 'text/markdown')
  const example = item.examples.find(e => e.id === 'minimal')
  const code = await get(example.entry, 'text/plain')
  assert.equal(code.toString(), example.code)
  assert.ok(raw.toString().includes(example.code.trimEnd()), 'Projected docs must contain the example')
  assert.match(example.code, /import \{ StatusBadge\b.* from '@ancrel\/ui'/)
  console.log(context.id, 'index SHA-256', entry.sha256, 'download SHA-256', sha256,
    'registry-index and registry-item schemas passed')
  return { requests, sha256, docsDigest: digest(raw), exampleDigest: digest(code) }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const context = await readContext(process.argv[2])
    await discover(context, compileSchemas(pathToFileURL(resolve(process.argv[3]) + '/')))
  } catch (error) {
    if (!(error instanceof Gap)) throw error
    console.error(error.message)
    process.exitCode = error.exitCode
  }
}
