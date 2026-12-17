import { readFile, readdir, realpath } from 'node:fs/promises'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parse as parseYaml } from 'yaml'
import { loadBackendExport } from './adapters/backend.js'
import { loadDescriptors, readDescriptor, sourceFile } from './descriptor.js'
import { createApiExtractor } from './extract/api.js'
import { extractTokenDependencies, readTokenGraph } from './extract/tokens.js'
import type { TokenGraph, TokenName } from './extract/tokens.js'
import { validateSchema } from './schemas.js'
import type { Descriptor, RegistryItem } from './types.js'
export { DEFAULT_RELEASE, resolveReleaseVersion } from '../release.mjs'
export type { Descriptor, RegistryItem, RegistryProp } from './types.js'

export interface CatalogToken extends TokenName {
  type: string
  values: Record<string, string>
}

export interface NavPage {
  status?: 'active' | 'archived'
  supersededBy?: string
  slug: string
  source: string
  raw: string
  itemId?: string
  editableProps?: string[]
}

export interface ReleaseModel {
  release: string
  baseUrl: string
  items: RegistryItem[]
  unlistedItems: RegistryItem[]
  tokens: readonly CatalogToken[]
  contexts: string[]
  states: Record<string, string[]>
  nav: NavPage[]
}

export interface BuildOptions {
  release: string
  origin: string
  root?: string
  descriptorDirectory?: string
  /** Additional, explicitly selected descriptors, e.g. the backend contract fixture. */
  descriptorFiles?: readonly string[]
  /** Map backend item id to its native package directory. */
  backendDirectories?: Readonly<Record<string, string>>
  tokenIndex?: readonly CatalogToken[]
  tokenGraph?: TokenGraph
}

export function documentMetadata(text: string, file: string): Pick<NavPage, 'status' | 'supersededBy'> {
  const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text)
  const { status = 'active', supersededBy } = frontmatter ? parseYaml(frontmatter[1]) ?? {} : {}
  if (status !== 'active' && status !== 'archived') throw new Error(file + ': invalid document status')
  if (supersededBy !== undefined && (typeof supersededBy !== 'string' || !supersededBy.trim())) {
    throw new Error(file + ': invalid supersededBy')
  }
  return { status, ...(supersededBy ? { supersededBy } : {}) }
}

export async function documentPages(root: string, descriptors: readonly Descriptor[]) {
  const itemSources = new Set(descriptors.map(d => d.docs))
  const pages: NavPage[] = []
  async function walk(directory: string) {
    for (const entry of await readdir(join(root, directory), { withFileTypes: true })) {
      const source = directory + '/' + entry.name
      if (entry.isDirectory()) {
        if (source !== 'content/components' && source !== 'content/backend') await walk(source)
      } else if (entry.isFile() && /\.mdx?$/.test(source) && !itemSources.has(source)) {
        const slug = source.slice('content/'.length).replace(/\.mdx?$/, '')
        pages.push({ slug, source, raw: `raw/${slug}.md` })
      }
    }
  }
  await walk('content')
  for (const { id, docs, layer, editableProps, unlisted } of descriptors) {
    if (unlisted) continue
    const slug = layer + '/' + id.slice(3)
    pages.push({ itemId: id, slug, raw: 'raw/' + slug + '.md', source: docs, ...(editableProps ? { editableProps } : {}) })
  }
  for (const page of pages) {
    const source = await readFile(await sourceFile(root, page.source), 'utf8')
    Object.assign(page, documentMetadata(source, page.source))
  }
  return pages.sort((a, b) => a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0)
}

export async function buildReleaseModel(options: BuildOptions): Promise<ReleaseModel> {
  const { release } = options
  const origin = new URL(options.origin)
  if (!['http:', 'https:'].includes(origin.protocol) || origin.pathname !== '/' ||
      origin.search || origin.hash || origin.username || origin.password) throw new Error('Expected an HTTP(S) origin')
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(release)) throw new Error(`Invalid release path segment: ${release}`)
  const root = resolve(options.root ?? fileURLToPath(new URL('../../../', import.meta.url)))
  const tokenDir = join(root, 'packages/frontend/tokens')
  const tokens: readonly CatalogToken[] = options.tokenIndex ??
    (await import(pathToFileURL(join(tokenDir, 'dist/index.js')).href)).tokenIndex
  const descriptors = await loadDescriptors(root, options.descriptorDirectory)
  for (const file of options.descriptorFiles ?? []) descriptors.push(await readDescriptor(file, root))
  descriptors.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  const extract = createApiExtractor()
  let graph = options.tokenGraph
  const items: RegistryItem[] = []
  const unlistedItems: RegistryItem[] = []
  const nav = await documentPages(root, descriptors)
  const ids = new Set<string>()
  const contexts = ['dark/compact', 'dark/comfortable', 'dark/spacious', 'light/compact', 'light/comfortable', 'light/spacious']
  const states: Record<string, string[]> = {}
  for (const descriptor of descriptors) {
    if (ids.has(descriptor.id)) throw new Error(`Duplicate catalog id: ${descriptor.id}`)
    ids.add(descriptor.id)
    const { id, ...metadata } = descriptor
    delete metadata.editableProps
    const slug = descriptor.layer + '/' + id.slice(3)
    const examples = await Promise.all(descriptor.examples.map(async e => ({
      ...e, code: await readFile(await sourceFile(root, e.entry), 'utf8'),
    })))
    const common = { ...metadata, id, schemaVersion: 1 as const, docs: `raw/${slug}.md`, examples }
    let item: RegistryItem
    if (descriptor.layer === 'backend') {
      const directory = options.backendDirectories?.[id] ?? join(root, 'packages/backend',
        descriptor.language === 'typescript' ? 'ts' : descriptor.language, id.slice(3))
      const artifact = await loadBackendExport(directory, descriptor.language)
      if (artifact.id !== id || artifact.name !== descriptor.package.name || artifact.ecosystem !== descriptor.package.ecosystem) {
        throw new Error(`${id}: native export identity does not match descriptor`)
      }
      if (artifact.unlisted !== undefined && artifact.unlisted !== Boolean(descriptor.unlisted)) {
        throw new Error(`${id}: native export visibility does not match descriptor`)
      }
      item = { ...common, kind: descriptor.kind, layer: descriptor.layer, language: descriptor.language,
        package: { ...descriptor.package, version: artifact.version },
        api: { entrypoint: artifact.entrypoint, contractRef: artifact.contractRef } }
    } else {
      const pkg = descriptor.package
      if (pkg.ecosystem !== 'npm' || !/^@ancrel\/[a-z][a-z0-9-]*$/.test(pkg.name) ||
          (descriptor.api.importPath !== pkg.name && !descriptor.api.importPath.startsWith(pkg.name + '/'))) {
        throw new Error(`${id}: invalid frontend package or importPath`)
      }
      const dir = await realpath(join(root, 'packages/frontend', pkg.name.slice('@ancrel/'.length)))
      const identity = { layer: descriptor.layer, language: descriptor.language }
      if (descriptor.kind === 'react-component') {
        const { api, declaration, version } = extract(dir, descriptor.api)
        // tsc preserves component directories in dist. The recipe lives beside the corresponding source module.
        const subdir = relative(join(dir, 'dist'), dirname(declaration))
        const css = await readFile(join(dir, 'src', subdir, basename(subdir) + '.css'), 'utf8')
        states[id] = ['default', ...['hover', 'focus-visible', 'active'].filter(s => css.includes(':' + s)),
          ...['disabled', 'loading'].filter(s => api.props.some(p => p.name === s) || css.includes(':' + s) || css.includes('data-' + s))]
        graph ??= await readTokenGraph(tokenDir)
        const { closure } = extractTokenDependencies(css, tokens, graph)
        item = { ...common, ...identity, kind: descriptor.kind, api, tokenDependencies: closure, package: { ...pkg, version } }
      } else {
        const { api, version } = extract(dir, descriptor.api)
        item = { ...common, ...identity, kind: descriptor.kind, api, package: { ...pkg, version } }
      }
    }
    validateSchema('registry-item', item, id)
    if (item.unlisted) unlistedItems.push(item)
    else items.push(item)
  }
  return { release, baseUrl: `${origin.origin}/v/${release}/`, items, unlistedItems, tokens, contexts, states, nav }
}
