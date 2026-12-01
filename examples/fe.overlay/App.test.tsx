// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('demonstrates the overlay interaction through the public package', () => {
  render(<App />)
  const trigger = screen.getByRole('button', { name: 'Open preview' })
  trigger.focus()
  fireEvent.click(trigger)
  const panel = screen.getByRole('dialog', { name: 'Preview' })
  expect(panel.closest<HTMLElement>('[data-ac="Portal"]')?.dataset).toMatchObject({ theme: 'light', density: 'compact' })
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close preview' }))
  fireEvent.keyDown(panel, { key: 'Escape' })
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(document.activeElement).toBe(trigger)
})
