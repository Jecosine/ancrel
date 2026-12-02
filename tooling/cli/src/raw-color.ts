import { colorKeyword } from '#color-context'
import parseValue from 'postcss-value-parser'
import type { FunctionNode, Node } from 'postcss-value-parser'

// Match the named-color declaration scope of Stylelint's ac/no-raw-color.
const colorProperty = /(?:^|-)color$|^(?:background|border|box-shadow|fill|stroke)(?:-|$)/i
const hex = /^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i
const modern = /^(?:oklch|oklab|lab|lch|hwb|color|color-mix|light-dark)$/i
const keywords = new Set(['transparent', 'currentcolor', 'inherit', 'initial', 'unset', 'revert', 'revert-layer', 'none', 'auto'])
const significant = (nodes: Node[]) => nodes.filter(n => n.type !== 'space' && n.type !== 'comment')

function tokenOperand(node: Node, forced: boolean): boolean {
  if (node.type === 'div') return true
  if (node.type === 'word') return keywords.has(node.value.toLowerCase()) || (forced && colorKeyword(node.value) === 'system')
  if (node.type !== 'function') return false
  if (node.value.toLowerCase() === 'var') {
    const [name, ...fallback] = significant(node.nodes)
    return name?.type === 'word' && name.value.startsWith('--ac-') && fallback.every(n => tokenOperand(n, forced))
  }
  return modern.test(node.value) && tokenOnlyColor(node, forced)
}

function tokenOnlyColor(fn: FunctionNode, forced: boolean): boolean {
  const nodes = significant(fn.nodes)
  const name = fn.value.toLowerCase()
  const allowed = (n: Node) => tokenOperand(n, forced)
  if (name === 'light-dark') return nodes.every(allowed)
  if (name === 'color-mix') {
    // The interpolation space and percentage weights are syntax, not color operands.
    const comma = nodes.findIndex(n => n.type === 'div' && n.value === ',')
    return comma >= 0 && nodes.slice(comma + 1).every(n =>
      (n.type === 'word' && /^[+-]?(?:\d+\.?\d*|\.\d+)%$/.test(n.value)) || allowed(n))
  }
  // Even missing channels construct a literal color. A tokenized constructor needs a var() channel.
  const channels = name === 'color' && nodes[0]?.type === 'word' ? nodes.slice(1) : nodes
  return channels.some(n => n.type === 'function' && n.value.toLowerCase() === 'var') && channels.every(allowed)
}

export function hasRawColorOverride(property: string, value: string, forced = false): boolean {
  const named = !property.startsWith('--') && colorProperty.test(property)
  function raw(node: Node): boolean {
    if (node.type === 'word') {
      const kind = named ? colorKeyword(node.value) : undefined
      return hex.test(node.value) || kind === 'color' || (kind === 'system' && !forced)
    }
    if (node.type !== 'function' || node.value.toLowerCase() === 'url') return false
    if (/^(?:rgba?|hsla?)$/i.test(node.value)) return true
    if (modern.test(node.value)) return !tokenOnlyColor(node, forced)
    return node.nodes.some(raw)
  }
  return parseValue(value).nodes.some(raw)
}
