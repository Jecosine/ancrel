import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createApiExtractor, extractApi } from '../src/extract/api.js'
import { buildTokenGraph, extractTokenDependencies } from '../src/extract/tokens.js'
import { ime, root, status } from './data.js'

describe('declaration exports', () => {
  const ui = join(root, 'packages/frontend/ui')
  const workspace = join(root, 'packages/frontend/workspace')
  const extract = createApiExtractor()
  it('resolves component props through the built UI barrel and React.forwardRef', () => {
    const result = extract(ui, status.api)
    expect(result.declaration).toMatch(/\/dist\/status-badge\/index.d.ts$/)
    expect(result.api.props).toEqual(expect.arrayContaining([
      { name: 'status', type: 'Status', required: true }, { name: 'label', type: 'string', required: true },
      { name: 'icon', type: 'ReactNode', required: false },
    ]))
    expect(result.api.props.find(p => p.name === 'className')?.required).toBe(false)
  })
  it('reads the workspace public subpath and its type-only symbols', () => {
    expect(extract(workspace, ime.api).api.symbols).toEqual(ime.api.symbols)
    expect(extract(workspace, { importPath: '@ancrel/workspace', symbol: 'ResizableSplit' }).api.props.length).toBeGreaterThan(0)
    expect(() => extract(workspace, { ...ime.api, symbols: [...ime.api.symbols, 'Missing'] })).toThrow(/does not export Missing/)
    expect(() => extract(ui, { ...status.api, symbol: 'Absent' })).toThrow(/does not export Absent/)
  })
  it('merges every forwardRef overload without changing a legacy signature or nesting', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'ancrel-overloads-'))
    try {
      await symlink(join(ui, 'node_modules'), join(directory, 'node_modules'), 'junction')
      await mkdir(join(directory, 'dist'))
      await writeFile(join(directory, 'package.json'),
        JSON.stringify({ name: 'test', version: '1', exports: { '.': './dist/index.d.ts' } }))
      await writeFile(join(directory, 'dist/index.d.ts'), `
        import type { ForwardRefExoticComponent, ReactNode, RefAttributes } from 'react'
        type F<P> = ForwardRefExoticComponent<P & RefAttributes<HTMLDivElement>>
        interface Base {
          open: boolean
          /** @default 'right' */
          side?: 'right' | 'left'
          mode: 'legacy'
          render?: (id: 'a' | 'b') => string | number
        }
        interface Responsive {
          open: boolean
          side?: 'left' | "right" | 'bottom'
          /** @default 'legacy' */
          mode?: 'legacy' | 'studio'
          aboveComposer?: ReactNode
          render?: (id: 'a' | 'b') => string | number
        }
        export declare const Drawer: F<Responsive> & F<Base>
        export declare const Legacy: F<Base>
        export declare function Choice(props: { option: 'a | b' | 'c', a: string }): unknown
        export declare function Choice(props: { option: 'c' | 'd', b: number }): unknown
        export declare function Choice(props: { option: 'e', c: boolean }): unknown
      `)
      const props = (symbol: string) => extract(directory, { importPath: 'test', symbol }).api.props
      const legacy = props('Legacy')
      expect(legacy.find(p => p.name === 'side')).toEqual({
        name: 'side', type: "'right' | 'left'", required: false, default: "'right'",
      })
      const drawer = props('Drawer')
      expect(drawer.map(p => p.name)).toEqual(['aboveComposer', 'key', 'mode', 'open', 'ref', 'render', 'side'])
      expect(drawer).toEqual(expect.arrayContaining([
        { name: 'open', type: 'boolean', required: true },
        { name: 'side', type: `'left' | "right" | 'bottom'`, required: false, default: "'right'" },
        { name: 'mode', type: "'legacy' | 'studio'", required: false, default: "'legacy'" },
        { name: 'aboveComposer', type: 'ReactNode', required: false },
        { name: 'render', type: "(id: 'a' | 'b') => string | number", required: false },
      ]))
      expect(drawer.find(p => p.name === 'ref')).toEqual(legacy.find(p => p.name === 'ref'))
      expect(props('Choice')).toEqual([
        { name: 'a', type: 'string', required: false },
        { name: 'b', type: 'number', required: false },
        { name: 'c', type: 'boolean', required: false },
        { name: 'option', type: "'a | b' | 'c' | 'd' | 'e'", required: true },
      ])
    } finally { await rm(directory, { recursive: true, force: true }) }
  })
  it('uses only dist declarations and preserves raw types and JSDoc defaults', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'ancrel-api-'))
    try {
      await mkdir(join(directory, 'dist'))
      await mkdir(join(directory, 'src'))
      const writeExport = (types: string) => writeFile(join(directory, 'package.json'),
        JSON.stringify({ name: 'test', version: '1', exports: { '.': { types } } }))
      const ref = { importPath: 'test', symbol: 'Field' }
      await writeFile(join(directory, 'src/index.d.ts'), 'export const OnlyInSrc: string')
      await writeFile(join(directory, 'dist/index.d.ts'), [
        'interface Props {', '/** @default "small" */', 'size?: "small" | "big";', '}',
        'export declare function Field(props: Props): unknown;',
      ].join('\n'))
      await writeExport('./dist/index.d.ts')
      expect(extractApi(directory, ref).api.props).toEqual([
        { name: 'size', type: '"small" | "big"', required: false, default: '"small"' },
      ])
      expect(() => extractApi(directory, { ...ref, symbol: 'OnlyInSrc' })).toThrow(/does not export/)
      await writeExport('./src/index.d.ts')
      expect(() => extractApi(directory, ref)).toThrow(/inside dist/)
      await writeExport('./dist/index.d.ts')
      await writeFile(join(directory, 'dist/index.d.ts'), "export { OnlyInSrc } from '../src/index.js'")
      expect(() => extractApi(directory, { ...ref, symbol: 'OnlyInSrc' })).toThrow(/Expected a built declaration/)
    } finally { await rm(directory, { recursive: true, force: true }) }
  })
})

describe('CSS dependency closure', () => {
  const index = [{ cssVar: '--ac-comp-gap', path: 'comp.gap' }, { cssVar: '--ac-sys-size', path: 'sys.size' }]
  const dimension = ($value: unknown) => ({ $type: 'dimension', $value })
  const graph = buildTokenGraph([
    { ref: { a: dimension({ value: 1, unit: 'rem' }), b: dimension({ value: 2, unit: 'rem' }) } },
    { comp: { gap: dimension('{sys.size}') }, sys: { size: dimension('{ref.a}') } },
    { sys: { size: dimension('{ref.b}') } },
  ])
  it('parses nested var fallbacks, deduplicates uses and follows aliases across contexts', () => {
    const css = '.x { width: var(--host-size, var( /* comment */ --ac-comp-gap)); gap: var(--ac-comp-gap); content: "var(--ac-unknown)"; } /* var(--ac-unknown) */'
    expect(extractTokenDependencies(css, index, graph)).toEqual({
      direct: ['comp.gap'], closure: ['comp.gap', 'ref.a', 'ref.b', 'sys.size'],
    })
  })
  it('reports unknown CSS names and broken or cyclic aliases', () => {
    expect(() => extractTokenDependencies('.x{color:var(--ac-typo)}', index, graph)).toThrow(/Unknown CSS token --ac-typo/)
    const css = '.x{gap:var(--ac-comp-gap)}'
    const broken = new Map(graph)
    broken.delete('ref.a')
    expect(() => extractTokenDependencies(css, index, broken)).toThrow(/comp.gap -> sys.size -> ref.a/)
    broken.set('sys.size', new Set(['sys.size']))
    expect(() => extractTokenDependencies(css, index, broken)).toThrow(/cycle/)
  })
})
