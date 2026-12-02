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
  const locks: { file: string; versions: Map<string, string | undefined>; specifiers: Map<string, string> }[] = []
  for (let root = project; ; root = dirname(root)) {
    const importer = relative(root, project).split(sep).join('/') || '.'
    for (const file of ['pnpm-lock.yaml', 'package-lock.json']) {
      if (!existsSync(join(root, file))) continue
      const versions = new Map<string, string | undefined>()
      const specifiers = new Map<string, string>()
      if (file === 'pnpm-lock.yaml') {
        const lock = parse(await readFile(join(root, file), 'utf8'))
        const active = lock.importers?.[importer] ?? (root === project && !lock.importers ? lock : undefined)
        if (!active) {
          if (root === project) throw new Error('Missing project importer in ' + file)
          continue
        }
        for (const [name, value] of Object.entries({ ...active.dependencies, ...active.devDependencies, ...active.optionalDependencies })) {
          if (!scoped(name)) continue
          if (value && typeof value === 'object' && 'specifier' in value && typeof value.specifier === 'string') {
            specifiers.set(name, value.specifier)
          }
          const locator = (typeof value === 'string' ? value : (value as { version: string }).version).split('(')[0]
          const resolution = lock.packages?.[name + '@' + locator]?.version
          versions.set(name, locator.startsWith('link:') ? (await json(resolve(project, locator.slice(5), 'package.json'))).version :
            resolution ?? semver.valid(locator) ?? undefined)
        }
      } else {
        const lock = await json(join(root, file))
        const key = importer === '.' ? '' : importer
        if (root !== project && !lock.packages?.[key]) continue
        const active = lock.packages?.[key] ?? lock
        const declared = { ...active.dependencies, ...active.devDependencies, ...active.optionalDependencies }
        const names = new Set(Object.keys(declared))
        const prefix = key ? key + '/node_modules/' : 'node_modules/'
        for (const path of Object.keys(lock.packages ?? {})) if (path.startsWith(prefix)) names.add(path.slice(prefix.length))
        for (const name of names) {
          if (!scoped(name)) continue
          if (typeof declared[name] === 'string') specifiers.set(name, declared[name])
          let pkg = lock.packages?.[prefix + name] ?? lock.packages?.['node_modules/' + name] ?? lock.dependencies?.[name]
          if (pkg?.link) pkg = lock.packages?.[pkg.resolved]
          versions.set(name, pkg?.version)
        }
      }
      locks.push({ file, versions, specifiers })
    }
    if (locks.length || dirname(root) === root) return locks
  }
}

export async function checkVersions(project: string, config: Config) {
  const mismatch = (name: string, source: string, value?: string) => fail('AC_VERSION_MISMATCH',
    name + ' in ' + source + ': ' + (value ?? 'missing resolution') + ', pinned release ' + config.release,
    'Align the declaration, lockfile and installed package with .ancrel.json.')
  let manifest
  try { manifest = await json(join(project, 'package.json')) }
  catch { return fail('AC_CONFIG_INVALID', 'Cannot read package.json in ' + project) }
  const declarations = [manifest.dependencies ?? {}, manifest.devDependencies ?? {}, manifest.optionalDependencies ?? {}]
  const names = new Set([...declarations.flatMap(d => Object.keys(d).filter(scoped)), ...config.packages ?? []])
  const scope = join(project, 'node_modules/@ancrel')
  if (existsSync(scope)) for (const short of await readdir(scope)) if (scoped('@ancrel/' + short)) names.add('@ancrel/' + short)
  let locks
  try { locks = await lockVersions(project) }
  catch (err) { return fail('AC_VERSION_MISMATCH', 'Cannot resolve lockfile: ' + (err as Error).message) }
  for (const lock of locks) for (const name of lock.versions.keys()) names.add(name)
  for (const name of [...names].sort()) {
    const file = join(project, 'node_modules', name, 'package.json')
    let installed: string | undefined
    if (existsSync(file)) {
      const pkg = await json(file)
      installed = pkg.version
      if (pkg.name !== name || installed !== config.release) mismatch(name, 'node_modules', installed)
    }
    const specs = declarations.filter(d => Object.hasOwn(d, name)).map(d => ({ source: 'package.json', spec: d[name] }))
    for (const lock of locks) {
      if (lock.versions.get(name) !== config.release) mismatch(name, lock.file, lock.versions.get(name))
      const spec = lock.specifiers.get(name)
      if (spec !== undefined) specs.push({ source: lock.file, spec })
    }
    if (!specs.length && !installed && !locks.length) mismatch(name, 'package.json')
    for (const { source, spec } of specs) {
      if (typeof spec !== 'string') mismatch(name, source)
      const range = spec.replace(/^workspace:/, '')
      if (range === config.release) continue
      const resolved = installed === config.release || locks.length > 0
      const local = /^(file:|link:)/.test(spec) || /^workspace:([*^~])$/.test(spec)
      if (!resolved || !(local || semver.satisfies(config.release, range))) mismatch(name, source, spec)
    }
  }
  return [...names].sort()
}
