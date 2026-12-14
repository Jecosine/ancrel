import { describe, expect, it } from 'vitest'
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
  it.each(['0.4.4', '0.4.4+build.2', '0.4.10', '0.5.0', '1.0.0'])('requires the expanded catalog for %s', version => {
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
