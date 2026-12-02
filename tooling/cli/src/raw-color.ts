import namedColors from 'color-name'
import parseValue from 'postcss-value-parser'
import type { FunctionNode, Node } from 'postcss-value-parser'

// Match the named-color declaration scope of Stylelint's ac/no-raw-color.
const colorProperty = /(?:^|-)color$|^(?:background|border|box-shadow|fill|stroke)(?:-|$)/i
const hex = /^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i
const modern = /^(?:oklch|oklab|lab|lch|hwb|color|color-mix)$/i
const keywords = new Set(['transparent', 'currentcolor', 'inherit', 'initial', 'unset', 'revert', 'revert-layer', 'none', 'auto'])
const significant = (nodes: Node[]) => nodes.filter(n => n.type !== 'space' && n.type !== 'comment')

function tokenOperand(node: Node): boolean {
  if (node.type === 'div') return true
  if (node.type === 'word') return keywords.has(node.value.toLowerCase())
  if (node.type !== 'function') return false
  if (node.value.toLowerCase() === 'var') {
    const [name, ...fallback] = significant(node.nodes)
    return name?.type === 'word' && name.value.startsWith('--ac-') && fallback.every(tokenOperand)
  }
  return modern.test(node.value) && tokenOnlyColor(node)
}

function tokenOnlyColor(fn: FunctionNode): boolean {
  const nodes = significant(fn.nodes)
  switch (fn.value.toLowerCase()) {
    case 'color-mix': {
      // The interpolation space and percentage weights are syntax, not color operands.
      const comma = nodes.findIndex(n => n.type === 'div' && n.value === ',')
      return comma >= 0 && nodes.slice(comma + 1).every(n =>
        (n.type === 'word' && /^[+-]?(?:\d+\.?\d*|\.\d+)%$/.test(n.value)) || tokenOperand(n))
    }
    case 'color':
      // A color() starts with a space identifier, e.g. display-p3.
      return (nodes[0]?.type === 'word' ? nodes.slice(1) : nodes).every(tokenOperand)
    default:
      return nodes.every(tokenOperand)
  }
}

export function hasRawColorOverride(property: string, value: string): boolean {
  const named = !property.startsWith('--') && colorProperty.test(property)
  function raw(node: Node): boolean {
    if (node.type === 'word') return hex.test(node.value) || (named && Object.hasOwn(namedColors, node.value.toLowerCase()))
    if (node.type !== 'function' || node.value.toLowerCase() === 'url') return false
    if (/^(?:rgba?|hsla?)$/i.test(node.value)) return true
    if (modern.test(node.value)) return !tokenOnlyColor(node)
    return node.nodes.some(raw)
  }
  return parseValue(value).nodes.some(raw)
}
