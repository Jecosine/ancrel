import type { TokenIndexEntry } from '../src/types.js'
import type { Context } from './resolve.ts'
import { cssValue } from './values.ts'
import type { Tokens } from './values.ts'

const root = ':where(:root)'
const scope = (axis: string, value: string) => `:where([data-${axis}="${value}"])`
const rule = (selector: string, lines: string[]) => `${selector} {\n  ${lines.join('\n  ')}\n}`
const media = (condition: string, css: string) => `@media (${condition}) {\n${css.replace(/^/gm, '  ')}\n}`

export function styles(index: TokenIndexEntry[], theme: Set<string>, density: Set<string>, defaults: Tokens) {
  const declarations = (context: Context, include: (path: string) => boolean) =>
    index.filter(e => include(e.path)).map(e => `${e.cssVar}: ${e.values[context]};`)
  const themeDecl = (t: 'dark' | 'light') => [`color-scheme: ${t};`, ...declarations(`${t}/comfortable`, p => theme.has(p))]
  const densityScopes = [root, scope('density', 'comfortable'), scope('density', 'compact')].join(', ')
  const zero = cssValue('ref.duration.ms0', defaults.get('ref.duration.ms0')!)
  const hit = cssValue('ref.space.px44', defaults.get('ref.space.px44')!)
  const body = cssValue('ref.space.px16', defaults.get('ref.space.px16')!)
  const floor = [
    `--ac-sys-size-hitTarget: max(${hit}, 44px);`,
    `--ac-comp-split-handle-hitArea: max(${hit}, 44px);`,
    `--ac-sys-type-body-size: max(${body}, 16px);`,
  ]
  const touch = '[data-ac-touch="auto"]'
  const touchScopes = ['', '[data-density]', ' [data-density="compact"]', ' [data-density="comfortable"]']
    .map(suffix => `:where(${touch}${suffix})`).join(', ')
  const tokens = [
    rule(root, declarations('dark/comfortable', p => !theme.has(p) && !density.has(p))),
    rule(`${root}, ${scope('theme', 'dark')}`, themeDecl('dark')),
    rule(scope('theme', 'light'), themeDecl('light')),
    rule(`${root}, ${scope('density', 'comfortable')}`, declarations('dark/comfortable', p => density.has(p))),
    rule(scope('density', 'compact'), declarations('dark/compact', p => density.has(p))),
    media('pointer: coarse', rule(densityScopes, floor)),
    media('width < 768px', rule(densityScopes, floor)),
    rule(touchScopes, floor),
    rule(scope('density', 'touch'), floor),
    media('prefers-reduced-motion: reduce', rule(root, index.filter(e => e.type === 'duration').map(e => `${e.cssVar}: ${zero};`))),
  ]
  // The bridge owns the full theme axis only. Root data-density and user motion preferences still apply.
  const bridge = [
    rule(':where(html:not([data-theme]))', themeDecl('light')),
    rule(':where(html.dark:not([data-theme]))', themeDecl('dark')),
  ]
  return { tokens: tokens.join('\n\n') + '\n', bridge: bridge.join('\n\n') + '\n' }
}
