// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import App from './App.js'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

it('shows progress while saving and makes the action available again on completion', () => {
  vi.useFakeTimers()
  render(<App />)
  fireEvent.click(screen.getByRole('button', { name: 'Save draft' }))
  const busy = screen.getByRole('button', { name: 'Saving draft', busy: true }) as HTMLButtonElement
  expect(busy.disabled).toBe(true)
  act(() => vi.advanceTimersByTime(1000))
  expect(screen.getByRole('status').textContent).toBe('Draft saved')
  expect((screen.getByRole('button', { name: 'Save draft' }) as HTMLButtonElement).disabled).toBe(false)
})
