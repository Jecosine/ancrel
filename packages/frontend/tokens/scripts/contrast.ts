import type { Contexts } from './resolve.ts'
import { isColor, object } from './values.ts'
import type { Color } from './values.ts'

const thresholds = { text: 4.5, 'large-text': 3, 'non-text': 3 }
type RGB = Color['components']

function over(front: Color, back: RGB): RGB {
  return front.components.map((v, i) => v * front.alpha + back[i] * (1 - front.alpha)) as RGB
}

function luminance(rgb: RGB) {
  const [r, g, b] = rgb.map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrastReport(contexts: Contexts, definitions: unknown) {
  if (!Array.isArray(definitions) || !definitions.length) throw new Error('Missing contrast pairs')
  const pairs = []
  for (const [context, tokens] of contexts) {
    const color = (path: unknown) => {
      const token = typeof path === 'string' ? tokens.get(path) : undefined
      if (token?.$type !== 'color' || !isColor(token.$value)) throw new Error(`Invalid contrast color ${path}`)
      return token.$value
    }
    for (const pair of definitions) {
      if (!object(pair) || typeof pair.kind !== 'string' || !Object.hasOwn(thresholds, pair.kind)
        || typeof pair.fg !== 'string' || typeof pair.bg !== 'string') throw new Error('Invalid contrast pair')
      const { fg, bg, kind } = pair
      const under = pair.composite ?? []
      if (!Array.isArray(under)) throw new Error(`Invalid composite layers for ${bg}`)
      const layers = [bg, ...under].map(color)
      const bottom = layers.pop()!
      if (bottom.alpha !== 1) throw new Error(`Missing opaque backdrop for ${bg}`)
      const background = layers.reduceRight((rgb, layer) => over(layer, rgb), bottom.components)
      const a = luminance(over(color(fg), background))
      const b = luminance(background)
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
      const required = thresholds[kind as keyof typeof thresholds]
      pairs.push({ context, fg, bg, kind, ratio, required, pass: ratio >= required })
    }
  }
  const failures = pairs.filter(p => !p.pass)
  return { passed: pairs.length - failures.length, pairs, failures }
}
