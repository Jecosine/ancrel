// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

function openReview() {
  render(<App />)
  const trigger = screen.getByRole('button', { name: 'Review build #4821' })
  trigger.focus()
  fireEvent.click(trigger)
  const sheet = screen.getByRole('dialog', { name: 'Review build #4821' })
  return { trigger, sheet }
}

it('steps through heights and remembers the controlled height on reopen', () => {
  const { sheet, trigger } = openReview()
  expect(sheet.getAttribute('aria-modal')).toBe('true')
  const handle = within(sheet).getByRole('button', { name: 'Resize sheet' })
  expect(sheet.dataset.detent).toBe('half')
  fireEvent.keyDown(handle, { key: 'Home' })
  expect(sheet.dataset.detent).toBe('peek')
  fireEvent.click(handle)
  expect(sheet.dataset.detent).toBe('half')
  fireEvent.keyDown(handle, { key: 'ArrowUp' })
  expect(sheet.dataset.detent).toBe('full')
  fireEvent.keyDown(handle, { key: 'Escape' })
  expect(sheet.isConnected).toBe(false)
  expect(document.activeElement).toBe(trigger)
  fireEvent.click(trigger)
  expect(screen.getByRole('dialog').dataset.detent).toBe('full')
  fireEvent.click(screen.getByRole('button', { name: 'Close' }))
  expect(screen.getByText('Awaiting review')).toBeTruthy()
})

it('only approves on explicit confirmation and returns focus', () => {
  const { trigger } = openReview()
  fireEvent.click(screen.getByRole('button', { name: 'Approve build' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByText('Approved')).toBeTruthy()
  expect(document.activeElement).toBe(trigger)
})
