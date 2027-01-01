import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { cp, lstat, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import worker from '../deploy/cloudflare-docs/src/worker.ts'
import { assemble } from '../tooling/catalog/dist/assemble.js'
import { digest, fileHashes, isMain, json, releaseVersion, replaceTree } from '../tooling/catalog/dist/publish/files.js'
import { repoRoot, serve, siteRoot } from '../tooling/catalog/dist/verify/serve.js'

export const MAX_FULL_SNAPSHOTS = 3

// release.json covers machine files. Pin the entire export too, including HTML and chunks.
export const history = [{
  version: '0.4.3',
  commit: 'e58370b9632f66edf4212b15902c7bcef8339349',
  origin: 'https://ancrel.prts.dev',
  manifest: '8c82ea5f376f6f357b1ea8336a253c266dd0b01a7855a863993c108d44c30da3',
  tree: '2130eced824bb656ab60d221fa8822c7f148f56f16a05e44658cf6f80b34bcbc',
}, {
  version: '0.4.4',
  commit: '90b530f5b5beea49c3a69678f68f49893d3e5964',
  origin: 'https://ancrel.prts.dev',
  manifest: 'b5b137ba342fe136bd74ef07d3a8af7dd172cd833de89b18345b6922820c0586',
  tree: '391385933731f06f6e8a84211784b3b48c511cb75065880c1e656a0a94afbfab',
}, {
  // Rebuild from v0.5.0 (50fd16b). Compared with the published e4cbaa0 build,
  // only release.json's sourceSha changes in the 2,346-file tree. Immutable
  // assets and the CLI manifest (a89715e4c954…) match. Pin the tag's digests.
  version: '0.5.0',
  commit: '50fd16b807f26c81280991d1ea136091ade79f8c',
  origin: 'https://ancrel.prts.dev',
  manifest: 'ab65a7da0d60fc716c9703f0d719cf1219f09a64268a4674cd2b116272fdcdb3',
  tree: 'a42a44f4577b9b7c2fb5f6661f613ef915e5b04fcf022e3377100de1ed4995d1',
}, {
  // Rebuilt from v0.6.0 (f29cad3) with the tag's origin. This is the last release before
  // the v0.7.0 visual language, so its documentation keeps the lavender look.
  version: '0.6.0',
  commit: 'f29cad35390bc734527372d217a91dac0e9bb69e',
  origin: 'https://ancrel.prts.dev',
  manifest: '31d2668d9a22671a4bfac7fb63e5354173167023ab60f8b51c67d82733e8377a',
  tree: 'ff8be76d88703a43691b2dc1865bc220f53d9fcd788d05c6f67c323ac21405eb',
}, {
  version: '0.7.0',
  commit: '115e41086e45049e53ff4383ee716f56a197e423',
  origin: 'https://ancrel.prts.dev',
  manifest: 'c25b7a61fa3bead96f8840f10a38ab8f9c19d42b62be1e1a3d0b9955329d37e2',
  tree: '993593bb6300ea98e99b64cddd86dc92ea35dcdfc5e9c7ecc2b82a8edf362bda',
}, {
  version: '0.8.0',
  commit: '7748da149a2a620551fefe9274fcf4887ed5b97c',
  origin: 'https://ancrel.prts.dev',
  manifest: '5fe4ed370305da534a2ec9b37322bd9d3bf944dc619511750b2ff4c1984d3368',
  tree: '73e39f8bcc339ef119513ce94a2b9879e3535a10b7ca64f93ae390e52bea2141',
}, {
  version: '0.9.0',
  commit: '5ea2796b2305d0a077c40f2139c47142b1a48199',
  origin: 'https://ancrel.prts.dev',
  manifest: 'c157c4608618835c160bf28bf25d15c33c4f17200ca6b49e68617eaee1131972',
  tree: '6ebd892a709828845fa359d8e98e48881c9d06e1196d5835cb46f1aeafa6e42e',
}, {
  version: '0.10.0',
  commit: '5a21c66a79695a85ac9947332aeaa083b8cb34b2',
  origin: 'https://ancrel.prts.dev',
  manifest: 'a9aa124ce2b0da4396ec34116156e9468ad0aeb3d6a6da2454b5b0d30af2e0ac',
  tree: 'aa52227a8184bd82981965541d1657f746991a8ce9bb9b0f75f55eca034cbe0c',
}, {
  version: '0.11.0',
  commit: '4fb81d1f2432ccf344e2b78d05a18d806b70164c',
  origin: 'https://ancrel.prts.dev',
  manifest: '7d9575e88ed049fd9b52a71a718e4e6cefafe331e2ca24b5b4c7a946af55d0ae',
  tree: '7b8cd8ebc4fa682afbde691d3652e3af07286a6842520c079252763a6ed3ed51',
}, {
  version: '0.12.0',
  commit: 'c7c50395960fc69cdab5e3d3eb8d1d1e727b1aad',
  origin: 'https://ancrel.prts.dev',
  manifest: '2e583e3637826ccffff7510fdfd3177df7619a43ad483e87909bfac13298fd0f',
  tree: '32be2fb5db30e0ced2671c22e2a983f3d0613e09998f11c273d7d69db9f07955',
}, {
  version: '0.13.0',
  commit: 'dc81a1bdc7b58b658cc2b6a16089217711af612d',
  origin: 'https://ancrel.prts.dev',
  manifest: 'faaeaa6791e93825a0c0642b8dfd4cfdb589c3526d5211a095057c566a3f1c47',
  tree: '1afa5c3af1a8b8faf4f86ec5c5bb230740211850d894750edcd3448d1dde67b9',
}]
export function compareRelease(a, b) {
  const [aCore, aPre] = a.split('-', 2)
  const [bCore, bPre] = b.split('-', 2)
  const aParts = aCore.split('.').map(Number)
  const bParts = bCore.split('.').map(Number)
  assert(
    aParts.length === 3 && bParts.length === 3 && [...aParts, ...bParts].every(Number.isInteger),
    'Invalid release version: ' + a + ' vs ' + b,
  )
  const core = aParts[0] - bParts[0] || aParts[1] - bParts[1] || aParts[2] - bParts[2]
  if (core !== 0) return core
  if (aPre === bPre) return 0
  if (!aPre) return 1
  if (!bPre) return -1
  return aPre.localeCompare(bPre)
}

const current = releaseVersion()
assert(!history.some(pin => pin.version === current), 'Current release conflicts with an immutable archive')
for (let i = 1; i < history.length; i++) {
  assert(
    compareRelease(history[i - 1].version, history[i].version) < 0,
    'Release history must be strictly ascending: ' + history[i - 1].version + ' >= ' + history[i].version,
  )
}
for (const pin of history) {
  assert(compareRelease(pin.version, current) < 0, 'Current release must be newer than pinned archive ' + pin.version)
}
export const retained = history.slice(-Math.max(0, MAX_FULL_SNAPSHOTS - 1))
export const archived = history.slice(0, history.length - retained.length)
const output = join(repoRoot, '.release')

async function verifySnapshot(directory, version, pin) {
  assert((await lstat(directory)).isDirectory(), version + ' snapshot must be a directory')
  const hashes = await fileHashes(directory)
  const manifest = JSON.parse(await readFile(join(directory, 'release.json'), 'utf8'))
  assert.equal(manifest.release, version)
  if (pin) {
    assert.equal(manifest.sourceSha, pin.commit)
    assert.equal(hashes.get('release.json'), pin.manifest, version + ' published manifest changed')
    assert.equal(digest(JSON.stringify([...hashes])), pin.tree, version + ' static export changed')
  } else {
    const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repoRoot, encoding: 'utf8' }).trim()
    assert.equal(manifest.sourceSha, head, 'Stale release model. Run pnpm registry:build --force')
    assert.equal(hashes.get('release.json'), digest(await readFile(join(output, current, 'release.json'))))
  }
  for (const file of manifest.files) {
    assert.equal(hashes.get(file.path), file.sha256, version + '/' + file.path)
  }
  return hashes
}

async function rebuild(pin, archive) {
  const tag = 'refs/tags/v' + pin.version
  // An offline checkout may have the pinned commit without the optional tag.
  const git = (...args) => execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8' }).trim()
  if (git('tag', '--list', 'v' + pin.version)) {
    assert.equal(git('rev-parse', tag + '^{commit}'), pin.commit, tag + ' has moved')
  }
  git('cat-file', '-e', pin.commit + '^{commit}')
  const checkout = await mkdtemp(join(tmpdir(), 'ancrel-archive-'))
  try {
    // An isolated clone keeps the current index, dependencies and build caches untouched.
    const env = { ...process.env, ANCREL_RELEASE: pin.version, ANCREL_ORIGIN: pin.origin }
    const run = (command, ...args) => execFileSync(command, args, { cwd: checkout, stdio: 'inherit', env })
    run('git', 'clone', '--local', '--no-checkout', repoRoot, '.')
    run('git', 'checkout', '--detach', pin.commit)
    const install = spawnSync('pnpm', ['install', '--offline', '--frozen-lockfile'], {
      cwd: checkout, env, encoding: 'utf8',
    })
    if (install.error) throw install.error
    process.stdout.write(install.stdout)
    process.stderr.write(install.stderr)
    if (install.status !== 0) {
      const codes = (install.stdout + install.stderr).match(/\bERR_PNPM_[A-Z_]+\b/g)
      if (install.status !== 1 || !codes?.every(code => code === 'ERR_PNPM_NO_OFFLINE_TARBALL')) {
        throw new Error('Offline install failed for ' + pin.version + ' (' + (install.signal ?? install.status) + ')')
      }
      console.log('Missing local tarball for ' + pin.version + ', retrying frozen install')
      run('pnpm', 'install', '--frozen-lockfile')
    }
    run('pnpm', 'registry:build', '--force')
    run('pnpm', '--filter', '@ancrel/docs', 'docs:build')
    await replaceTree(archive, async stage => {
      await cp(join(checkout, '.release/site/v', pin.version), stage, { recursive: true })
      await verifySnapshot(stage, pin.version, pin)
    })
  } finally {
    await rm(checkout, { recursive: true, force: true })
  }
}

async function hydrate() {
  await verifySnapshot(join(output, current), current)
  if (archived.length) {
    console.log(
      'Retaining latest %d full snapshots (%s); %d older releases redirect to GitHub tags (%s)',
      retained.length + 1,
      [...retained.map(pin => pin.version), current].join(', '),
      archived.length,
      archived.map(pin => pin.version).join(', '),
    )
  }
  const missing = []
  for (const pin of retained) {
    const published = join(siteRoot, 'v', pin.version)
    const archive = join(output, 'archive', pin.version)
    if (existsSync(published)) {
      await verifySnapshot(published, pin.version, pin)
      continue
    }
    // A bad cache entry fails closed. Never refresh a pin from a local build.
    if (existsSync(archive)) await verifySnapshot(archive, pin.version, pin)
    else await rebuild(pin, archive)
    missing.push(pin.version)
  }
  await assemble(repoRoot, output, missing)
}

async function verifyWorker(origin, dispatch, remote) {
  async function probe(path, expected, accept = 'application/json') {
    const request = new Request(origin + path, {
      headers: { Accept: accept }, redirect: 'error', signal: AbortSignal.timeout(30000),
    })
    const response = await dispatch(request)
    assert.equal(response.status, 200, path)
    assert.equal(response.headers.get('Content-Type')?.split(';')[0], accept, path)
    assert.equal(response.headers.get('Cache-Control'), 'public, max-age=300', path)
    if (accept !== 'application/json') assert.match(response.headers.get('Vary') ?? '', /\bAccept\b/i, path)
    const bytes = Buffer.from(await response.arrayBuffer())
    assert.equal(digest(bytes), expected, path + ' (' + accept + ')')
    return bytes
  }
  const home = await probe('/', digest(await readFile(join(siteRoot, 'index.html'))), 'text/html')
  assert(home.toString().includes('/v/' + current + '/'), 'Root does not point to ' + current)
  await probe('/', digest(await readFile(join(output, current, 'raw/index.md'))), 'text/markdown')
  const releases = {}
  for (const pin of [...retained, { version: current }]) {
    const { version } = pin
    const prefix = '/v/' + version + '/'
    const hashes = await verifySnapshot(join(siteRoot, prefix), version, version === current ? undefined : pin)
    for (const path of ['release.json', 'registry.json']) await probe(prefix + path, hashes.get(path))
    for (const [page, raw] of [['', 'index'], ['docs/frontend/button/', 'frontend/button']]) {
      const html = page + 'index.html'
      const expected = version === current ? digest(await readFile(join(repoRoot, 'apps/docs/out', html))) : hashes.get(html)
      await probe(prefix + page, expected, 'text/html')
      await probe(prefix + page, hashes.get('raw/' + raw + '.md'), 'text/markdown')
    }
    const cli = 'api/v1/catalog/r/' + version + '/'
    releases[version] = hashes.get(cli + 'manifest.json')
    const manifest = JSON.parse(await probe('/' + cli + 'manifest.json', releases[version]))
    assert.equal(manifest.release, version)
    // Exercise every CLI file locally. Keep live probes to the manifest and discovery index.
    if (!remote) {
      for (const [path, sha] of Object.entries(manifest.files)) await probe('/' + cli + path, sha)
    }
    console.log('Verified Worker HTML, Markdown, registry and CLI for ' + version)
  }
  await probe('/releases.json', digest(json({ latest: current, releases })))
  await probe('/api/v1/catalog/releases.json', digest(json({ latest: current, releases })))
  console.log('Verified merged discovery index with latest ' + current)
  if (remote) {
    for (const pin of archived) {
      const response = await dispatch(new Request(origin + '/v/' + pin.version + '/', {
        redirect: 'manual', signal: AbortSignal.timeout(30000),
      }))
      assert.equal(response.status, 302, '/v/' + pin.version + '/')
      assert.equal(response.headers.get('Location'), 'https://github.com/Jecosine/ancrel/releases/tag/v' + pin.version)
      assert.equal(response.headers.get('Cache-Control'), 'public, max-age=300')
    }
    if (archived.length) console.log('Verified GitHub release redirects for %d archived versions', archived.length)
  }
}

if (isMain(import.meta.url)) {
  const { values } = parseArgs({ options: { deployed: { type: 'string' } } })
  if (values.deployed !== undefined) {
    const url = new URL(values.deployed)
    assert.equal(url.protocol, 'https:')
    await verifyWorker(url.origin, fetch, true)
  } else {
    await hydrate()
    const server = await serve()
    try {
      const env = { ASSETS: { fetch: request => fetch(request, { redirect: 'manual' }) } }
      await verifyWorker(server.baseUrl, request => worker.fetch(request, env), false)
    } finally {
      await server.close()
    }
  }
}
