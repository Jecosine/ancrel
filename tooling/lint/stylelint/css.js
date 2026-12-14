import { readdirSync, readFileSync } from 'node:fs'
import { transform, transformStyleAttribute } from 'lightningcss'
import { colorKeyword, inForcedColors } from './color-context.js'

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

export function hasRawColor(decl) {
  const forced = inForcedColors(decl)
  for (const node of nodes(values(decl))) {
    if (node.type === 'color' || (node.type === 'unresolved-color' && node.value.type !== 'light-dark')) return true
    if (node.type === 'function' && /^(?:rgba?|hsla?|oklch)$/i.test(node.value.name)) return true
    if (node.type === 'token' && node.value.type === 'ident') {
      const kind = colorKeyword(node.value.value)
      if (kind === 'color' || (kind === 'system' && !forced)) return true
    }
  }
  return false
}

const cssWide = new Set(['inherit', 'initial', 'unset', 'revert', 'revert-layer'])
function approved(node, calc, prop, local) {
  if (node.type === 'var') {
    return (/^--ac-(sys|comp)-/.test(node.value.name.ident) || local.has(node.value.name.ident)) &&
      (node.value.fallback ?? []).every(token => approved(token, calc, prop, local))
  }
  if (node.type === 'function' && node.value.name.toLowerCase() === 'calc') {
    const args = node.value.arguments
    return (calc || [...nodes(args)].some(n => n.type === 'var')) && args.every(n => approved(n, true, prop, local))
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

export function hasRawDimension(decl, local = new Set()) {
  const prop = decl.prop.toLowerCase()
  if (prop.startsWith('--') || prop === 'font') {
    // Font weight, unitless line height and grid ratios are not lengths.
    for (const node of nodes(values(decl))) {
      if (node.type !== 'length' || node.value.value === 0) continue
      if (prop.startsWith('--') && node.value.value === 100 && /^(?:[dls]?v[hw])$/.test(node.value.unit)) continue
      return true
    }
    return false
  }
  if (prop.startsWith('border') && !prop.endsWith('radius')) {
    return values(decl).some(node => {
      if (node.type === 'length') return node.value.unit !== 'px' || node.value.value !== 1
      if (node.type === 'token' && ['thin', 'medium', 'thick'].includes(node.value.value)) return true
      // A border shorthand can also carry a style and a color.
      if (!prop.endsWith('-width') && !(node.type === 'function' && node.value.name.toLowerCase() === 'calc')) return false
      return !approved(node, false, prop, local)
    })
  }
  return !values(decl).every(node => approved(node, false, prop, local))
}

// Include the actual public packages' class names (e.g. WorkspaceShell-body)
// as well as the reserved kebab-case families, without rejecting host classes
// such as ac-WorkspaceExample or ac-NavTreeExample.
const internals = new Set()
for (const pkg of ['ui', 'workspace']) {
  const src = new URL('../../../packages/frontend/' + pkg + '/src/', import.meta.url)
  for (const file of readdirSync(src, { recursive: true })) {
    if (!file.endsWith('.css')) continue
    for (const match of readFileSync(new URL(file, src), 'utf8').matchAll(/\.(ac-[\w-]+)/g)) internals.add(match[1])
  }
}

function internal(name) {
  return /^ac-(?:shell|rail|split|drawer|nav-tree)/.test(name) ||
    /^ac-(?:WorkspaceShell|ActivityRail|ResizableSplit|Drawer|NavTree)(?:-|$)/.test(name) || internals.has(name)
}

function internalAttribute({ name, operation }) {
  const attribute = name.toLowerCase()
  if (attribute === 'data-ac' || attribute === 'data-pane') return true
  if (attribute !== 'class' || !operation) return false
  const { operator, value, caseSensitivity } = operation
  if (value.split(/\s+/).some(internal)) return true
  if (!value || !['prefix', 'suffix', 'substring'].includes(operator)) return false
  const normalize = text => caseSensitivity === 'ascii-case-insensitive' ? text.toLowerCase() : text
  const fragment = normalize(value)
  for (const className of internals) {
    const token = normalize(className)
    if (operator === 'prefix' ? token.startsWith(fragment)
      : operator === 'suffix' ? token.endsWith(fragment) : token.includes(fragment)) return true
  }
  return false
}

function anchored(selector, app) {
  const first = selector[0]
  return first?.type === 'class' ||
    (first?.type === 'attribute' && (!app || /^data-.+/i.test(first.name))) ||
    (first?.type === 'pseudo-class' && ['is', 'where'].includes(first.kind) &&
      first.selectors.length > 0 && first.selectors.every(branch => anchored(branch, app)))
}

export function globalSelector(rule, app = false) {
  if (rule.parent.type === 'atrule' && /keyframes$/i.test(rule.parent.name)) return false
  let global = false
  transform({
    filename: 'selector.css',
    code: Buffer.from(rule.selector + ' {}'),
    visitor: { Selector(selector) {
      if (!anchored(selector, app)) global = true
      for (const part of nodes(selector)) {
        if (part.type === 'pseudo-class' && part.kind === 'root') global = true
        if (!app && (part.type === 'type' || part.type === 'universal')) global = true
        if (!app) continue
        if (part.type === 'class' && internal(part.name)) global = true
        if (part.type === 'attribute' && internalAttribute(part)) global = true
        if (part.type === 'pseudo-class' && ['is', 'where'].includes(part.kind) &&
            !part.selectors.every(branch => anchored(branch, true))) global = true
      }
    } },
  })
  return global
}
