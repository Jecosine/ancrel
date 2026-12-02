import { transform, transformStyleAttribute } from 'lightningcss'

const keywordColors = new Map()
export function colorKeyword(name) {
  name = name.toLowerCase()
  if (['inherit', 'currentcolor', 'transparent'].includes(name)) return undefined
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
  return keywordColors.get(name)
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

export function inForcedColors(decl) {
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
