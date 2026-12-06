// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('moves the roving tab stop without changing the selected panel', () => {
  render(<App />)
  const checks = screen.getByRole('tab', { name: 'Checks' })
  expect(checks.getAttribute('aria-selected')).toBe('true')
  expect(checks.getAttribute('tabindex')).toBe('0')
  fireEvent.keyDown(checks, { key: 'ArrowRight' })
  const artifacts = screen.getByRole('tab', { name: 'Artifacts' })
  expect(document.activeElement).toBe(artifacts)
  // Manual activation: the panel only changes on Enter, Space or a click.
  expect(screen.getByRole('tabpanel', { name: 'Checks' })).toBeTruthy()
  fireEvent.keyDown(artifacts, { key: 'Enter' })
  expect(screen.getByRole('tabpanel', { name: 'Artifacts' }).textContent).toMatch(/docs-static\.tar\.gz/)
})

it('skips the disabled tab when the arrow keys wrap around', () => {
  render(<App />)
  const artifacts = screen.getByRole('tab', { name: 'Artifacts' })
  fireEvent.keyDown(artifacts, { key: 'ArrowRight' })
  const summary = screen.getByRole('tab', { name: 'Summary' })
  expect(document.activeElement).toBe(summary)
  expect(screen.getByRole('tab', { name: 'Rollback' }).hasAttribute('disabled')).toBe(true)
  fireEvent.keyDown(summary, { key: 'End' })
  expect(document.activeElement).toBe(artifacts)
  fireEvent.click(summary)
  expect(screen.getByRole('tabpanel', { name: 'Summary' }).textContent).toMatch(/Promote to production/)
})
