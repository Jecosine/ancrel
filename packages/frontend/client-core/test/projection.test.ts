import { describe, expect, it } from 'vitest'
import { projectPoint, unprojectPoint } from '../src/snapshots/index.js'
import type { PanelTransform, Point } from '../src/snapshots/index.js'

const image = { width_px: 1200, height_px: 800 }
const main: PanelTransform = {
  ...image, crop: { x: 200 / 1200, y: 100 / 800, w: 800 / 1200, h: 400 / 800 },
  panel: { x: 10, y: 20, w: 400, h: 300 },
}
const center = { x: 0.5, y: 0.375 }

function roundTrip(point: Point, options: PanelTransform) {
  const projected = projectPoint(point, options)
  const restored = unprojectPoint(JSON.parse(JSON.stringify(projected)), options)
  expect(Math.hypot((restored.x - point.x) * options.width_px,
    (restored.y - point.y) * options.height_px)).toBeLessThanOrEqual(1)
  return projected
}

describe('continuous source pixels', () => {
  it('matches the shared crop and independent 4x inset', () => {
    const result = roundTrip(center, main)
    expect(result.x).toBeCloseTo(210, 12)
    expect(result.y).toBe(170)
    const inset = {
      ...image, crop: { x: 500 / 1200, y: 250 / 800, w: 200 / 1200, h: 100 / 800 },
      panel: { x: 450, y: 20, w: 400, h: 200 }, inset: { mainScale: 0.5, zoom: 4 },
    }
    expect(roundTrip(center, inset)).toEqual({ x: 650, y: 120 })
    expect(() => projectPoint(center, { ...inset, panel: { ...inset.panel, w: 399 } })).toThrow()
    expect(() => unprojectPoint({ x: 210, y: 40 }, main)).toThrow()
    expect(() => projectPoint({ x: 0.1, y: 0.25 }, main)).toThrow()
  })

  it('allows another projection after a decimal crop-edge hit', () => {
    const view = { ...image, crop: { x: 0.1, y: 0, w: 0.2, h: 0.1 }, panel: { x: 0, y: 0, w: 240, h: 80 } }
    const point = unprojectPoint({ x: 240, y: 80 }, view)
    expect(point).toEqual({ x: 0.3, y: 0.1 })
    roundTrip(point, view)
  })

  it('rejects cover overflow and hits beyond a panned crop', () => {
    expect(() => projectPoint({ x: 0.2, y: 0.375 }, { ...main, fit: 'cover' })).toThrow()
    expect(() => unprojectPoint({ x: 9, y: 140 }, { ...main, fit: 'cover' })).toThrow()
    expect(() => unprojectPoint(center, { ...main, pan: { x: 100, y: 0 } })).toThrow()
    expect(() => unprojectPoint({ x: 40, y: 140 }, { ...main, pan: { x: 100, y: 0 } })).toThrow()
  })

  it.each([1, 2, 3])('applies DPR %i once after zoom, pan, rotation and shear', dpr => {
    const options = {
      ...main, dpr, zoom: 2.5, center: { x: 200, y: 160 }, pan: { x: 4, y: -5 },
      matrix: { a: 0, b: 2, c: -1, d: 0.5, e: 903, f: 19 },
    }
    const p = roundTrip(center, options)
    expect(p.x).toBeCloseTo(723 * dpr, 10)
    expect(p.y).toBeCloseTo(567 * dpr, 10)
  })

  it.each([0.0001, 1, 137.03])('preserves edge points and subpixels at panel scale %f', scale => {
    const panel = { x: 0, y: 0, w: 347.5 * scale, h: 513.3 * scale }
    for (const [width_px, height_px] of [[8191, 13], [301, 659], [2147483647, 2147483647]]) {
      for (const [x, y] of [[0, 0], [0, 1], [1, 0], [1, 1], [0.5 / width_px, 0.5 / height_px], [0.436, 0.749]]) {
        roundTrip({ x, y }, { width_px, height_px, panel })
      }
    }
  })

  it('rejects catastrophic loss of precision instead of saving an inaccurate point', () => {
    expect(() => projectPoint(center, {
      ...main, matrix: { a: 1, b: 0, c: 0, d: 1, e: 1e18, f: 0 },
    })).toThrow(/pixel/)
  })

  it.each([
    { zoom: 0 }, { dpr: Infinity }, { width_px: -1 }, { pan: { x: NaN, y: 0 } },
    { matrix: { a: 2, b: 4, c: 1, d: 2, e: 1, f: 2 } },
    { panel: { ...main.panel, w: 0 } }, { crop: { x: 0.2, y: 0, w: 0.8000000000000002, h: 1 } },
  ])('rejects invalid transforms in both directions %j', changes => {
    expect(() => projectPoint(center, { ...main, ...changes })).toThrow()
    expect(() => unprojectPoint(center, { ...main, ...changes })).toThrow()
  })
})
