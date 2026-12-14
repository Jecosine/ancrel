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

it('switches live to a bottom panel with a single safe area and internal scroll body', () => {
  const props = { open: true, title: 'Drawer', onOpenChange: vi.fn(), children: 'Contents' }
  const view = render(<Drawer {...props} side="left" />)
  const drawer = screen.getByRole('dialog')
  view.rerender(<Drawer {...props} side="bottom" />)
  expect(screen.getByRole('dialog')).toBe(drawer)
  expect(drawer.dataset.side).toBe('bottom')
  expect(drawer.parentElement?.dataset.side).toBe('bottom')
  expect(drawer.querySelector('.ac-ModalBody')?.textContent).toBe('Contents')
  expect(drawer.querySelectorAll('.ac-ModalSafeArea')).toHaveLength(1)
  expect(document.body.style.overflow).toBe('hidden')
  expect(view.container.hasAttribute('inert')).toBe(true)
  view.rerender(<Drawer {...props} />)
  expect(drawer.querySelector('.ac-ModalSafeArea')).toBeNull()
  view.unmount()
  expect(document.body.style.overflow).toBe('')
  expect(view.container.hasAttribute('inert')).toBe(false)
})
