import type { TokenIndexEntry } from '../src/types.js'
import type { Context, Contexts } from './resolve.ts'
import { cssValue } from './values.ts'
import type { Tokens } from './values.ts'

const root = ':where(:root)'
const scope = (axis: string, value: string) => `:where([data-${axis}="${value}"])`
const rule = (selector: string, lines: string[]) => `${selector} {\n  ${lines.join('\n  ')}\n}`
const media = (condition: string, css: string) => `@media (${condition}) {\n${css.replace(/^/gm, '  ')}\n}`

export interface AxisSpec {
  densities: readonly string[]
  appearances: readonly string[]
  accents: readonly string[]
  appearanceKeys: Set<string>
  accentKeys: Set<string>
  tint: Record<string, Tokens>
}

export function styles(
  index: TokenIndexEntry[], theme: Set<string>, density: Set<string>, defaults: Tokens,
  combos: Contexts, axes: AxisSpec,
) {
  // Appearance and accent keys are NOT declared by theme scopes. A theme scope re-declares every colour,
  // which would wipe an accent set on an ancestor. They are declared once per axis value with light-dark(),
  // which resolves against the nearest color-scheme, so any nesting of theme, appearance and accent composes.
  const axisKeys = new Set([...axes.appearanceKeys, ...axes.accentKeys])
  const declarations = (context: Context, include: (path: string) => boolean) =>
    index.filter(e => include(e.path) && !axisKeys.has(e.path)).map(e => `${e.cssVar}: ${e.values[context]};`)
  const themeDecl = (t: 'dark' | 'light') => [`color-scheme: ${t};`, ...declarations(`${t}/comfortable`, p => theme.has(p))]
  const densityScopes = [root, ...axes.densities.map(d => scope('density', d))].join(', ')
  const zero = cssValue('ref.duration.ms0', defaults.get('ref.duration.ms0')!)
  const hit = cssValue('ref.space.px44', defaults.get('ref.space.px44')!)
  const body = cssValue('ref.space.px16', defaults.get('ref.space.px16')!)
  const floor = [
    `--ac-sys-size-hitTarget: max(${hit}, 44px);`,
    `--ac-comp-split-handle-hitArea: max(${hit}, 44px);`,
    `--ac-sys-type-body-size: max(${body}, 16px);`,
  ]
  const byPath = new Map(index.map(e => [e.path, e]))
  const axisDecl = (keys: Set<string>, context: (theme: 'dark' | 'light') => string) =>
    [...keys].sort().map(path => {
      const entry = byPath.get(path)!
      const dark = cssValue(path, combos.get(context('dark'))!.get(path)!)
      const light = cssValue(path, combos.get(context('light'))!.get(path)!)
      if (entry.type === 'color' && dark !== light) return `${entry.cssVar}: light-dark(${light}, ${dark});`
      return `${entry.cssVar}: ${dark};`
    })
  const axisRules = [
    ...['crisp', ...axes.appearances.filter(a => a !== 'crisp')].map(value => rule(
      value === 'crisp' ? `${root}, ${scope('appearance', value)}` : scope('appearance', value),
      axisDecl(axes.appearanceKeys, t => value === 'crisp' ? `${t}/comfortable` : `${t}/comfortable/${value}/mono`),
    )),
    ...axes.accents.map(value => rule(
      value === 'mono' ? `${root}, ${scope('accent', value)}` : scope('accent', value),
      axisDecl(axes.accentKeys, t => value === 'mono' ? `${t}/comfortable` : `${t}/comfortable/crisp/${value}`),
    )),
  ]
  // Soft + a chromatic accent tints dark surfaces. A compound selector keeps mono and crisp neutral, and
  // `data-surface-tint="neutral"` opts out. light-dark() leaves light surfaces untouched.
  const tintRules = Object.entries(axes.tint).map(([value, overrides]) => rule(
    `:where([data-appearance="soft"][data-accent="${value}"]:not([data-surface-tint="neutral"]))`,
    [...overrides.keys()].sort().map(path => {
      const entry = byPath.get(path)!
      const dark = cssValue(path, combos.get(`dark/comfortable/soft/${value}`)!.get(path)!)
      const light = cssValue(path, combos.get(`light/comfortable/soft/${value}`)!.get(path)!)
      return `${entry.cssVar}: light-dark(${light}, ${dark});`
    }),
  ))
  const tokens = [
    rule(root, declarations('dark/comfortable', p => !theme.has(p) && !density.has(p))),
    rule(`${root}, ${scope('theme', 'dark')}`, themeDecl('dark')),
    rule(scope('theme', 'light'), themeDecl('light')),
    rule(`${root}, ${scope('density', 'comfortable')}`, declarations('dark/comfortable', p => density.has(p))),
    rule(scope('density', 'compact'), declarations('dark/compact', p => density.has(p))),
    rule(scope('density', 'spacious'), declarations('dark/spacious', p => density.has(p))),
    ...axisRules,
    ...tintRules,
    media('pointer: coarse', rule(densityScopes, floor)),
    rule(`${scope('density', 'touch')}, :where([data-ac-touch="on"])`, floor),
    media('prefers-reduced-motion: reduce', rule(root, index.filter(e => e.type === 'duration').map(e => `${e.cssVar}: ${zero};`))),
  ]
  // The bridge owns the full theme axis only. Root data-density and user motion preferences still apply.
  const bridge = [
    rule(':where(html:not([data-theme]))', themeDecl('light')),
    rule(':where(html.dark:not([data-theme]))', themeDecl('dark')),
  ]
  return { tokens: tokens.join('\n\n') + '\n', bridge: bridge.join('\n\n') + '\n' }
}
