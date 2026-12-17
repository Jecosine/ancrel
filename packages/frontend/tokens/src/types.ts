export type Theme = 'dark' | 'light'
export type Density = 'compact' | 'comfortable' | 'spacious'
export type Appearance = 'crisp' | 'soft'
export type Accent = 'mono' | 'teal' | 'indigo' | 'amber' | 'rose'

export type { SysTokenPath, CompTokenPath } from './manifest.js'

export interface TokenIndexEntry {
  path: string
  cssVar: `--ac-${string}`
  type: 'color' | 'dimension' | 'duration' | 'fontFamily' | 'fontWeight' | 'number' | 'shadow' | 'cubicBezier'
  values: Record<`${Theme}/${Density}`, string>
}
