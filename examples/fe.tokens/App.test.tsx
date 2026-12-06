// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import App from './App.js'

afterEach(cleanup)

it('switches only the nested theme and preserves both density scopes', () => {
  render(<App />)
  const workspace = screen.getByRole('region', { name: 'Workspace' })
  const preview = screen.getByRole('region', { name: 'Local preview' })
  const toggle = screen.getByRole('button', { name: 'Switch preview theme' })
  expect(preview.dataset.theme).toBe('dark')
  fireEvent.click(toggle)
  expect(preview.dataset.theme).toBe('light')
  fireEvent.click(toggle)
  expect(preview.dataset.theme).toBe('dark')
  expect(workspace.hasAttribute('data-theme')).toBe(false)
  expect(workspace.dataset.density).toBe('comfortable')
  expect(preview.dataset.density).toBe('compact')
  expect(document.documentElement.hasAttribute('data-theme')).toBe(false)
})
