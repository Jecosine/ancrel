import { createRef } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { Badge } from './index.js'

afterEach(cleanup)

it('renders inline text and forwards its span ref and native attributes', () => {
  const ref = createRef<HTMLSpanElement>()
  render(<Badge ref={ref} title="File category" className="entry">Archive</Badge>)
  const badge = screen.getByText('Archive')
  expect(badge).toBe(ref.current)
  expect(badge.tagName).toBe('SPAN')
  expect(badge.title).toBe('File category')
  expect(badge.classList.contains('entry')).toBe(true)
  expect(badge.dataset).toMatchObject({ ac: 'Badge', variant: 'soft', tone: 'neutral' })
})

it('renders all tone and variant combinations with the supplied content', () => {
  const { rerender } = render(<Badge>Draft</Badge>)
  for (const tone of ['neutral', 'accent', 'success', 'warning', 'danger', 'info'] as const) {
    for (const variant of ['soft', 'outline'] as const) {
      rerender(<Badge tone={tone} variant={variant}><strong>Draft</strong></Badge>)
      expect(screen.getByText('Draft').parentElement?.dataset).toMatchObject({ variant, tone })
    }
  }
})
