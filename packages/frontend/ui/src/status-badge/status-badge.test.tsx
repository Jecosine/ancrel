import { createRef } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { StatusBadge } from './index.js'

afterEach(cleanup)

it('pairs every status with visible text and a geometrically distinct monochrome glyph', () => {
  const ref = createRef<HTMLSpanElement>()
  const { rerender } = render(<StatusBadge ref={ref} status="neutral" label="Waiting" />)
  const shapes = new Set<string>()
  for (const status of ['success', 'warning', 'danger', 'info', 'neutral'] as const) {
    rerender(<StatusBadge ref={ref} status={status} label={status} className="entry" title="Build" />)
    const badge = ref.current!
    expect(badge.contains(screen.getByText(status))).toBe(true)
    expect(screen.getByText(status).closest('[aria-hidden="true"]')).toBeNull()
    expect(badge.dataset).toMatchObject({ ac: 'StatusBadge', status })
    expect(badge.classList.contains('entry')).toBe(true)
    expect(badge.title).toBe('Build')
    const glyph = badge.querySelector('svg')!
    expect(glyph.closest('[aria-hidden="true"]')).toBeTruthy()
    expect(glyph.getAttribute('stroke')).toBe('currentColor')
    shapes.add(glyph.innerHTML)
  }
  expect(shapes.size).toBe(5)
})

it('accepts a decorative icon override while keeping the caller’s label', () => {
  render(<StatusBadge label="Check details" status="warning" icon={<em>!</em>} />)
  expect(screen.getByText('!').closest('[aria-hidden="true"]')).toBeTruthy()
  expect(screen.getByText('Check details').parentElement?.querySelector('svg')).toBeNull()
})
