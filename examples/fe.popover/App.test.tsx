// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('demonstrates the popover interaction through the public package', () => {
  render(<App />)
  const trigger = screen.getByRole('button', { name: 'Filter checks' })
  trigger.focus()
  fireEvent.click(trigger)
  expect(trigger.getAttribute('aria-expanded')).toBe('true')
  expect(screen.getByRole('dialog', { name: 'Check filters' })).toBeTruthy()
  const option = screen.getByRole('checkbox', { name: 'Only failing checks' })
  fireEvent.click(option)
  expect((option as HTMLInputElement).checked).toBe(true)
  // Interacting inside the panel keeps it open.
  expect(trigger.getAttribute('aria-expanded')).toBe('true')
  expect(screen.getByText('1 active filter')).toBeTruthy()
  fireEvent.pointerDown(document.body)
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(document.activeElement).toBe(trigger)
})

it('keeps the branch control usable and reports the combined filter count', () => {
  render(<App />)
  fireEvent.click(screen.getByRole('button', { name: 'Filter checks' }))
  const branch = screen.getByRole('combobox', { name: 'Branch' })
  fireEvent.change(branch, { target: { value: 'release/0.4.2' } })
  fireEvent.click(screen.getByRole('checkbox', { name: 'Only checks I triggered' }))
  expect(screen.getByText('2 active filters')).toBeTruthy()
  fireEvent.keyDown(branch, { key: 'Escape' })
  expect(screen.queryByRole('dialog')).toBeNull()
})
