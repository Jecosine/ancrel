// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('queues the default or alternate build and closes the popover', () => {
  render(<App />)
  expect(screen.getByRole('status').textContent).toBe('No build queued')
  fireEvent.click(screen.getByText('Build for Linux'))
  expect(screen.getByRole('status').textContent).toBe('Linux queued')
  for (const target of ['macOS', 'Windows']) {
    const menu = screen.getByRole('button', { name: 'Other build targets' })
    fireEvent.click(menu)
    fireEvent.click(screen.getByText('Build for ' + target))
    expect(screen.getByRole('status').textContent).toBe(target + ' queued')
    expect(screen.queryByText('Build for ' + target)).toBeNull()
    expect(document.activeElement).toBe(menu)
  }
})
