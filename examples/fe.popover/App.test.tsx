// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('demonstrates the popover interaction through the public package', () => {
  render(<App />)
  const trigger = screen.getByRole('button', { name: 'Display options' })
  fireEvent.click(trigger)
  const option = screen.getByRole('checkbox', { name: 'Show page numbers' })
  fireEvent.click(option)
  expect((option as HTMLInputElement).checked).toBe(true)
  expect(trigger.getAttribute('aria-expanded')).toBe('true')
  fireEvent.pointerDown(document.body)
  expect(screen.queryByRole('dialog')).toBeNull()
})
