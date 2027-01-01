import * as React from 'react'
import { render, cleanup } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import * as core from './index.js'
import * as model from './model/index.js'

afterEach(cleanup)

const coreIcons = Object.entries(core).filter(([name]) => name !== 'createIcon')
const modelIcons = Object.entries(model).filter(([name]) => name !== 'Eye')

function pathPoints(d: string): Array<[number, number]> {
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) ?? []
  const points: Array<[number, number]> = []
  let i = 0
  let cmd = ''
  let cx = 0
  let cy = 0
  let sx = 0
  let sy = 0
  const num = () => Number(tokens[i++])
  const record = (x: number, y: number) => points.push([x, y])

  while (i < tokens.length) {
    if (/^[a-zA-Z]$/.test(tokens[i])) cmd = tokens[i++]
    const rel = cmd === cmd.toLowerCase()
    const upper = cmd.toUpperCase()
    if (upper === 'M') {
      const x = num() + (rel ? cx : 0)
      const y = num() + (rel ? cy : 0)
      cx = sx = x
      cy = sy = y
      record(x, y)
      cmd = rel ? 'l' : 'L'
    } else if (upper === 'L') {
      const x = num() + (rel ? cx : 0)
      const y = num() + (rel ? cy : 0)
      cx = x
      cy = y
      record(x, y)
    } else if (upper === 'H') {
      cx = num() + (rel ? cx : 0)
      record(cx, cy)
    } else if (upper === 'V') {
      cy = num() + (rel ? cy : 0)
      record(cx, cy)
    } else if (upper === 'C') {
      const x1 = num() + (rel ? cx : 0)
      const y1 = num() + (rel ? cy : 0)
      const x2 = num() + (rel ? cx : 0)
      const y2 = num() + (rel ? cy : 0)
      const x = num() + (rel ? cx : 0)
      const y = num() + (rel ? cy : 0)
      record(x1, y1)
      record(x2, y2)
      record(x, y)
      cx = x
      cy = y
    } else if (upper === 'S' || upper === 'Q') {
      const x1 = num() + (rel ? cx : 0)
      const y1 = num() + (rel ? cy : 0)
      const x = num() + (rel ? cx : 0)
      const y = num() + (rel ? cy : 0)
      record(x1, y1)
      record(x, y)
      cx = x
      cy = y
    } else if (upper === 'T') {
      const x = num() + (rel ? cx : 0)
      const y = num() + (rel ? cy : 0)
      record(x, y)
      cx = x
      cy = y
    } else if (upper === 'A') {
      num(); num(); num(); num(); num()
      const x = num() + (rel ? cx : 0)
      const y = num() + (rel ? cy : 0)
      record(x, y)
      cx = x
      cy = y
    } else if (upper === 'Z') {
      cx = sx
      cy = sy
    } else {
      throw new Error(`Unsupported path command "${cmd}" in "${d}"`)
    }
  }
  return points
}

describe('@ancrel/icons contract', () => {
  it('exports exactly 72 core icons and 7 model icons (+ reused Eye)', () => {
    expect(coreIcons).toHaveLength(72)
    expect(modelIcons).toHaveLength(7)
    expect(model.Eye).toBe(core.Eye)
  })

  it('renders decorative defaults with viewBox 0 0 16 16, strokeWidth 1.5, and aria-hidden', () => {
    for (const [name, Component] of [...coreIcons, ...modelIcons]) {
      const Icon = Component as core.IconComponent
      const { container, unmount } = render(<Icon />)
      const svg = container.querySelector('svg')
      expect(svg, name).not.toBeNull()
      expect(svg!.getAttribute('viewBox'), name).toBe('0 0 16 16')
      expect(svg!.getAttribute('stroke-width'), name).toBe('1.5')
      expect(svg!.getAttribute('fill'), name).toBe('none')
      expect(svg!.getAttribute('stroke'), name).toBe('currentColor')
      expect(svg!.getAttribute('stroke-linecap'), name).toBe('round')
      expect(svg!.getAttribute('stroke-linejoin'), name).toBe('round')
      expect(svg!.getAttribute('focusable'), name).toBe('false')
      expect(svg!.getAttribute('aria-hidden'), name).toBe('true')
      expect(svg!.getAttribute('role'), name).toBeNull()
      // Unsized by default so container slot CSS controls dimensions.
      expect(svg!.getAttribute('width'), name).toBeNull()
      expect(svg!.getAttribute('height'), name).toBeNull()
      unmount()
    }
  })

  it('switches to role="img" with aria-label when label is provided', () => {
    const { container } = render(<core.Scan label="Fit to canvas" size={14} strokeWidth={1.4} />)
    const svg = container.querySelector('svg')!
    expect(svg.getAttribute('role')).toBe('img')
    expect(svg.getAttribute('aria-label')).toBe('Fit to canvas')
    expect(svg.getAttribute('aria-hidden')).toBeNull()
    expect(svg.getAttribute('width')).toBe('14')
    expect(svg.getAttribute('height')).toBe('14')
    expect(svg.getAttribute('stroke-width')).toBe('1.4')
  })

  it('preserves explicit aria-hidden values without coercing false to true', () => {
    const r1 = render(<core.X aria-hidden={false} />)
    const svg1 = r1.container.querySelector('svg')!
    expect(svg1.getAttribute('aria-hidden')).toBe('false')
    expect(svg1.getAttribute('role')).toBeNull()

    const r2 = render(<core.X aria-hidden="false" />)
    const svg2 = r2.container.querySelector('svg')!
    expect(svg2.getAttribute('aria-hidden')).toBe('false')
    expect(svg2.getAttribute('role')).toBeNull()

    const r3 = render(<core.X aria-hidden="false" label="Close dialog" />)
    const svg3 = r3.container.querySelector('svg')!
    expect(svg3.getAttribute('aria-hidden')).toBe('false')
    expect(svg3.getAttribute('role')).toBe('img')
    expect(svg3.getAttribute('aria-label')).toBe('Close dialog')

    const r4 = render(<core.X aria-hidden="true" label="Close dialog" />)
    const svg4 = r4.container.querySelector('svg')!
    expect(svg4.getAttribute('aria-hidden')).toBe('true')
    expect(svg4.getAttribute('role')).toBeNull()
  })

  it('forwards ref, className, and aria-label cleanly', () => {
    const ref = React.createRef<SVGSVGElement>()
    const { container } = render(<core.X ref={ref} className="custom-x" aria-label="Close" />)
    const svg = container.querySelector('svg')!
    expect(ref.current).toBe(svg)
    expect(svg.classList.contains('ac-Icon')).toBe(true)
    expect(svg.classList.contains('custom-x')).toBe(true)
    expect(svg.getAttribute('role')).toBe('img')
    expect(svg.getAttribute('aria-hidden')).toBeNull()
  })

  it('mirrors rotate-ccw horizontally relative to refresh-cw across x=8', () => {
    const { container: c1 } = render(<core.RotateCcw />)
    const { container: c2 } = render(<core.RefreshCw />)
    const rotatePaths = Array.from(c1.querySelectorAll('path')).map(p => p.getAttribute('d'))
    const refreshPaths = Array.from(c2.querySelectorAll('path')).map(p => p.getAttribute('d'))
    expect(rotatePaths).toEqual([
      'M2.5 8a5.5 5.5 0 1 0 1.6-3.9',
      'M2.5 2.5v3.2h3.2',
    ])
    expect(refreshPaths).toEqual([
      'M13.5 8a5.5 5.5 0 1 1-1.6-3.9',
      'M13.5 2.5v3.2h-3.2',
    ])
  })

  it('renders loosened symmetrical Brain lobes without eye-like dashes', () => {
    const { container } = render(<model.Brain />)
    const paths = Array.from(container.querySelectorAll('path')).map(p => p.getAttribute('d'))
    expect(paths).toHaveLength(3)
    expect(paths[0]).toBe('M8 3.2v9.6')
    expect(paths[1]).toContain('2.5 7.2')
    expect(paths[2]).toContain('13.5 7.2')
  })

  it('keeps all shape and path coordinates cleanly inside [0, 16] viewBox bounds', () => {
    for (const [name, Component] of [...coreIcons, ...modelIcons]) {
      const Icon = Component as core.IconComponent
      const { container, unmount } = render(<Icon />)
      const shapes = container.querySelectorAll('circle, rect, path')
      shapes.forEach(shape => {
        if (shape.tagName === 'circle') {
          const cx = Number(shape.getAttribute('cx'))
          const cy = Number(shape.getAttribute('cy'))
          const r = Number(shape.getAttribute('r'))
          expect(cx - r, `${name} left`).toBeGreaterThanOrEqual(1.5)
          expect(cx + r, `${name} right`).toBeLessThanOrEqual(14.5)
          expect(cy - r, `${name} top`).toBeGreaterThanOrEqual(1.5)
          expect(cy + r, `${name} bottom`).toBeLessThanOrEqual(14.5)
        } else if (shape.tagName === 'rect') {
          const x = Number(shape.getAttribute('x'))
          const y = Number(shape.getAttribute('y'))
          const w = Number(shape.getAttribute('width'))
          const h = Number(shape.getAttribute('height'))
          expect(x, `${name} x`).toBeGreaterThanOrEqual(1.5)
          expect(x + w, `${name} x+w`).toBeLessThanOrEqual(14.5)
          expect(y, `${name} y`).toBeGreaterThanOrEqual(1.5)
          expect(y + h, `${name} y+h`).toBeLessThanOrEqual(14.5)
        } else if (shape.tagName === 'path') {
          const d = shape.getAttribute('d') ?? ''
          for (const [x, y] of pathPoints(d)) {
            expect(x, `${name} path x in "${d}"`).toBeGreaterThanOrEqual(0)
            expect(x, `${name} path x in "${d}"`).toBeLessThanOrEqual(16)
            expect(y, `${name} path y in "${d}"`).toBeGreaterThanOrEqual(0)
            expect(y, `${name} path y in "${d}"`).toBeLessThanOrEqual(16)
          }
        }
      })
      unmount()
    }
  })
})
