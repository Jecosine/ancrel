// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('retains the queued build across source, viewport and local appearance changes', () => {
  render(<App />)
  const run = screen.getByRole('button', { name: 'Run checks' })
  fireEvent.click(run)
  fireEvent.click(screen.getByRole('radio', { name: 'Code' }))
  expect(screen.getByText('Build.tsx')).toBeTruthy()
  fireEvent.click(screen.getByRole('radio', { name: 'Preview' }))
  fireEvent.click(screen.getByText('Theme'))
  fireEvent.click(screen.getByText('Density'))
  expect(run.closest('[data-theme="light"][data-density="compact"]')).toBeTruthy()
  fireEvent.click(screen.getByRole('radio', { name: 'Mobile' }))
  expect(run.closest('[data-viewport="mobile"]')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Queued' })).toBe(run)
  fireEvent.click(screen.getByRole('button', { name: 'Reset preview' }))
  expect(screen.getByRole('button', { name: 'Run checks' })).toBe(run)
})
