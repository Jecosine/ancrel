import { expect, it } from 'vitest'
import { computeEffectiveWidths } from './widths.js'

const left = { requested: 300, min: 200, max: 400 }
const right = { requested: 400, min: 250, max: 550 }

// Rows follow initial clamping, proportional cuts, fallback and dynamic maxima
// in the pinned allocation function (lines 130–196).
it.each([
  // container, minCenter, left result, right result, center, left max, right max
  [0, 360, 300, 400, 0, 400, 550],
  [1500, 360, 300, 400, 800, 400, 550],
  [1060, 360, 300, 400, 360, 300, 400],
  [930, 360, 248, 322, 360, 248, 322],
  [929, 360, 248, 321, 360, 248, 321],
  [811, 360, 200, 251, 360, 200, 251],
  [810, 360, 200, 250, 360, 200, 250],
  [809, 360, 200, 250, 359, 200, 250],
  [600, 360, 160, 200, 240, 160, 200],
  [930, 200, 300, 400, 230, 330, 430],
])('[preserve-1] allocates a %i container with center minimum %i', (container, minCenter, l, r, center, lMax, rMax) => {
  expect(computeEffectiveWidths({ container, minCenter, left, right })).toEqual({
    left: l, right: r, center,
    leftBounds: { min: Math.min(l, left.min), max: lMax },
    rightBounds: { min: Math.min(r, right.min), max: rMax },
  })
})

it('[preserve-1] clamps and rounds preferences before dividing the budget', () => {
  const allocate = (l: number, r: number) => computeEffectiveWidths({
    container: 1200, minCenter: 360, left: { ...left, requested: l }, right: { ...right, requested: r },
  })
  expect(allocate(10000, -10)).toMatchObject({ left: 400, right: 250, center: 550 })
  expect(allocate(210.4, 301.5)).toMatchObject({ left: 210, right: 302, center: 688 })
})

it('[preserve-1] gives a single side all available slack and omits absent sides', () => {
  const input = { container: 620, minCenter: 360 }
  expect(computeEffectiveWidths(input)).toEqual({ center: 620 })
  expect(computeEffectiveWidths({ ...input, left })).toEqual({ left: 260, leftBounds: { min: 200, max: 260 }, center: 360 })
  expect(computeEffectiveWidths({ ...input, right })).toEqual({ right: 260, rightBounds: { min: 250, max: 260 }, center: 360 })
})

it.each([[400, 100], [180, 0]])('[preserve-2] uses the 140px left and 160px right floors at %ipx', (container, center) => {
  expect(computeEffectiveWidths({ container, minCenter: 360, left, right })).toEqual({
    left: 140, leftBounds: { min: 140, max: 140 },
    right: 160, rightBounds: { min: 160, max: 160 }, center,
  })
})

it('[preserve-2] keeps the fallback side budget at least 160px for a single panel', () => {
  const input = { container: 180, minCenter: 360 }
  expect(computeEffectiveWidths({ ...input, left })).toMatchObject({ left: 160, center: 20 })
  expect(computeEffectiveWidths({ ...input, right })).toMatchObject({ right: 160, center: 20 })
})
