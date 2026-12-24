import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { RegionOverlay, type RegionMark } from '../index.js'

afterEach(cleanup)

const clip = { x: 10, y: 20, w: 200, h: 120 }
const marks: readonly RegionMark[] = [
  { type: 'bbox', rect: { x: -8.25, y: 22, w: 32.5, h: 48 } },
  { type: 'inset-zoom', window: { x: 100, y: 40, w: 80, h: 90 } },
  { type: 'pair-link', from: { x: 24.25, y: 47 }, to: { x: 100, y: 82 } },
  { type: 'callout', anchor: { x: 24.25, y: 47 }, label: '1' },
]

it('preserves projected positions and paint order even when partly clipped', () => {
  const { container } = render(<svg><RegionOverlay marks={marks} clip={clip} /></svg>)
  const [box, inset, link, badge] = container.querySelectorAll('[data-mark]')
  expect(box.querySelector('rect')?.getAttribute('x')).toBe('-8.25')
  expect(box.querySelector('rect')?.getAttribute('width')).toBe('32.5')
  expect(inset.querySelector('rect')?.getAttribute('height')).toBe('90')
  expect(link.querySelector('line')?.getAttribute('x1')).toBe('24.25')
  expect(link.querySelector('line')?.getAttribute('y2')).toBe('82')
  expect(badge.querySelector('circle')?.getAttribute('cx')).toBe('24.25')
  expect(badge.querySelector('text')?.textContent).toBe('1')
})

it('isolates clip paths across instances and keeps IDs stable on updates', () => {
  const pair = (width: number) => <svg>
    <RegionOverlay clip={clip} marks={marks} />
    <RegionOverlay clip={{ ...clip, w: width }} marks={[]} />
  </svg>
  const { container, rerender } = render(pair(70))
  const ids = () => Array.from(container.querySelectorAll('clipPath'), path => path.id)
  const initial = ids()
  expect(new Set(initial).size).toBe(2)
  rerender(pair(95))
  expect(ids()).toEqual(initial)
  container.querySelectorAll('[clip-path]').forEach((g, i) => {
    expect(g.getAttribute('clip-path')).toBe(`url(#${initial[i]})`)
    expect(document.getElementById(initial[i])?.firstElementChild?.getAttribute('width')).toBe(i ? '95' : '200')
  })
})

it('is passive and treats the label as text, even with untrusted extra props', () => {
  const label = '<a href="bad">2</a>'
  const extra = { tabIndex: 0, role: 'button' }
  const { container } = render(<svg><RegionOverlay {...extra} clip={{ ...clip, ...extra }}
    marks={[{ type: 'callout', anchor: clip, label }]} /></svg>)
  const group = container.querySelector('svg > g')!
  expect(group.getAttribute('pointer-events')).toBe('none')
  expect(group.getAttribute('aria-hidden')).toBe('true')
  expect(container.querySelector('[tabindex], [role], a')).toBeNull()
  expect(group.querySelector('text')?.textContent).toBe(label)
})
