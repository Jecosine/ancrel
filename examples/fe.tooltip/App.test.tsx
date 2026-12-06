// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('demonstrates the tooltip interaction through the public package', () => {
  render(<App />)
  const button = screen.getByRole('button', { name: 'Print' })
  act(() => button.focus())
  const hint = screen.getByRole('tooltip')
  expect(hint.textContent).toBe('Keyboard shortcut: Ctrl + P')
  expect(button.getAttribute('aria-describedby')).toBe(hint.id)
  fireEvent.keyDown(button, { key: 'Escape' })
  expect(screen.queryByRole('tooltip')).toBeNull()
  expect(document.activeElement).toBe(button)
})

it('keeps the accessible name of an icon-only trigger and shows its hint on focus', () => {
  render(<App />)
  const copy = screen.getByRole('button', { name: 'Copy link' })
  act(() => copy.focus())
  expect(screen.getByRole('tooltip').textContent).toBe('Copy a link to this page')
  act(() => copy.blur())
  expect(screen.queryByRole('tooltip')).toBeNull()
  const notes = screen.getByRole('button', { name: 'Release notes' })
  fireEvent.mouseEnter(notes)
  expect(screen.getByRole('tooltip').textContent).toMatch(/without the hover delay/)
})
