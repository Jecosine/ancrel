// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import App from './App.js'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

it('demonstrates the toast interaction through the public package', () => {
  render(<App />)
  const save = screen.getByText('Save draft')
  fireEvent.click(save)
  fireEvent.click(save)
  expect(screen.getAllByText('Draft saved.')).toHaveLength(2)
  fireEvent.click(screen.getAllByRole('button', { name: 'Dismiss' })[0])
  expect(screen.getAllByText('Draft saved.')).toHaveLength(1)
  expect(screen.getByRole('status').getAttribute('aria-live')).toBe('polite')
})

it('routes the danger tone to the assertive lane and keeps a pinned notification', () => {
  vi.useFakeTimers()
  render(<App />)
  fireEvent.click(screen.getByText('Delete draft'))
  expect(screen.getByRole('alert').textContent).toMatch(/Draft deleted permanently\./)
  fireEvent.click(screen.getByText('Request review'))
  act(() => { vi.advanceTimersByTime(10000) })
  // The pinned review request outlives the default deadline of the other tones.
  expect(screen.queryByText('Draft deleted permanently.')).toBeNull()
  expect(screen.getByText('Review request stays until you dismiss it.')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
  expect(screen.queryByText('Review request stays until you dismiss it.')).toBeNull()
})
