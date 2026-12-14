export type Theme = 'dark' | 'light'
export type Density = 'compact' | 'comfortable'

export type { SysTokenPath, CompTokenPath } from './manifest.js'

export interface TokenIndexEntry {
  path: string
  cssVar: `--ac-${string}`
  type: 'color' | 'dimension' | 'duration' | 'fontFamily' | 'fontWeight' | 'number' | 'shadow' | 'cubicBezier'
  values: Record<`${Theme}/${Density}`, string>
}
