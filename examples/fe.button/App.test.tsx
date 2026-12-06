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

it('keeps one segment of the save scope pressed and reports the chosen scope', () => {
  render(<App />)
  const page = screen.getByRole('button', { name: 'This page', pressed: true })
  const document = screen.getByRole('button', { name: 'Whole document', pressed: false })
  expect(screen.getByText('Release notes · this page only')).toBeTruthy()
  fireEvent.click(document)
  expect(screen.getByRole('button', { name: 'This page', pressed: false })).toBe(page)
  expect(screen.getByRole('button', { name: 'Whole document', pressed: true })).toBe(document)
  expect(screen.getByText('Release notes · the whole document')).toBeTruthy()
})

it('clears a finished save when the changes are discarded', () => {
  vi.useFakeTimers()
  render(<App />)
  fireEvent.click(screen.getByRole('button', { name: 'Save draft' }))
  act(() => vi.advanceTimersByTime(1000))
  expect(screen.getByRole('status').textContent).toBe('Draft saved')
  fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }))
  expect(screen.getByRole('status').textContent).toBe('')
})
