import { checkWindow, contains, endCoordinate, fullImage } from './bounds.js'
import type { ImageSize, Point, Rect } from './types.js'

export interface PanelTransform extends ImageSize {
  /** Normalized crop on the full EXIF-corrected image. */
  crop?: Rect
  /** SVG user units. */
  panel: Rect
  fit?: 'contain' | 'cover'
  zoom?: number
  center?: Point
  pan?: Point
  /** SVG screen CTM. Omit for coordinates in the parent SVG. */
  matrix?: { a: number, b: number, c: number, d: number, e: number, f: number }
  /** Set only for device-buffer coordinates. CSS events use the default 1. */
  dpr?: number
  /** Main SVG units per source pixel including main zoom, before the screen CTM. */
  inset?: { mainScale: number, zoom: number }
}

const origin = { x: 0, y: 0 }
const identity = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }

function transform(options: PanelTransform) {
  const { width_px: width, height_px: height, panel, crop = fullImage, zoom = 1,
    center = origin, pan = origin, dpr = 1, matrix = identity, inset, fit = 'contain' } = options
  checkWindow(crop)
  const { a, b, c, d, e, f } = matrix
  const det = a * d - b * c
  if (![width, height].every(n => Number.isInteger(n) && n > 0 && n <= 2147483647)
    || ![panel.x, panel.y, center.x, center.y, pan.x, pan.y, a, b, c, d, e, f, det].every(Number.isFinite)
    || ![panel.w, panel.h, zoom, dpr].every(n => Number.isFinite(n) && n > 0)
    || det === 0 || (fit !== 'contain' && fit !== 'cover')) throw new RangeError('Invalid panel transform')

  const cw = crop.w * width
  const ch = crop.h * height
  const fitScale = (fit === 'cover' ? Math.max : Math.min)(panel.w / cw, panel.h / ch)
  const scale = inset ? inset.mainScale * inset.zoom : fitScale
  if (!(scale > 0 && Number.isFinite(scale))
    || (inset && (!(inset.zoom > 1) || zoom !== 1 || scale * cw > panel.w || scale * ch > panel.h))) {
    throw new RangeError('Invalid scale or insufficient inset space')
  }
  const ox = panel.x + (panel.w - scale * cw) / 2
  const oy = panel.y + (panel.h - scale * ch) / 2

  function inverse(point: Point): Point {
    const x = point.x / dpr - e
    const y = point.y / dpr - f
    const rx = hit((d * x - c * y) / det, panel.x, panel.w)
    const ry = hit((a * y - b * x) / det, panel.y, panel.h)
    const qx = hit(center.x + (rx - pan.x - center.x) / zoom, ox, scale * cw)
    const qy = hit(center.y + (ry - pan.y - center.y) / zoom, oy, scale * ch)
    return {
      x: qx === ox + scale * cw ? endCoordinate(crop.x, crop.w) : crop.x + (qx - ox) / scale / width,
      y: qy === oy + scale * ch ? endCoordinate(crop.y, crop.h) : crop.y + (qy - oy) / scale / height,
    }
  }

  function forward(point: Point): Point {
    if (![point.x, point.y].every(Number.isFinite) || !contains(crop, point)) {
      throw new RangeError('Outside source window')
    }
    const qx = ox + scale * ((point.x - crop.x) * width)
    const qy = oy + scale * ((point.y - crop.y) * height)
    const rx = center.x + zoom * (qx - center.x) + pan.x
    const ry = center.y + zoom * (qy - center.y) + pan.y
    const result = { x: dpr * (a * rx + c * ry + e), y: dpr * (b * rx + d * ry + f) }
    const back = inverse(result)
    if (Math.hypot((back.x - point.x) * width, (back.y - point.y) * height) > 1) {
      throw new RangeError('Projection lost more than one source pixel')
    }
    return result
  }
  return { forward, inverse }
}

// Allow floating-point noise at transformed edges only. Never repair stored geometry.
function hit(value: number, start: number, length: number): number {
  const end = start + length
  const epsilon = 16 * Number.EPSILON * Math.max(1, Math.abs(start), Math.abs(end))
  if (!Number.isFinite(value) || value < start - epsilon || value > end + epsilon) {
    throw new RangeError('Outside visible area')
  }
  return Math.max(start, Math.min(value, end))
}

/** Project a visible normalized point. Throws RangeError on rejection. */
export function projectPoint(point: Point, options: PanelTransform): Point {
  return transform(options).forward(point)
}

/** Reject clipping and letterbox hits. Returns full-image normalized coordinates. */
export function unprojectPoint(point: Point, options: PanelTransform): Point {
  return transform(options).inverse(point)
}
