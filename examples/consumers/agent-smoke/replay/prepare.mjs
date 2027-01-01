import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cp, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, join, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { resolveReleaseVersion } from '../../../../tooling/catalog/release.mjs'

export const fixture = resolve(import.meta.dirname, '..')
export const root = resolve(fixture, '../../..')
const { parse, stringify } = createRequire(join(root, 'tooling/catalog/package.json'))('yaml')
export const release = resolveReleaseVersion()
export const readJson = async path => JSON.parse(await readFile(path, 'utf8'))
export const writeJson = (path, value) => writeFile(path, JSON.stringify(value, null, 2) + '\n')

export function pnpm(cwd, ...args) {
  console.log('>', 'pnpm', ...args)
  execFileSync('pnpm', args, { cwd, stdio: 'inherit' })
}

export async function packArtifacts(destination) {
  pnpm(root, 'pack:all')
  await mkdir(destination, { recursive: true })
  for (const pkg of ['icons', 'ui', 'tokens', 'workspace']) {
    const { version } = await readJson(join(root, 'packages/frontend', pkg, 'package.json'))
    const archive = 'ancrel-' + pkg + '-' + version + '.tgz'
    await cp(join(root, '.release/tarballs', archive), join(destination, archive))
  }
  // The internal plugin reads its exception policy and domain dictionary from
  // its parent. Preserve that layout inside a self-contained consumer tarball.
  const lint = join(root, 'tooling/lint')
  const stage = await mkdtemp(join(tmpdir(), 'ancrel-lint-'))
  try {
    await cp(join(lint, 'eslint'), join(stage, 'eslint'), { recursive: true })
    for (const file of ['exceptions.mjs', 'domain-terms.txt']) await cp(join(lint, file), join(stage, file))
    const plugin = await readJson(join(lint, 'eslint/package.json'))
    const { version } = await readJson(join(lint, 'package.json'))
    await writeJson(join(stage, 'package.json'), { ...plugin, version, exports: './eslint/index.js' })
    pnpm(stage, 'pack', '--pack-destination', destination)
  } finally {
    await rm(stage, { recursive: true, force: true })
  }
}

export async function prepareConsumer(directory, artifacts, catalogBase) {
  // An empty directory also keeps the replay answer out of the live trial.
  await mkdir(directory)
  const destination = await realpath(directory)
  assert.ok(!destination.startsWith(root + sep), 'consumer must be outside the repository')
  const skip = new Set(['replay', 'dist', 'node_modules', 'artifacts', '.turbo'])
  await cp(fixture, destination, { recursive: true, filter: path => !skip.has(basename(path)) })
  await cp(artifacts, join(destination, 'artifacts'), { recursive: true })
  // Local pack output can differ across platforms. Pin this copy to the archives it will install.
  const lockPath = join(destination, 'pnpm-lock.yaml')
  const lock = parse(await readFile(lockPath, 'utf8'))
  for (const { resolution } of Object.values(lock.packages)) {
    const archive = resolution.tarball?.match(/^file:(artifacts\/[^/\\]+\.tgz)$/)
    if (!archive) continue
    const bytes = await readFile(join(destination, archive[1]))
    resolution.integrity = 'sha512-' + createHash('sha512').update(bytes).digest('base64')
  }
  await writeFile(lockPath, stringify(lock))
  const config = await readJson(join(destination, '.ancrel.json'))
  await writeJson(join(destination, '.ancrel.json'), { ...config, release, catalogBase: catalogBase ?? config.catalogBase })
  pnpm(destination, 'install', '--ignore-workspace', '--frozen-lockfile', '--strict-peer-dependencies')
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const destination = process.argv[2]
  assert.ok(destination, 'Usage: node replay/prepare.mjs <new directory outside repository>')
  const artifacts = await mkdtemp(join(tmpdir(), 'ancrel-artifacts-'))
  try {
    await packArtifacts(artifacts)
    await prepareConsumer(destination, artifacts)
  } finally {
    await rm(artifacts, { recursive: true, force: true })
  }
}
