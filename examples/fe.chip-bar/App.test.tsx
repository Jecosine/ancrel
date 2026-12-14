// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('keeps independent native buttons in a named group', () => {
  render(<App />)
  const group = within(screen.getByRole('group', { name: 'Build checks' }))
  expect(group.queryByRole('tab')).toBeNull()
  const buttons = group.getAllByRole('button')
  expect(buttons).toHaveLength(7)
  for (const button of buttons.slice(0, -1)) {
    button.focus()
    expect(document.activeElement).toBe(button)
    expect(button.getAttribute('aria-pressed')).toBe('false')
  }
})

it('combines filters, removes a single check and resets all', () => {
  render(<App />)
  const clear = screen.getByRole<HTMLButtonElement>('button', { name: 'Clear' })
  expect(clear.disabled).toBe(true)
  const tests = screen.getByRole('button', { name: 'Tests' })
  fireEvent.click(tests)
  fireEvent.click(screen.getByRole('button', { name: 'Preview' }))
  expect(tests.getAttribute('aria-pressed')).toBe('true')
  expect(screen.getByRole('status').textContent).toBe('Tests, Preview')
  fireEvent.click(tests)
  expect(screen.getByRole('status').textContent).toBe('Preview')
  expect(clear.disabled).toBe(false)
  fireEvent.click(clear)
  expect(screen.getByRole('status').textContent).toBe('All checks')
  expect(screen.queryByRole('button', { pressed: true })).toBeNull()
  expect(clear.disabled).toBe(true)
})
