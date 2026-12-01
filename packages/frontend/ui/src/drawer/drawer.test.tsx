import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { Drawer } from './index.js'

afterEach(cleanup)

it('defaults to the right edge and updates the edge of an open drawer', () => {
  const props = { open: true, title: 'Details', onOpenChange: vi.fn() }
  const view = render(<Drawer {...props} />)
  const drawer = screen.getByRole('dialog')
  expect(drawer.dataset.side).toBe('right')
  expect(drawer.parentElement?.dataset.side).toBe('right')
  expect(drawer.hasAttribute('aria-describedby')).toBe(false)
  view.rerender(<Drawer {...props} side="left" />)
  expect(drawer.dataset.side).toBe('left')
  expect(drawer.parentElement?.dataset.side).toBe('left')
})
