// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('reveals the attempt table from the summary and hides it again', () => {
  render(<App />)
  const summary = screen.getByRole('button', { name: 'Migration step failed' })
  const details = document.getElementById(summary.getAttribute('aria-controls')!) as HTMLDetailsElement
  expect(details.open).toBe(false)
  expect(summary.getAttribute('aria-expanded')).toBe('false')
  fireEvent.click(summary)
  expect(details.open).toBe(true)
  expect(screen.getByRole('table', { name: 'Migration attempts' })).toBeTruthy()
  fireEvent.click(summary)
  expect(details.open).toBe(false)
})

it('lets a second control drive the same controlled disclosure', () => {
  render(<App />)
  const summary = screen.getByRole('button', { name: 'Migration step failed' })
  const details = document.getElementById(summary.getAttribute('aria-controls')!) as HTMLDetailsElement
  const toggle = screen.getByRole('button', { name: 'Toggle attempt log' })
  fireEvent.click(toggle)
  expect(details.open).toBe(true)
  expect(toggle.getAttribute('aria-expanded')).toBe('true')
  fireEvent.click(toggle)
  expect(details.open).toBe(false)
  expect(summary.getAttribute('aria-expanded')).toBe('false')
})

it('keeps a nested disclosure independent of the outer one', () => {
  render(<App />)
  fireEvent.click(screen.getByRole('button', { name: 'Migration step failed' }))
  const nested = screen.getByRole('button', { name: 'Connection settings' })
  const nestedDetails = document.getElementById(nested.getAttribute('aria-controls')!) as HTMLDetailsElement
  expect(nestedDetails.open).toBe(false)
  fireEvent.click(nested)
  expect(nestedDetails.open).toBe(true)
  expect(screen.getByRole('table', { name: 'Migration environment' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Retry migration' })).toBeTruthy()
})
