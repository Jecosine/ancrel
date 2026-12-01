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
