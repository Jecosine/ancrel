import { existsSync } from 'node:fs'
import { readFile, readdir } from 'node:fs/promises'
import { dirname, join, relative, resolve, sep } from 'node:path'
import semver from 'semver'
import { parse } from 'yaml'
import type { Config } from './config.js'
import { fail } from './contract.js'

const json = async (file: string) => JSON.parse(await readFile(file, 'utf8'))
const scoped = (name: string) => /^@ancrel\/[a-z0-9][a-z0-9._-]*$/.test(name)

// Select the active importer in the nearest workspace lock. An unrelated ancestor lock
// (e.g. an independent example inside a repository) does not describe this project.
async function lockVersions(project: string) {
  const locks: { file: string; versions: Map<string, string | undefined>; specifiers: Map<string, string>; peers: Map<string, string> }[] = []
  for (let root = project; ; root = dirname(root)) {
    const importer = relative(root, project).split(sep).join('/') || '.'
    for (const file of ['pnpm-lock.yaml', 'package-lock.json']) {
      if (!existsSync(join(root, file))) continue
      const versions = new Map<string, string | undefined>()
      const specifiers = new Map<string, string>()
      const peers = new Map<string, string>()
      if (file === 'pnpm-lock.yaml') {
        const lock = parse(await readFile(join(root, file), 'utf8'))
        const active = lock.importers?.[importer] ?? (root === project && !lock.importers ? lock : undefined)
        if (!active) {
          if (root === project) throw new Error('Missing project importer in ' + file)
          continue
        }
        async function recordVersion(name: string, version: string) {
          const locator = version.split('(')[0]
          const resolved = locator.startsWith('link:') ? (await json(resolve(project, locator.slice(5), 'package.json'))).version :
            lock.packages?.[name + '@' + locator]?.version ?? semver.valid(locator) ?? undefined
          if (versions.has(name) && versions.get(name) !== resolved) throw new Error('Conflicting resolutions for ' + name)
          versions.set(name, resolved)
        }
        for (const [name, value] of Object.entries<string | { specifier?: string; version?: string }>(active.peerDependencies ?? {})) {
          if (!scoped(name)) continue
          const spec = typeof value === 'string' ? value : value.specifier ?? value.version?.split('(')[0]
          if (typeof spec !== 'string') throw new Error('Invalid peer declaration for ' + name)
          peers.set(name, spec)
          if (typeof value !== 'string' && value.version) await recordVersion(name, value.version)
        }
        for (const [name, value] of Object.entries({ ...active.dependencies, ...active.devDependencies, ...active.optionalDependencies })) {
          if (!scoped(name)) continue
          if (value && typeof value === 'object' && 'specifier' in value && typeof value.specifier === 'string') {
            specifiers.set(name, value.specifier)
          }
          await recordVersion(name, typeof value === 'string' ? value : (value as { version: string }).version)
        }
      } else {
        const lock = await json(join(root, file))
        const key = importer === '.' ? '' : importer
        if (root !== project && !lock.packages?.[key]) continue
        const active = lock.packages?.[key] ?? lock
        const declared = { ...active.dependencies, ...active.devDependencies, ...active.optionalDependencies }
        for (const [name, spec] of Object.entries<string>(active.peerDependencies ?? {})) {
          if (scoped(name)) peers.set(name, spec)
        }
        const names = new Set([...Object.keys(declared), ...peers.keys()])
        const prefix = key ? key + '/node_modules/' : 'node_modules/'
        for (const path of Object.keys(lock.packages ?? {})) if (path.startsWith(prefix)) names.add(path.slice(prefix.length))
        for (const name of names) {
          if (!scoped(name)) continue
          if (typeof declared[name] === 'string') specifiers.set(name, declared[name])
          let pkg = lock.packages?.[prefix + name] ?? lock.packages?.['node_modules/' + name] ?? lock.dependencies?.[name]
          if (pkg?.link) pkg = lock.packages?.[pkg.resolved]
          if (pkg || !peers.has(name) || Object.hasOwn(declared, name)) versions.set(name, pkg?.version)
        }
      }
      locks.push({ file, versions, specifiers, peers })
    }
    if (locks.length || dirname(root) === root) return locks
  }
}

export async function checkVersions(project: string, config: Config, packageVersions: ReadonlyMap<string, string>) {
  let manifest
  try { manifest = await json(join(project, 'package.json')) }
  catch { return fail('AC_CONFIG_INVALID', 'Cannot read package.json in ' + project) }
  const declarations = [manifest.dependencies ?? {}, manifest.devDependencies ?? {}, manifest.optionalDependencies ?? {}]
  const peers = manifest.peerDependencies ?? {}
  const sections = [...declarations, peers]
  const names = new Set([...sections.flatMap(d => Object.keys(d).filter(scoped)), ...config.packages ?? []])
  const scope = join(project, 'node_modules/@ancrel')
  if (existsSync(scope)) for (const short of await readdir(scope)) if (scoped('@ancrel/' + short)) names.add('@ancrel/' + short)
  let locks
  try { locks = await lockVersions(project) }
  catch (err) { return fail('AC_VERSION_MISMATCH', 'Cannot resolve lockfile: ' + (err as Error).message) }
  for (const lock of locks) for (const name of [...lock.versions.keys(), ...lock.peers.keys()]) names.add(name)
  for (const name of [...names].sort()) {
    const expected = packageVersions.get(name) ?? config.release
    const mismatch = (source: string, value?: string) => fail('AC_VERSION_MISMATCH',
      name + ' in ' + source + ': ' + (value ?? 'missing resolution') + ', expected ' + expected + ' for release ' + config.release,
      'Align the declaration, lockfile and installed package with the pinned catalog.')
    const file = join(project, 'node_modules', name, 'package.json')
    let installed: string | undefined
    if (existsSync(file)) {
      const pkg = await json(file)
      installed = pkg.version
      if (pkg.name !== name || installed !== expected) mismatch('node_modules', installed)
    }
    const specs = sections.filter(d => Object.hasOwn(d, name)).map(d => ({ source: 'package.json', spec: d[name] }))
    // Importers can declare a peer without materializing it (e.g. pnpm autoInstallPeers=false).
    const peerOnly = !declarations.some(d => Object.hasOwn(d, name)) &&
      (Object.hasOwn(peers, name) || locks.some(lock => lock.peers.has(name)))
    for (const lock of locks) {
      if ((!peerOnly || lock.versions.has(name)) && lock.versions.get(name) !== expected) mismatch(lock.file, lock.versions.get(name))
      for (const spec of [lock.specifiers.get(name), lock.peers.get(name)]) {
        if (spec !== undefined) specs.push({ source: lock.file, spec })
      }
    }
    if (!specs.length && !installed && !locks.length) mismatch('package.json')
    for (const { source, spec } of specs) {
      if (typeof spec !== 'string') mismatch(source)
      const range = spec.replace(/^workspace:/, '')
      if (range === expected) continue
      const resolved = installed === expected || locks.some(lock => lock.versions.get(name) === expected)
      const local = /^(file:|link:)/.test(spec) || /^workspace:([*^~])$/.test(spec)
      if (!resolved || !(local || semver.satisfies(expected, range))) mismatch(source, spec)
    }
  }
  return [...names].sort()
}
