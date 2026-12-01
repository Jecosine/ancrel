import { describe, expect, it } from 'vitest'
import { cssVar, cssVarName, DEFAULT_CONTEXT, DENSITIES, THEMES, tokenIndex } from '../src/index.js'

describe('public token namespace', () => {
  it('maps semantic paths and component slots to CSS variables', () => {
    expect(cssVarName('sys.surface.panel')).toBe('--ac-sys-surface-panel')
    expect(cssVar('comp.rail.width')).toBe('var(--ac-comp-rail-width)')
  })

  it('supplies each indexed token in each supported context', () => {
    expect(DEFAULT_CONTEXT).toEqual({ theme: 'dark', density: 'comfortable' })
    for (const token of tokenIndex) {
      for (const theme of THEMES) {
        for (const density of DENSITIES) expect(token.values[`${theme}/${density}`]).toBeTruthy()
      }
    }
  })
})
