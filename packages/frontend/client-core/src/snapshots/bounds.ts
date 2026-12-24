import type { Point, Rect } from './types.js'

// Compare shortest round-trippable decimals, including exponent notation.
// 324 fractional places cover the smallest positive binary64 number.
function decimal(value: number): bigint {
  const [base, exponent = '0'] = String(value).split('e')
  const [whole, fraction = ''] = base.split('.')
  return BigInt(whole + fraction) * 10n ** BigInt(324 + Number(exponent) - fraction.length)
}

// At a crop edge, 0.1 + 0.2 must return 0.3 so the result can be projected again.
export function endCoordinate(start: number, length: number): number {
  return Number(`${decimal(start) + decimal(length)}e-324`)
}

export function contains(outer: Rect, inner: Point | Rect): boolean {
  return inner.x >= outer.x && inner.y >= outer.y
    && decimal(inner.x) + ('w' in inner ? decimal(inner.w) : 0n) <= decimal(outer.x) + decimal(outer.w)
    && decimal(inner.y) + ('h' in inner ? decimal(inner.h) : 0n) <= decimal(outer.y) + decimal(outer.h)
}

export const fullImage: Rect = { x: 0, y: 0, w: 1, h: 1 }

export function checkWindow(rect: Rect): void {
  if (![rect.x, rect.y, rect.w, rect.h].every(Number.isFinite)
    || rect.w <= 0 || rect.h <= 0 || !contains(fullImage, rect)) throw new RangeError('Invalid source window')
}
