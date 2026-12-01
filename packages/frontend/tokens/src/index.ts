import type { Theme, Density, SysTokenPath, CompTokenPath, TokenIndexEntry } from './types.js'

export type { Theme, Density, SysTokenPath, CompTokenPath, TokenIndexEntry } from './types.js'

export const THEMES: readonly Theme[] = ['dark', 'light']
export const DENSITIES: readonly Density[] = ['compact', 'comfortable']
export const DEFAULT_CONTEXT: { theme: 'dark'; density: 'comfortable' } = {
  theme: 'dark',
  density: 'comfortable',
}

export function cssVarName(path: SysTokenPath | CompTokenPath): `--ac-${string}` {
  return `--ac-${path.replaceAll('.', '-')}`
}

export function cssVar(path: SysTokenPath | CompTokenPath): `var(--ac-${string})` {
  return `var(${cssVarName(path)})`
}

// M0 publishes two representative tokens. The M1 compiler supplies the full index.
export const tokenIndex: readonly TokenIndexEntry[] = [
  {
    path: 'sys.space.inset',
    cssVar: cssVarName('sys.space.inset'),
    type: 'dimension',
    values: {
      'dark/comfortable': '0.75rem',
      'light/comfortable': '0.75rem',
      'dark/compact': '0.5rem',
      'light/compact': '0.5rem',
    },
  },
  {
    path: 'sys.surface.panel',
    cssVar: cssVarName('sys.surface.panel'),
    type: 'color',
    values: {
      'dark/comfortable': '#16161a',
      'dark/compact': '#16161a',
      'light/comfortable': '#ffffff',
      'light/compact': '#ffffff',
    },
  },
]
