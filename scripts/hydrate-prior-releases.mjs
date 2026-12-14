import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { cp, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import worker from '../deploy/cloudflare-docs/src/worker.ts'
import { assemble } from '../tooling/catalog/dist/assemble.js'
import { digest, fileHashes, json, releaseVersion, replaceTree } from '../tooling/catalog/dist/publish/files.js'
import { repoRoot, serve, siteRoot } from '../tooling/catalog/dist/verify/serve.js'

// release.json covers machine files. Pin the entire export too, including HTML and chunks.
const history = [{
  version: '0.4.3',
  commit: 'e58370b9632f66edf4212b15902c7bcef8339349',
  origin: 'https://ancrel.prts.dev',
  manifest: '8c82ea5f376f6f357b1ea8336a253c266dd0b01a7855a863993c108d44c30da3',
  tree: '2130eced824bb656ab60d221fa8822c7f148f56f16a05e44658cf6f80b34bcbc',
}]
const current = releaseVersion()
const output = join(repoRoot, '.release')

async function verifySnapshot(directory, version, pin) {
  const hashes = await fileHashes(directory)
  const manifest = JSON.parse(await readFile(join(directory, 'release.json'), 'utf8'))
  assert.equal(manifest.release, version)
  if (pin) {
    assert.equal(manifest.sourceSha, pin.commit)
    assert.equal(hashes.get('release.json'), pin.manifest, version + ' published manifest changed')
    assert.equal(digest(JSON.stringify([...hashes])), pin.tree, version + ' static export changed')
  }
  if (version === current) {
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
  const commit = execFileSync('git', ['rev-parse', tag + '^{commit}'], { cwd: repoRoot, encoding: 'utf8' }).trim()
  assert.equal(commit, pin.commit, tag + ' has moved')
  const checkout = await mkdtemp(join(tmpdir(), 'ancrel-archive-'))
  try {
    // An isolated clone keeps the current index, dependencies and build caches untouched.
    const run = (command, ...args) => execFileSync(command, args, {
      cwd: checkout, stdio: 'inherit',
      env: { ...process.env, ANCREL_RELEASE: pin.version, ANCREL_ORIGIN: pin.origin },
    })
    run('git', 'clone', '--local', '--no-checkout', repoRoot, '.')
    run('git', 'checkout', '--detach', pin.commit)
    run('pnpm', 'install', '--frozen-lockfile')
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

const missing = []
for (const pin of history) {
  const published = join(siteRoot, 'v', pin.version)
  const archive = join(output, 'archive', pin.version)
  if (existsSync(published)) {
    await verifySnapshot(published, pin.version, pin)
    continue
  }
  if (existsSync(archive)) await verifySnapshot(archive, pin.version, pin)
  else await rebuild(pin, archive)
  missing.push(pin.version)
}
await assemble(repoRoot, output, missing)

// Exercise the deployed Worker with the assembled directory as its ASSETS binding.
const server = await serve()
try {
  const env = { ASSETS: { fetch: request => fetch(request, { redirect: 'manual' }) } }
  async function probe(path, expected, accept = 'application/json') {
    const request = new Request(server.baseUrl + path, { headers: { Accept: accept } })
    const response = await worker.fetch(request, env)
    assert.equal(response.status, 200, path)
    assert.equal(response.headers.get('Content-Type')?.split(';')[0], accept, path)
    assert.equal(response.headers.get('Cache-Control'), 'public, max-age=300', path)
    const bytes = Buffer.from(await response.arrayBuffer())
    assert.equal(digest(bytes), expected, path + ' (' + accept + ')')
    return bytes
  }
  const releases = {}
  for (const pin of [...history, { version: current }]) {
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
    for (const [path, sha] of Object.entries(manifest.files)) await probe('/' + cli + path, sha)
    console.log('Verified Worker HTML, Markdown, registry and CLI for ' + version)
  }
  await probe('/api/v1/catalog/releases.json', digest(json({ latest: current, releases })))
  console.log('Verified merged discovery index with latest ' + current)
} finally {
  await server.close()
}
