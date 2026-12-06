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

it('closes only the top layer and restores focus one level at a time', () => {
  render(<App />)
  const trigger = screen.getByRole('button', { name: 'Open preview' })
  trigger.focus()
  fireEvent.click(trigger)
  const opener = screen.getByRole('button', { name: 'Discard changes' })
  // A pointer press focuses the button it activates; jsdom needs that step spelled out.
  opener.focus()
  fireEvent.click(opener)
  const nested = screen.getByRole('dialog', { name: 'Discard changes' })
  expect(nested.closest<HTMLElement>('[data-ac="Portal"]')?.dataset).toMatchObject({ theme: 'light', density: 'compact' })
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Keep editing' }))
  fireEvent.keyDown(nested, { key: 'Escape' })
  expect(screen.queryByRole('dialog', { name: 'Discard changes' })).toBeNull()
  expect(screen.getByRole('dialog', { name: 'Preview' })).toBeTruthy()
  expect(document.activeElement).toBe(opener)
  fireEvent.keyDown(screen.getByRole('dialog', { name: 'Preview' }), { key: 'Escape' })
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(document.activeElement).toBe(trigger)
})
