import { createHash, randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { CliError, fail, versionPattern } from './contract.js'
import type { CliDiagnostic, CliSourceInfo } from './contract.js'

export interface Item {
  id: string
  package: string
  version?: string
  kind: string
  layer: string
  status: string
  summary: string
  exportPath: string
  tags: string[]
  sha256: string
}
export interface Token {
  id: string
  cssVar: string
  category: string
  type: string
  values: Record<string, string>
}
export interface Catalog {
  release: string
  items: Item[]
  packages: Record<string, { version?: string; exports: string[] }>
}
interface Options {
  release: string
  dir?: string
  origin?: string
  cache: string
  offline: boolean
  item?: string
  checkPackages?: boolean
}
type Hashes = Record<string, string>
type Reader = (key: string) => Promise<Buffer>
const api = 'api/v1/catalog'
const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')
const digestPattern = /^[a-f0-9]{64}$/
const remediation = 'Fetch the pinned release from a trusted origin into a fresh cache, or use --release-dir.'
const missing = (err: unknown) => (err as NodeJS.ErrnoException).code === 'ENOENT'

async function atomic(file: string, bytes: Buffer | string) {
  await mkdir(dirname(file), { recursive: true })
  const tmp = file + '.' + randomUUID() + '.tmp'
  try {
    await writeFile(tmp, bytes, { flag: 'wx' })
    await rename(tmp, file)
  } finally { await rm(tmp, { force: true }) }
}

function verify(key: string, bytes: Buffer, expected: string, cache: boolean) {
  if (!expected || sha(bytes) !== expected) {
    fail(cache ? 'AC_CACHE_INTEGRITY_FAILED' : 'AC_CATALOG_INTEGRITY_FAILED', 'SHA-256 mismatch for ' + key, remediation)
  }
}
async function download(url: string) {
  try {
    const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(10000) })
    if (!res.ok) {
      await res.body?.cancel()
      throw new Error('HTTP ' + res.status)
    }
    return Buffer.from(await res.arrayBuffer())
  } catch (err) {
    return fail('AC_CATALOG_UNREACHABLE', 'GET ' + url + ' failed: ' + (err as Error).message, remediation)
  }
}

function parseManifest(bytes: Buffer, release: string): Hashes {
  const manifest = JSON.parse(bytes.toString())
  if (manifest.release !== release || !manifest.files || !manifest.files['index.json'] || !manifest.files['tokens.json'] ||
    !Object.entries(manifest.files).every(([k, v]) => /^(index|tokens|items\/[a-z0-9][a-z0-9.-]*)\.json$/.test(k) &&
      typeof v === 'string' && digestPattern.test(v))) throw new Error('Invalid release manifest for ' + release)
  return manifest.files
}

async function decode(release: string, read: Reader, options: Options) {
  const index: Catalog = JSON.parse((await read('index.json')).toString())
  const tokenFile = JSON.parse((await read('tokens.json')).toString())
  if (index.release !== release || tokenFile.release !== release || !Array.isArray(index.items) ||
    !Array.isArray(tokenFile.tokens) || !index.packages) throw new Error('Invalid catalog for ' + release)
  async function readDetail(entry: Item) {
    if (!/^[a-z0-9][a-z0-9.-]*$/.test(entry.id)) throw new Error('Invalid item id in index')
    const key = 'items/' + entry.id + '.json'
    const bytes = await read(key)
    verify(key, bytes, entry.sha256, false)
    const detail = JSON.parse(bytes.toString())
    if (detail.id !== entry.id || detail.package?.name !== entry.package) throw new Error('Item identity differs from index')
    return detail
  }
  const entry = index.items.find(i => i.id === options.item)
  const detail = entry && await readDetail(entry)
  const packageVersions = new Map<string, string>()
  if (options.checkPackages) {
    for (const [name, pkg] of Object.entries(index.packages ?? {})) {
      if (pkg.version !== undefined) packageVersions.set(name, pkg.version)
    }
    for (const item of index.items) {
      if (item.version !== undefined) packageVersions.set(item.package, item.version)
    }
    // Older compact indexes keep the package version only in the verified item detail.
    for (const item of index.items) {
      if (item.package.startsWith('@ancrel/') && !packageVersions.has(item.package)) {
        const version = (await readDetail(item)).package.version
        if (version !== undefined) packageVersions.set(item.package, version)
      }
    }
  }
  return { index, tokens: tokenFile.tokens as Token[], detail, packageVersions }
}

async function cached(options: Options) {
  let release = options.release
  if (release === 'latest') {
    try { release = (await readFile(join(options.cache, 'latest'), 'utf8')).trim() }
    catch (err) { if (!missing(err)) throw err
      fail('AC_CACHE_MISSING', 'No cached latest release.', remediation) }
  }
  if (!versionPattern.test(release)) fail('AC_CACHE_INTEGRITY_FAILED', 'Invalid cached release selector.', remediation)
  const root = join(options.cache, 'snapshots', release)
  if (!existsSync(root)) fail('AC_CACHE_MISSING', 'No cached snapshot for ' + release, remediation)
  try {
    const integrity: Hashes = JSON.parse(await readFile(join(root, 'integrity.json'), 'utf8'))
    const manifest = await readFile(join(root, 'manifest.json'))
    verify('manifest.json', manifest, integrity['manifest.json'], true)
    const files = parseManifest(manifest, release)
    if (Object.keys(integrity).length !== Object.keys(files).length + 1 ||
      Object.entries(files).some(([key, digest]) => integrity[key] !== digest)) {
      fail('AC_CACHE_INTEGRITY_FAILED', 'Local integrity map differs from the release manifest.', remediation)
    }
    const read: Reader = async key => {
      let bytes: Buffer
      try { bytes = await readFile(join(root, key)) }
      catch (err) {
        if (missing(err) && key.startsWith('items/')) fail('AC_CACHE_MISSING', 'Item is unavailable offline: ' + key, remediation)
        throw err
      }
      verify(key, bytes, files[key], true)
      return bytes
    }
    // A damaged previously fetched item invalidates the snapshot even for a later list/check.
    const items = join(root, 'items')
    if (existsSync(items)) for (const name of await readdir(items)) {
      if (!name.endsWith('.tmp') && name !== options.item + '.json') await read('items/' + name)
    }
    const data = await decode(release, read, options)
    return { ...data, release, source: { mode: 'cache', location: root, verifiedSha256: true } as CliSourceInfo }
  } catch (err) {
    if (err instanceof CliError && err.diagnostic.code !== 'AC_CATALOG_INTEGRITY_FAILED') throw err
    return fail('AC_CACHE_INTEGRITY_FAILED', 'Invalid cached snapshot: ' + (err as Error).message, remediation)
  }
}

// Each immutable manifest declares all permissible payloads. Stage the initial files together,
// then install additional verified item files independently, so concurrent shows cannot lose data.
async function persist(options: Options, release: string, manifest: Buffer, bytes: Map<string, Buffer>, latest: boolean) {
  const parent = join(options.cache, 'snapshots')
  const root = join(parent, release)
  await mkdir(parent, { recursive: true })
  if (!existsSync(root)) {
    const tmp = await mkdtemp(join(parent, '.snapshot-'))
    try {
      await atomic(join(tmp, 'manifest.json'), manifest)
      await atomic(join(tmp, 'integrity.json'), JSON.stringify({ ...parseManifest(manifest, release), 'manifest.json': sha(manifest) }))
      for (const [key, body] of bytes) await atomic(join(tmp, key), body)
      try { await rename(tmp, root) }
      catch (err) { if (!['ENOTEMPTY', 'EEXIST'].includes((err as NodeJS.ErrnoException).code ?? '')) throw err }
    } finally { await rm(tmp, { force: true, recursive: true }) }
  }
  try { verify('manifest.json', await readFile(join(root, 'manifest.json')), sha(manifest), true) }
  catch { fail('AC_CACHE_INTEGRITY_FAILED', 'Cached manifest differs from the published release.', remediation) }
  for (const [key, body] of bytes) {
    const file = join(root, key)
    if (key.startsWith('items/') && !existsSync(file)) await atomic(file, body)
  }
  await cached({ ...options, release })
  if (latest) await atomic(join(options.cache, 'latest'), release + '\n')
}

async function localRoot(dir: string, release: string) {
  if (existsSync(join(dir, api))) return dir
  if (release !== 'latest' && existsSync(join(dir, release, api))) return join(dir, release)
  if (existsSync(join(dir, 'site', api))) return join(dir, 'site')
  const candidates = (await readdir(dir)).filter(v => versionPattern.test(v) && existsSync(join(dir, v, api)))
  if (release === 'latest' && candidates.length === 1) return join(dir, candidates[0])
  return fail('AC_CATALOG_UNAVAILABLE', 'Cannot resolve a catalog in ' + dir, 'Build the catalog or select --release explicitly.')
}

async function upstream(options: Options) {
  const location = options.dir ? await localRoot(options.dir, options.release) : options.origin!
  const read: Reader = options.dir ? key => readFile(join(location, api, key)) : key => download(location + '/' + api + '/' + key)
  const listing = JSON.parse((await read('releases.json')).toString())
  const release: string = options.release === 'latest' ? listing.latest : options.release
  if (!versionPattern.test(release) || !digestPattern.test(listing.releases?.[release] ?? '')) {
    fail('AC_RELEASE_UNAVAILABLE', 'Release is unavailable: ' + release, 'Select a release listed by this catalog.')
  }
  const prefix = 'r/' + release + '/'
  const manifest = await read(prefix + 'manifest.json')
  verify('manifest.json', manifest, listing.releases[release], false)
  const hashes = parseManifest(manifest, release)
  const payloads = new Map<string, Buffer>()
  const data = await decode(release, async key => {
    const body = await read(prefix + key)
    verify(key, body, hashes[key], false)
    payloads.set(key, body)
    return body
  }, options)
  if (!options.dir) await persist(options, release, manifest, payloads, listing.latest === release)
  const source: CliSourceInfo = { mode: options.dir ? 'dir' : 'http', location: options.dir ?? location, verifiedSha256: true }
  return { ...data, source, release }
}

export async function loadSnapshot(options: Options, diagnostics: CliDiagnostic[]) {
  if (!options.dir && (options.offline || !options.origin)) return cached(options)
  try { return await upstream(options) }
  catch (err) {
    if (!(err instanceof CliError) || err.diagnostic.code !== 'AC_CATALOG_UNREACHABLE') throw err
    try {
      const result = await cached(options)
      diagnostics.push({ ...err.diagnostic, severity: 'warning', hint: 'Using verified cached release ' + result.release })
      return result
    } catch (fallback) {
      if (fallback instanceof CliError && fallback.diagnostic.code === 'AC_CACHE_MISSING') throw err
      throw fallback
    }
  }
}
