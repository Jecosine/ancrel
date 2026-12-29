import assert from 'node:assert/strict'
import { copyFile, cp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { archived, compareRelease, MAX_FULL_SNAPSHOTS, retained } from '../../scripts/hydrate-prior-releases.mjs'
import { fileHashes, json, releaseVersion, replaceTree } from '../../tooling/catalog/dist/publish/files.js'
import { repoRoot, siteRoot } from '../../tooling/catalog/dist/verify/serve.js'

const MAX_ASSET_FILES = 20_000
const current = releaseVersion()
const keptVersions = new Set([...retained.map(pin => pin.version), current])
assert(keptVersions.size <= MAX_FULL_SNAPSHOTS, 'Retained snapshot count exceeds limit')
const archivedVersionList = archived.map(pin => pin.version)

// Mirror the relative paths in wrangler.jsonc, without changing the verified export.
const output = join(repoRoot, '.release/cloudflare')
const source = await fileHashes(siteRoot)
await replaceTree(output, async stage => {
  const assets = join(stage, '.release/site')
  const worker = join(stage, 'deploy/cloudflare-docs')
  await cp(join(import.meta.dirname, 'src'), join(worker, 'src'), { recursive: true })
  await copyFile(join(import.meta.dirname, 'wrangler.jsonc'), join(worker, 'wrangler.jsonc'))

  const canonical = new Map()
  const routes = []
  const included = new Map()
  let excluded = 0
  let prunedReleasesIndex = false
  for (const [path, digest] of source) {
    const version = /^(?:v|api\/v1\/catalog\/r)\/([^/]+)\//.exec(path)?.[1]
    if (version && !keptVersions.has(version)) {
      excluded++
      continue
    }
    included.set(path, digest)
  }
  for (const [path, digest] of included) {
    if (path === 'api/v1/catalog/releases.json' && excluded > 0) {
      const index = JSON.parse(await readFile(join(siteRoot, path), 'utf8'))
      const releases = Object.fromEntries(
        Object.entries(index.releases ?? {}).filter(([ver]) => keptVersions.has(ver)),
      )
      const dest = join(assets, path)
      await mkdir(dirname(dest), { recursive: true })
      await writeFile(dest, json({ latest: current, releases }))
      prunedReleasesIndex = true
      continue
    }
    // Repeated Next.js navigation payloads have the same MIME type and cache policy.
    // Keep each version self-contained and never alias HTML or catalog artifacts.
    const version = /^(v\/[^/]+)\/(?:.*\/)?__next\.[^/]+\.txt$/.exec(path)?.[1]
    if (version) {
      const key = version + '/' + digest
      const original = canonical.get(key)
      if (original) {
        routes.push(['/' + path, '/' + original])
        continue
      }
      canonical.set(key, path)
    }
    const dest = join(assets, path)
    await mkdir(dirname(dest), { recursive: true })
    await copyFile(join(siteRoot, path), dest)
  }
  const module = join(worker, 'src/aliases.ts')
  await writeFile(
    module,
    'export const aliases = new Map<string, string>(' + JSON.stringify(routes) + ')\n' +
    'export const archivedVersions = new Set<string>(' + JSON.stringify(archivedVersionList) + ')\n',
  )
  const { aliases, archivedVersions } = await import(pathToFileURL(module).href)
  const staged = await fileHashes(assets)
  assert.equal(staged.size + aliases.size, included.size)
  for (const [path, digest] of included) {
    if (prunedReleasesIndex && path === 'api/v1/catalog/releases.json') {
      const rewritten = JSON.parse(await readFile(join(assets, path), 'utf8'))
      assert.equal(rewritten.latest, current)
      assert(Object.keys(rewritten.releases).every(ver => keptVersions.has(ver)))
      continue
    }
    const target = aliases.get('/' + path)?.slice(1) ?? path
    assert.equal(staged.get(target), digest, 'Upload changed ' + path)
  }
  assert.equal(archivedVersions.size, archivedVersionList.length)
  if (archivedVersionList.length) {
    const { default: stagedWorker } = await import(pathToFileURL(join(worker, 'src/worker.ts')).href)
    const sample = archivedVersionList[archivedVersionList.length - 1]
    const miss = { ASSETS: { fetch: async () => new Response(null, { status: 404 }) } }
    const redirect = await stagedWorker.fetch(new Request('https://docs.example.test/v/' + sample + '/'), miss)
    assert.equal(redirect.status, 302, 'Archived version did not redirect: ' + sample)
    assert.equal(redirect.headers.get('Location'), 'https://github.com/Jecosine/ancrel/releases/tag/v' + sample)
    const unknown = await stagedWorker.fetch(new Request('https://docs.example.test/v/9.9.9/'), miss)
    assert.equal(unknown.status, 404, 'Unknown version must remain 404')
  }
  assert(
    staged.size < MAX_ASSET_FILES,
    'Staged Cloudflare asset count (' + staged.size + ') exceeds Workers Free limit (' + MAX_ASSET_FILES + ')',
  )
  const orderedKept = [...keptVersions].sort(compareRelease)
  console.log(
    'Verified %d URLs against %d upload files (%d aliases, %d pruned, %d under %d limit; retained: %s; archived->GitHub: %d)',
    included.size,
    staged.size,
    aliases.size,
    excluded,
    MAX_ASSET_FILES - staged.size,
    MAX_ASSET_FILES,
    orderedKept.join(', '),
    archivedVersionList.length,
  )
})
