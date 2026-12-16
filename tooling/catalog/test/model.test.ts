import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadGoExport } from '../src/adapters/go.js'
import { loadRustExport } from '../src/adapters/rust.js'
import { loadPythonExport } from '../src/adapters/python.js'
import { loadTypeScriptExport } from '../src/adapters/ts.js'
import { loadDescriptors } from '../src/descriptor.js'
import { buildReleaseModel } from '../src/model.js'
import { validateSchema } from '../src/schemas.js'
import { code, fixture, ime, root, status, tokens } from './data.js'

describe('source catalog to release model', () => {
  let repo: string
  const put = async (path: string, data: string | object) => {
    const file = join(repo, path)
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, typeof data === 'string' ? data : JSON.stringify(data))
  }
  beforeAll(async () => {
    // Vite resolves the dynamically imported token module within its workspace filesystem boundary.
    const cache = join(root, '.turbo')
    await mkdir(cache, { recursive: true })
    repo = await mkdtemp(join(cache, 'ancrel-model-'))
    for (const name of ['tokens', 'ui', 'workspace']) {
      const pkg = 'packages/frontend/' + name
      await cp(join(root, pkg, 'dist'), join(repo, pkg, 'dist'), { recursive: true })
      await cp(join(root, pkg, 'package.json'), join(repo, pkg, 'package.json'))
      if (name !== 'tokens') await symlink(join(root, pkg, 'node_modules'), join(repo, pkg, 'node_modules'))
    }
    await cp(join(root, fixture), join(repo, fixture), { recursive: true })
    for (const d of [tokens, status, ime]) {
      await put('catalog/items/' + d.id + '.json', d)
      await put(d.docs, '# Example')
    }
    await put(status.examples[0].entry, code)
    await put('content/start/install.mdx', '# Install')
    await put('packages/frontend/ui/src/status-badge/status-badge.css', '.x{padding:var(--ac-sys-space-inset)}')
    const size = { $type: 'dimension', $value: { value: 2, unit: 'px' } }
    const alias = ($value: string) => ({ $type: 'dimension', $value })
    await put('packages/frontend/tokens/src/ref.tokens.json', { ref: { size, compact: size } })
    await put('packages/frontend/tokens/src/sys.tokens.json', { sys: { space: { inset: alias('{ref.size}') } } })
    await put('packages/frontend/tokens/src/comp.tokens.json', { comp: { gap: alias('{sys.space.inset}') } })
    await put('packages/frontend/tokens/src/contexts/density.compact.json', { sys: { space: { inset: alias('{ref.compact}') } } })
  })
  afterAll(async () => { if (repo) await rm(repo, { recursive: true, force: true }) })

  it('builds all four branches from inputs and isolates the unlisted backend item', async () => {
    const directory = join(repo, fixture)
    const model = await buildReleaseModel({ root: repo, origin: 'https://catalog.example', release: '0.2.0',
      descriptorFiles: [join(directory, 'descriptor.json')], backendDirectories: { 'be.example-queue': directory } })
    expect(model.baseUrl).toBe('https://catalog.example/v/0.2.0/')
    expect(model.items.map(i => i.id)).toEqual(['fe.ime', 'fe.status-badge', 'fe.tokens'])
    expect(model.items.map(i => i.kind)).toEqual(['library', 'react-component', 'design-tokens'])
    expect(model.unlistedItems).toHaveLength(1)
    expect(model.unlistedItems[0]).toMatchObject({ id: 'be.example-queue', unlisted: true, language: 'go', stability: 'experimental',
      package: { ecosystem: 'go' }, api: { contractRef: 'raw/backend/example-queue.md' } })
    for (const item of [...model.items, ...model.unlistedItems]) validateSchema('registry-item', item)
    const badge = model.items[1]
    expect(badge).toMatchObject({ tokenDependencies: ['ref.compact', 'ref.size', 'sys.space.inset'], package: { version: '0.5.0' } })
    expect(badge.examples[0].code).toBe(code)
    expect(model.nav.map(page => page.slug)).toEqual(['frontend/ime', 'frontend/status-badge', 'frontend/tokens', 'start/install'])
    expect(model.nav.find(page => page.itemId === status.id)?.editableProps).toEqual(['status', 'label'])
    expect(model.tokens.some(t => t.path === 'sys.space.inset')).toBe(true)
  })
  it('detects duplicate IDs and missing docs or example entry files', async () => {
    const directory = join(repo, 'duplicates')
    await put('duplicates/a.json', status)
    await put('duplicates/b.json', status)
    await expect(loadDescriptors(repo, directory)).rejects.toThrow(/Duplicate catalog id: fe.status-badge/)
    await put('duplicates/b.json', { ...ime, docs: 'absent.mdx' })
    await expect(loadDescriptors(repo, directory)).rejects.toThrow(/absent.mdx/)
    await put('duplicates/b.json', { ...ime, examples: [{ ...ime.examples[0], entry: 'absent.tsx' }] })
    await expect(loadDescriptors(repo, directory)).rejects.toThrow(/absent.tsx/)
  })
  it('discovers BottomSheet and ChipBar CSS beside the modules exported through the UI barrel', async () => {
    const ui = 'packages/frontend/ui'
    const barrel = ui + '/dist/index.d.ts'
    const original = await readFile(join(repo, barrel), 'utf8')
    const components = [['bottom-sheet', 'BottomSheet'], ['chip-bar', 'ChipBar']]
    for (const [slug, symbol] of components) {
      await put('components/' + slug + '.json', { ...status, id: 'fe.' + slug, api: { ...status.api, symbol } })
      await put(`${ui}/dist/${slug}/index.d.ts`, `export declare function ${symbol}(props: { label: string }): unknown`)
      await put(`${ui}/src/${slug}/${slug}.css`, '.x{padding:var(--ac-sys-space-inset)}')
    }
    try {
      await put(barrel, components.map(([slug]) => `export * from './${slug}/index.js'`).join('\n'))
      const model = await buildReleaseModel({ root: repo, origin: 'https://catalog.example', release: '0.4.4',
        descriptorDirectory: join(repo, 'components') })
      expect(model.items).toMatchObject(components.map(([slug, symbol]) => ({
        id: 'fe.' + slug, api: { symbol, typeRef: `api/ui/${slug}/index.d.ts` },
        tokenDependencies: ['ref.compact', 'ref.size', 'sys.space.inset'],
      })))
    } finally { await put(barrel, original) }
  })
  it('loads native artifacts for all four ecosystems and rejects mismatched adapters', async () => {
    const directory = join(repo, fixture)
    const artifact = await loadGoExport(directory)
    expect(artifact.testCommand).toBe('go test -race ./...')
    await expect(loadRustExport(directory)).rejects.toThrow(/expected language rust/)
    for (const [loader, language, ecosystem] of [
      [loadTypeScriptExport, 'typescript', 'npm'], [loadRustExport, 'rust', 'cargo'], [loadPythonExport, 'python', 'pypi'],
    ] as const) {
      await put('native/ancrel.export.json', { ...artifact, language, ecosystem })
      expect((await loader(join(repo, 'native'))).ecosystem).toBe(ecosystem)
    }
    const raw = JSON.parse(await readFile(join(directory, 'ancrel.export.json'), 'utf8'))
    delete raw.testCommand
    await put('native/ancrel.export.json', raw)
    await expect(loadGoExport(join(repo, 'native'))).rejects.toThrow(/testCommand/)
  })
})
