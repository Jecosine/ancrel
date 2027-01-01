import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ReleaseModel } from '../model.js'
import { digest, json } from './files.js'

/** A compact, independently verifiable view of the same model used by registry.json. */
export async function publishCli(root: string, model: ReleaseModel, write: (path: string, bytes: string) => Promise<void>) {
  const { release } = model
  const base = 'api/v1/catalog/'
  const prefix = base + 'r/' + release + '/'
  const hashes: Record<string, string> = {}
  async function emit(path: string, value: unknown) {
    const bytes = json(value)
    hashes[path] = digest(bytes)
    await write(prefix + path, bytes)
    return hashes[path]
  }
  const items = []
  const packages: Record<string, { version: string; exports: string[]; peerDependencies: Record<string, string> }> = {}
  const registerPackage = async (name: string) => {
    if (!name.startsWith('@ancrel/') || packages[name]) return
    const manifest = JSON.parse(await readFile(join(root, 'packages/frontend', name.slice('@ancrel/'.length), 'package.json'), 'utf8'))
    packages[name] = {
      version: manifest.version,
      exports: Object.keys(manifest.exports).sort(),
      peerDependencies: manifest.peerDependencies ?? {},
    }
    for (const dep of Object.keys(manifest.dependencies ?? {})) {
      if (dep.startsWith('@ancrel/')) await registerPackage(dep)
    }
  }
  for (const item of model.items) {
    const name = item.package.name
    if (item.layer === 'frontend') await registerPackage(name)
    const exportPath = 'importPath' in item.api ? item.api.importPath : item.api.entrypoint
    const declaration = 'typeRef' in item.api ? await readFile(join(root,
      item.api.typeRef.replace(/^api\/([^/]+)\//, 'packages/frontend/$1/dist/')), 'utf8') : undefined
    const detail = { ...item, exportPath, declaration, peerDependencies: packages[name]?.peerDependencies ?? {} }
    const sha256 = await emit('items/' + item.id + '.json', detail)
    const { id, layer, kind, stability: status, summary, language } = item
    items.push({ id, package: name, layer, kind, status, summary, exportPath, tags: [layer, kind, status, language], sha256 })
  }
  await emit('index.json', { schemaVersion: 1, release, items, packages })
  await emit('tokens.json', { release, tokens: model.tokens.map(({ path: id, cssVar, type, values }) =>
    ({ id, cssVar, type, category: id.split('.')[0], values })) })
  const manifest = json({ release, files: hashes })
  await write(prefix + 'manifest.json', manifest)
  await write(base + 'releases.json', json({ latest: release, releases: { [release]: digest(manifest) } }))
}
