// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(() => {
  cleanup()
  localStorage.clear()
})

function separator() {
  return document.querySelector<HTMLElement>('[data-ac="CollapsibleSplitSeparator"]')!
}

it('commits keyboard resizes, collapses a pane, and switches to the vertical sidebar', () => {
  render(<App />)
  const handle = separator()
  expect(handle.getAttribute('aria-orientation')).toBe('vertical')
  expect(handle.getAttribute('aria-valuenow')).toBe('260')
  fireEvent.keyDown(handle, { key: 'ArrowRight' })
  expect(handle.getAttribute('aria-valuenow')).toBe('276')
  expect(screen.getByText(/Committed: 276px/)).toBeTruthy()

  fireEvent.click(screen.getByRole('button', { name: /Preview/ }))
  expect(handle.hidden).toBe(true)
  expect(screen.getByText(/Both panes keep their title bars/).closest('.ac-CollapsibleSplit-content')?.hasAttribute('hidden')).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: /Preview/ }))
  expect(handle.hidden).toBe(false)

  fireEvent.click(screen.getByRole('button', { name: 'Sidebar' }))
  const vertical = separator()
  expect(vertical.getAttribute('aria-orientation')).toBe('horizontal')
  expect(screen.getByRole('button', { name: /Dispatch queue/ })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /Dispatch queue/ }))
  expect(vertical.hidden).toBe(true)
})
