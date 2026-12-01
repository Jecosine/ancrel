import { createRef } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { Progress } from './index.js'

afterEach(cleanup)

it.each([
  [0, 100, 0, '0%'], [1, 3, 1, '33%'], [-1, 10, 0, '0%'], [11, 10, 10, '100%'],
  [10, 0, 10, '10%'], [10, -5, 10, '10%'], [10, Infinity, 10, '10%'], [10, NaN, 10, '10%'],
] as const)('exposes a consistent native and ARIA range for %s of %s', (value, max, expected, percent) => {
  const ref = createRef<HTMLProgressElement>()
  render(<Progress ref={ref} className="layout" label="Pages" value={value} max={max} />)
  const bar = screen.getByRole<HTMLProgressElement>('progressbar', { name: 'Pages' })
  expect(bar).toBe(ref.current)
  expect(bar.closest('.layout')).toBeTruthy()
  expect(bar.value).toBe(expected)
  expect(bar.getAttribute('aria-valuenow')).toBe(String(expected))
  expect(bar.max).toBe(max > 0 && Number.isFinite(max) ? max : 100)
  expect(bar.getAttribute('aria-valuemax')).toBe(String(bar.max))
  expect(bar.getAttribute('aria-valuemin')).toBe('0')
  expect(screen.getByText(percent).getAttribute('aria-hidden')).toBe('true')
})

it.each([undefined, NaN, Infinity, -Infinity])('keeps a readable name for missing or non-finite input %s', value => {
  render(<Progress label="Reading pages" value={value} />)
  const bar = screen.getByRole<HTMLProgressElement>('progressbar', { name: 'Reading pages' })
  expect(screen.getByText('Reading pages').textContent).toBe('Reading pages')
  expect(bar.position).toBe(-1)
  expect(bar.hasAttribute('aria-valuenow')).toBe(false)
  expect(screen.queryByText(/%/)).toBeNull()
})

it('can become indeterminate and resume determinate progress on the same element', () => {
  const { rerender } = render(<Progress label="Reading" value={30} />)
  const bar = screen.getByRole<HTMLProgressElement>('progressbar')
  rerender(<Progress label="Reading" value={30} indeterminate />)
  expect(bar.hasAttribute('value')).toBe(false)
  expect(bar.hasAttribute('aria-valuenow')).toBe(false)
  expect(screen.queryByText('30%')).toBeNull()
  rerender(<Progress label="Reading" value={40} />)
  expect(bar.position).toBe(0.4)
  expect(screen.getByText('40%')).toBeTruthy()
})
