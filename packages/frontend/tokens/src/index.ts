import type { Theme, Density, Appearance, Accent, SysTokenPath, CompTokenPath, TokenIndexEntry } from './types.js'
import { cssVarName } from './names.js'

export type { Theme, Density, Appearance, Accent, SysTokenPath, CompTokenPath, TokenIndexEntry } from './types.js'
export { cssVarName } from './names.js'

export const THEMES: readonly Theme[] = ['dark', 'light']
export const DENSITIES: readonly Density[] = ['compact', 'comfortable', 'spacious']
export const APPEARANCES: readonly Appearance[] = ['crisp', 'soft']
export const ACCENTS: readonly Accent[] = ['mono', 'teal', 'indigo', 'amber', 'rose']
export const DEFAULT_CONTEXT: { theme: 'dark'; density: 'comfortable' } = {
  theme: 'dark',
  density: 'comfortable',
}

export function cssVar(path: SysTokenPath | CompTokenPath): `var(--ac-${string})` {
  return `var(${cssVarName(path)})`
}

// Replaced at bundle time after all four contexts pass the contrast gate.
declare const __ANCREL_TOKEN_INDEX__: readonly TokenIndexEntry[]
export const tokenIndex: readonly TokenIndexEntry[] = __ANCREL_TOKEN_INDEX__
