import * as React from 'react'
import { render, cleanup } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import * as core from './index.js'
import * as model from './model/index.js'

afterEach(cleanup)

const coreIcons = Object.entries(core).filter(([name]) => name !== 'createIcon')
const modelIcons = Object.entries(model).filter(([name]) => name !== 'Eye')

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

  it('keeps all numeric coordinates inside [1.5, 14.5] safe bounds', () => {
    for (const [name, Component] of [...coreIcons, ...modelIcons]) {
      const Icon = Component as core.IconComponent
      const { container, unmount } = render(<Icon />)
      const shapes = container.querySelectorAll('circle, rect')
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
        }
      })
      unmount()
    }
  })
})
