// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('exercises the tabs catalog example through its public import', () => {
  render(<App />)
  const preview = screen.getByRole('tab', { name: 'Preview' })
  fireEvent.keyDown(preview, { key: 'ArrowRight' })
  const source = screen.getByRole('tab', { name: 'Source' })
  expect(document.activeElement).toBe(source)
  expect(screen.getByRole('tabpanel', { name: 'Preview' })).toBeTruthy()
  fireEvent.keyDown(source, { key: 'Enter' })
  expect(screen.getByRole('tabpanel', { name: 'Source' }).textContent).toMatch(/^# /)
})
