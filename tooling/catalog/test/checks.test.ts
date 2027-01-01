import { describe, expect, it } from 'vitest'
import { DEFAULT_RELEASE, resolveReleaseVersion } from '../release.mjs'
import { checkCatalogMinimums } from '../src/verify/checks.js'

const frontend = (id: string) => ({ id, layer: 'frontend' as const })
const backend = (id: string) => ({ id, layer: 'backend' as const })
const legacy = [
  ...['be.task-runtime', 'be.rsi-kernel', 'be.rsi-studio-template', 'be.rsi-evolution', 'be.rsi-solver-starter'].map(backend),
  ...['fe.math', 'fe.nav-tree'].map(frontend),
  ...Array.from({ length: 32 }, (_, i) => frontend('fe.example-' + i)),
]
const current = [...legacy, frontend('fe.bottom-sheet'), frontend('fe.chip-bar')]

describe('release catalog minimums', () => {
  it('keeps the 0.4.3 catalog valid and still requires NavTree and 34 frontend entries', () => {
    expect(() => checkCatalogMinimums('0.4.3', legacy)).not.toThrow()
    expect(() => checkCatalogMinimums('0.4.3', legacy.slice(0, -1))).toThrow(/34 public frontend/)
    expect(() => checkCatalogMinimums('0.4.3', legacy.map(d =>
      d.id === 'fe.nav-tree' ? frontend('fe.other') : d))).toThrow(/fe.nav-tree/)
  })
  it.each(['0.4.4', '0.4.4+build.2', '0.4.10', '0.5.0-rc.1'])('requires the expanded catalog for %s', version => {
    expect(() => checkCatalogMinimums(version, current)).not.toThrow()
    expect(() => checkCatalogMinimums(version, legacy)).toThrow(/36 public frontend/)
    expect(() => checkCatalogMinimums(version, [...current.slice(0, -1), backend('be.extra')])).toThrow(/36 public frontend/)
    expect(() => checkCatalogMinimums(version, [...current.filter(d => d.id !== 'be.rsi-evolution'),
      frontend('fe.extra')])).toThrow(/five public backend/)
    for (const id of ['fe.nav-tree', 'fe.bottom-sheet', 'fe.chip-bar']) {
      expect(() => checkCatalogMinimums(version, current.map(d => d.id === id ? frontend('fe.other') : d)))
        .toThrow(id)
    }
  })
  it('distinguishes prereleases from build metadata without weakening historical checks', () => {
    expect(() => checkCatalogMinimums('0.4.4-rc.1', legacy)).not.toThrow()
    expect(() => checkCatalogMinimums('0.4.3-rc.1', legacy.slice(0, -1))).toThrow(/34 public frontend/)
    expect(() => checkCatalogMinimums('0.4.5-rc.1', legacy)).toThrow(/36 public frontend/)
  })
})

it('uses the canonical default and honors explicit releases', () => {
  expect(resolveReleaseVersion({})).toBe(DEFAULT_RELEASE)
  for (const version of ['0.4.3', '0.4.4']) expect(resolveReleaseVersion({ ANCREL_RELEASE: version })).toBe(version)
  expect(() => resolveReleaseVersion({ ANCREL_RELEASE: '../invalid' })).toThrow(/Invalid ANCREL_RELEASE/)
})

it.each(['0.5.0', '0.5.0+build.1', '0.6.0-rc.1'])('requires all seven new components and 43 frontend entries for %s', version => {
  const additions = ['code-block', 'split-button', 'steps', 'domain-bar', 'page-outline', 'metadata-strip', 'showcase-stage']
  const expanded = [...current, ...additions.map(name => frontend('fe.' + name))]
  expect(expanded).toHaveLength(48)
  expect(() => checkCatalogMinimums(version, expanded)).not.toThrow()
  expect(() => checkCatalogMinimums(version, current)).toThrow(/43 public frontend/)
  expect(() => checkCatalogMinimums(version, [...expanded.slice(0, -1), backend('be.extra')])).toThrow(/43 public frontend/)
  for (const name of additions) {
    expect(() => checkCatalogMinimums(version, expanded.map(d => d.id === 'fe.' + name ? frontend('fe.other') : d))).toThrow(name)
  }
})

const models = ['model-picker', 'provider-config-form', 'provider-connection-tester', 'provider-manager', 'model-role-matrix']
const withModels = [...current, ...['code-block', 'split-button', 'steps', 'domain-bar', 'page-outline',
  'metadata-strip', 'showcase-stage', ...models].map(name => frontend('fe.' + name))]

it.each(['0.6.0', '0.7.0'])('requires the model suite in %s', version => {
  expect(withModels).toHaveLength(53)
  expect(() => checkCatalogMinimums(version, withModels)).not.toThrow()
  expect(() => checkCatalogMinimums(version, withModels.slice(0, -1))).toThrow(/48 public frontend/)
  for (const name of models) {
    expect(() => checkCatalogMinimums(version, withModels.map(d => d.id === 'fe.' + name ? frontend('fe.other') : d))).toThrow(name)
  }
})

it.each(['0.8.0', '0.9.0-rc.1'])('requires layout and 49 frontend entries in %s', version => {
  expect(() => checkCatalogMinimums(version, withModels)).toThrow(/49 public frontend/)
  expect(() => checkCatalogMinimums(version, [...withModels, frontend('fe.other')])).toThrow(/fe.layout/)
  expect(() => checkCatalogMinimums(version, [...withModels, frontend('fe.layout')])).not.toThrow()
})

it.each(['0.9.0', '0.10.0-rc.1'])('requires all three controls and 52 frontend entries in %s', version => {
  const controls = ['fe.segmented-control', 'fe.choice-group', 'fe.slider']
  const expanded = [...withModels, frontend('fe.layout'), ...controls.map(id => frontend(id))]
  expect(() => checkCatalogMinimums(version, expanded)).not.toThrow()
  expect(() => checkCatalogMinimums(version, expanded.slice(0, -1))).toThrow(/52 public frontend/)
  for (const id of controls) {
    expect(() => checkCatalogMinimums(version, expanded.map(d => d.id === id ? frontend('fe.other') : d))).toThrow(id)
  }
})

it.each(['0.10.0', '0.11.0-rc.1'])('requires research-workflow and 6 backend entries in %s', version => {
  const v090 = [...withModels, frontend('fe.layout'), frontend('fe.segmented-control'),
    frontend('fe.choice-group'), frontend('fe.slider')]
  expect(() => checkCatalogMinimums(version, v090)).toThrow(/six public backend/)
  expect(() => checkCatalogMinimums(version, [...v090, backend('be.other')])).toThrow(/be\.research-workflow/)
  expect(() => checkCatalogMinimums(version, [...v090, backend('be.research-workflow')])).not.toThrow()
})

it.each(['0.11.0', '0.12.0-rc.1'])('requires all three workbench components and 55 frontend entries in %s', version => {
  const additions = ['fe.work-dispatch-tree', 'fe.collapsible-split', 'fe.scope-policy-matrix']
  const expanded = [...withModels, frontend('fe.layout'), frontend('fe.segmented-control'),
    frontend('fe.choice-group'), frontend('fe.slider'), backend('be.research-workflow'), ...additions.map(frontend)]
  expect(() => checkCatalogMinimums(version, expanded)).not.toThrow()
  expect(() => checkCatalogMinimums(version, expanded.slice(0, -1))).toThrow(/55 public frontend/)
  for (const id of additions) {
    expect(() => checkCatalogMinimums(version, expanded.map(d => d.id === id ? frontend('fe.other') : d))).toThrow(id)
  }
})

it.each(['0.12.0', '0.13.0-rc.1'])('requires RegionOverlay and 56 frontend entries in %s', version => {
  const previous = [...withModels, backend('be.research-workflow'), ...['fe.layout', 'fe.segmented-control',
    'fe.choice-group', 'fe.slider', 'fe.work-dispatch-tree', 'fe.collapsible-split', 'fe.scope-policy-matrix'].map(frontend)]
  expect(() => checkCatalogMinimums(version, previous)).toThrow(/56 public frontend/)
  expect(() => checkCatalogMinimums(version, [...previous, frontend('fe.other')])).toThrow(/fe\.region-overlay/)
  expect(() => checkCatalogMinimums(version, [...previous, frontend('fe.region-overlay')])).not.toThrow()
})

it.each(['0.13.0', '0.14.0', '1.0.0'])('requires Flow and 57 frontend entries in %s', version => {
  const previous = [...withModels, backend('be.research-workflow'), ...['fe.layout', 'fe.segmented-control',
    'fe.choice-group', 'fe.slider', 'fe.work-dispatch-tree', 'fe.collapsible-split', 'fe.scope-policy-matrix',
    'fe.region-overlay'].map(frontend)]
  expect(() => checkCatalogMinimums(version, previous)).toThrow(/57 public frontend/)
  expect(() => checkCatalogMinimums(version, [...previous, frontend('fe.other')])).toThrow(/fe\.flow/)
  expect(() => checkCatalogMinimums(version, [...previous, frontend('fe.flow')])).not.toThrow()
})
