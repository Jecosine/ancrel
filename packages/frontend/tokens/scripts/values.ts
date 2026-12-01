import type { TokenIndexEntry } from '../src/types.js'

export type TokenType = TokenIndexEntry['type']
export interface Leaf { $type: TokenType; $value: unknown; $description?: string }
export type Tokens = Map<string, Leaf>
export interface Color { colorSpace: 'srgb'; components: [number, number, number]; alpha: number }

export function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

const channel = (n: unknown): n is number => typeof n === 'number' && n >= 0 && n <= 1

export function isColor(value: unknown): value is Color {
  return object(value) && value.colorSpace === 'srgb' && channel(value.alpha)
    && Array.isArray(value.components) && value.components.length === 3 && value.components.every(channel)
}

function colorCss(value: unknown) {
  if (!isColor(value)) throw new Error('Expected sRGB components and alpha in [0,1]')
  const bytes = value.components.map(c => Math.round(c * 255))
  if (value.alpha === 1 && value.components.every((c, i) => Math.abs(c - bytes[i] / 255) < 1e-12)) {
    return '#' + bytes.map(b => b.toString(16).padStart(2, '0')).join('')
  }
  return `color(srgb ${value.components.join(' ')} / ${value.alpha})`
}

function quantity(value: unknown, units: string[]) {
  if (!object(value) || !Number.isFinite(value.value) || typeof value.unit !== 'string' || !units.includes(value.unit)) {
    throw new Error(`Expected a quantity in ${units.join(' or ')}`)
  }
  return `${value.value}${value.unit}`
}

const dimension = (value: unknown) => quantity(value, ['px', 'rem'])
const genericFamily = new Set(['sans-serif', 'serif', 'monospace', 'system-ui', 'cursive', 'fantasy', '-apple-system', 'BlinkMacSystemFont'])

export function cssValue(path: string, { $type, $value }: Leaf): string {
  switch ($type) {
    case 'color': return colorCss($value)
    case 'dimension': return dimension($value)
    case 'duration': return quantity($value, ['ms', 's'])
    case 'number':
      if (path === 'sys.type.numeric') {
        if ($value === 1) return 'tabular-nums'
        if ($value === 0) return 'normal'
        break
      }
      if (Number.isFinite($value)) return String($value)
      break
    case 'fontWeight':
      if (typeof $value === 'number' && $value >= 1 && $value <= 1000) return String($value)
      break
    case 'fontFamily': {
      const families = Array.isArray($value) ? $value : [$value]
      if (families.length && families.every(f => typeof f === 'string' && f.length)) {
        return families.map(f => genericFamily.has(f) ? f : JSON.stringify(f)).join(', ')
      }
      break
    }
    case 'cubicBezier':
      if (Array.isArray($value) && $value.length === 4 && $value.every(Number.isFinite)
        && channel($value[0]) && channel($value[2])) return `cubic-bezier(${$value.join(', ')})`
      break
    case 'shadow': {
      const layers = Array.isArray($value) ? $value : [$value]
      if (!layers.length || !layers.every(object)) break
      return layers.map(s => {
        const parts = [s.offsetX, s.offsetY, s.blur, s.spread].map(dimension)
        return [...(s.inset ? ['inset'] : []), ...parts, colorCss(s.color)].join(' ')
      }).join(', ')
    }
  }
  throw new Error(`Invalid ${$type} value for ${path}`)
}
