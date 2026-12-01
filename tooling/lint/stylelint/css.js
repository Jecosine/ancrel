import { transform, transformStyleAttribute } from 'lightningcss'

// Parse the original value as a custom property. Parsing a typed shorthand
// would normalize away authored literals such as rgb() and expand defaults.
const parsed = new WeakMap()
export function values(decl) {
  if (!parsed.has(decl)) {
    // Keep the authored operands of color-combining functions. Otherwise
    // Lightning CSS can fold transparent/currentColor into a numeric color.
    const value = decl.value.replace(/(?<![\w-])(?:light-dark|color-mix)(?=\()/gi, 'ac-inspect-$&')
    transformStyleAttribute({
      code: Buffer.from('--value: ' + value),
      visitor: { Declaration({ value }) { parsed.set(decl, value.value) } },
    })
  }
  return parsed.get(decl) ?? []
}

export function* nodes(tree) {
  if (!tree || typeof tree !== 'object') return
  if (tree.type) yield tree
  for (const child of Object.values(tree)) yield* nodes(child)
}

const keywordColors = new Map()
function isRawKeyword(name, forced) {
  name = name.toLowerCase()
  if (['inherit', 'currentcolor', 'transparent'].includes(name)) return false
  if (!keywordColors.has(name)) {
    let kind
    transformStyleAttribute({
      code: Buffer.from('color: ' + name),
      visitor: { Declaration({ property, value }) {
        if (property === 'color') kind = typeof value === 'string' ? 'system' : 'color'
      } },
    })
    keywordColors.set(name, kind)
  }
  const kind = keywordColors.get(name)
  return kind === 'color' || (kind === 'system' && !forced)
}

function requiresForced(condition) {
  if (condition?.type === 'operation') {
    return condition.operator === 'and'
      ? condition.conditions.some(requiresForced)
      : condition.conditions.every(requiresForced)
  }
  const feature = condition?.value
  return condition?.type === 'feature' && feature.name === 'forced-colors' && feature.value?.value === 'active'
}

function inForcedColors(decl) {
  for (let parent = decl.parent; parent; parent = parent.parent) {
    if (parent.type !== 'atrule' || parent.name.toLowerCase() !== 'media') continue
    let forced = false
    transform({
      filename: 'query.css',
      code: Buffer.from('@media ' + parent.params + ' {}'),
      visitor: { Rule: { media({ value }) {
        forced = value.query.mediaQueries.every(q => q.qualifier !== 'not' && requiresForced(q.condition))
      } } },
    })
    if (forced) return true
  }
  return false
}

export function hasRawColor(decl) {
  const forced = inForcedColors(decl)
  for (const node of nodes(values(decl))) {
    if (node.type === 'color' || (node.type === 'unresolved-color' && node.value.type !== 'light-dark')) return true
    if (node.type === 'function' && /^(?:rgba?|hsla?|oklch)$/i.test(node.value.name)) return true
    if (node.type === 'token' && node.value.type === 'ident' && isRawKeyword(node.value.value, forced)) return true
  }
  return false
}

const cssWide = new Set(['inherit', 'initial', 'unset', 'revert', 'revert-layer'])
function approved(node, calc, prop) {
  if (node.type === 'var') {
    return /^--ac-(sys|comp)-/.test(node.value.name.ident) &&
      (node.value.fallback ?? []).every(token => approved(token, calc, prop))
  }
  if (node.type === 'function' && node.value.name.toLowerCase() === 'calc') {
    const args = node.value.arguments
    return (calc || [...nodes(args)].some(n => n.type === 'var')) && args.every(n => approved(n, true, prop))
  }
  if (node.type !== 'token') return false
  const { type, value } = node.value
  if (type === 'white-space' || type === 'comment') return true
  if (type === 'number') return calc || value === 0
  if (calc) return ['parenthesis-block', 'close-parenthesis'].includes(type) || (type === 'delim' && '+-*/'.includes(value))
  if (type === 'percentage') return value === 1
  if (type === 'delim' && value === '/') return prop === 'border-radius'
  if (type !== 'ident') return false
  const word = value.toLowerCase()
  return cssWide.has(word) || (word === 'auto' && prop.startsWith('margin')) ||
    (word === 'normal' && (prop.endsWith('gap') || prop === 'line-height'))
}

export function hasRawDimension(decl) {
  const prop = decl.prop.toLowerCase()
  if (prop.startsWith('border') && !prop.endsWith('radius')) {
    return values(decl).some(node => {
      if (node.type === 'length') return node.value.unit !== 'px' || node.value.value !== 1
      if (node.type === 'token' && ['thin', 'medium', 'thick'].includes(node.value.value)) return true
      // A border shorthand can also carry a style and a color.
      if (!prop.endsWith('-width') && !(node.type === 'function' && node.value.name.toLowerCase() === 'calc')) return false
      return !approved(node, false, prop)
    })
  }
  return !values(decl).every(node => approved(node, false, prop))
}

export function globalSelector(rule) {
  if (rule.parent.type === 'atrule' && /keyframes$/i.test(rule.parent.name)) return false
  let global = false
  transform({
    filename: 'selector.css',
    code: Buffer.from(rule.selector + ' {}'),
    visitor: { Selector(selector) {
      for (const part of nodes(selector)) {
        if (part.type === 'type' || part.type === 'universal' || (part.type === 'pseudo-class' && part.kind === 'root')) global = true
      }
    } },
  })
  return global
}
