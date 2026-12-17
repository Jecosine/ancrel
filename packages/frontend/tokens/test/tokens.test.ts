import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { cssVar, cssVarName, DEFAULT_CONTEXT, DENSITIES, THEMES, tokenIndex } from '@ancrel/tokens'
import preset from '@ancrel/tokens/tailwind-v3'
import { publicPaths } from '../src/manifest.ts'
import { cssValue } from '../scripts/values.ts'
import { contrastReport } from '../scripts/contrast.ts'
import type { Contexts } from '../scripts/resolve.ts'

const read = (name: string) => JSON.parse(readFileSync(new URL('../dist/' + name, import.meta.url), 'utf8'))
const require = createRequire(import.meta.url)

describe('published tokens', () => {
  it('exports every frozen semantic path and slot once, with a reversible CSS name', () => {
    expect(DEFAULT_CONTEXT).toEqual({ theme: 'dark', density: 'comfortable' })
    expect(cssVar('sys.surface.panel')).toBe('var(--ac-sys-surface-panel)')
    expect(cssVarName('comp.rail.width')).toBe('--ac-comp-rail-width')
    expect(tokenIndex.map(e => e.path)).toEqual([...publicPaths].sort())
    expect(DENSITIES).toEqual(['compact', 'comfortable', 'spacious'])
    const contexts = THEMES.flatMap(t => DENSITIES.map(d => `${t}/${d}`)).sort()
    for (const entry of tokenIndex) expect(Object.keys(entry.values).sort()).toEqual(contexts)
    const names = tokenIndex.map(e => e.cssVar)
    expect(new Set(names).size).toBe(names.length)
    expect(read('allowlist.json').vars).toEqual(names.sort())
    expect(names.every(n => /^--ac-(sys|comp)-/.test(n))).toBe(true)
  })

  it('publishes self-contained DTCG files matching every CSS index value', () => {
    const manifest = read('dtcg/index.json')
    expect(manifest.default).toBe('dark/comfortable')
    expect(manifest.contexts).toHaveLength(6)
    expect(manifest.axes).toMatchObject({ appearance: ['crisp', 'soft'], accent: ['mono', 'teal', 'indigo', 'amber', 'rose'] })
    for (const t of THEMES) for (const d of DENSITIES) {
      const file = t + '-' + d + '.json'
      expect(manifest.contexts).toContainEqual({ theme: t, density: d, file })
      const tree = read('dtcg/' + file)
      for (const entry of tokenIndex) {
        const leaf = entry.path.split('.').reduce((group, key) => group[key], tree)
        expect(leaf.$type).toBe(entry.type)
        expect(cssValue(entry.path, leaf)).toBe(entry.values[`${t}/${d}`])
      }
    }
  })

  it('publishes equivalent v3 presets and scoped v4 mappings', () => {
    expect(require('@ancrel/tokens/tailwind-v3')).toEqual(preset)
    expect(preset.theme.extend.colors.ac.panel).toBe(cssVar('sys.surface.panel'))
    expect(preset.theme.extend.spacing['ac-inset']).toBe(cssVar('sys.space.inset'))
    const css = readFileSync(require.resolve('@ancrel/tokens/tailwind-v4.css'), 'utf8')
    expect(css).toContain('@theme inline {')
    expect(css).toContain('--color-ac-panel: var(--ac-sys-surface-panel)')
    expect(css).toContain('--spacing-ac-inset: var(--ac-sys-space-inset)')
    const { tailwind } = read('allowlist.json')
    for (const version of ['v3', 'v4']) {
      expect(tailwind[version]).toEqual([...new Set(tailwind[version])].sort())
      expect(tailwind[version]).toEqual(expect.arrayContaining(['bg-ac-panel', 'p-ac-inset']))
    }
  })
})

describe('WCAG contrast', () => {
  it('checks the documented roles for every context and applies each category threshold', () => {
    const report = read('reports/contrast.json')
    expect(report.failures).toEqual([])
    expect(report.passed).toBe(report.pairs.length)
    const pairs = JSON.parse(readFileSync(new URL('../src/contrast-pairs.json', import.meta.url), 'utf8'))
    const requiredPairs: string[][] = []
    for (const surface of ['canvas', 'chrome', 'panel', 'raised', 'overlay', 'sunken']) {
      for (const ink of ['primary', 'secondary', 'muted']) requiredPairs.push(['ink.' + ink, 'surface.' + surface, 'text'])
      requiredPairs.push(['action.focus', 'surface.' + surface, 'non-text'])
    }
    for (const tone of ['success', 'warning', 'danger', 'info']) {
      for (const bg of ['status.' + tone + '.bg', 'surface.panel']) requiredPairs.push(['status.' + tone + '.fg', bg, 'text'])
    }
    requiredPairs.push(['action.accentInk', 'action.accent', 'text'],       ['ink.primary', 'action.hover', 'text'], ['ink.primary', 'action.selected', 'text'])
    // Translucent tones are checked over an opaque backdrop, so `composite` may be present.
    for (const [fg, bg, kind] of requiredPairs) {
      expect(pairs.some((p: { fg: string; bg: string; kind: string }) => p.fg === 'sys.' + fg && p.bg === 'sys.' + bg && p.kind === kind)).toBe(true)
    }
    // 6 theme/density contexts plus every non-default appearance x accent pairing in both themes.
    expect(report.pairs).toHaveLength((6 + 2 * (2 * 5 - 1)) * pairs.length)
    for (const accent of ['teal', 'indigo', 'amber', 'rose']) {
      for (const theme of ['dark', 'light']) {
        const context = theme + '/comfortable/soft/' + accent
        expect(report.pairs.some((p: { context: string; fg: string }) => p.context === context && p.fg === 'sys.accent.ink')).toBe(true)
      }
    }
    for (const row of report.pairs) {
      expect(row.required).toBe(row.kind === 'text' ? 4.5 : 3)
      expect(row.ratio).toBeGreaterThanOrEqual(row.required)
    }
  })

  it('composites the background first, then the foreground before linearizing sRGB', () => {
    const contexts: Contexts = new Map([['light/compact', new Map(
      [['white', 1, 1], ['veil', 0, 0.5], ['ink', 0, 0.5]].map(([name, c, alpha]) => [
        String(name), { $type: 'color', $value: { colorSpace: 'srgb', components: [c, c, c], alpha } },
      ]),
    )]])
    const pair = { fg: 'ink', bg: 'veil', kind: 'text' }
    expect(() => contrastReport(contexts, [pair])).toThrow(/opaque backdrop/)
    const report = contrastReport(contexts, [{ ...pair, composite: ['white'] }])
    expect(report.failures).toHaveLength(1)
    expect(report.pairs[0].ratio).toBeCloseTo(2.616, 2)
  })
})
