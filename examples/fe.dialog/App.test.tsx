// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import App from './App.js'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

it('keeps the confirmation disabled until the change list has been reviewed', () => {
  render(<App />)
  fireEvent.click(screen.getByRole('button', { name: 'Deploy to production' }))
  const panel = screen.getByRole('dialog', {
    name: 'Deploy release 0.4.2',
    description: 'Three component pages change in this release.',
  })
  expect(panel.getAttribute('aria-busy')).toBeNull()
  const deploy = screen.getByRole('button', { name: 'Deploy' })
  expect(deploy.hasAttribute('disabled')).toBe(true)
  fireEvent.click(screen.getByRole('checkbox', { name: 'I have reviewed the three changed pages' }))
  expect(deploy.hasAttribute('disabled')).toBe(false)
})

it('blocks dismissal while the deploy request is in flight and closes when it settles', () => {
  vi.useFakeTimers()
  render(<App />)
  fireEvent.click(screen.getByRole('button', { name: 'Deploy to production' }))
  fireEvent.click(screen.getByRole('checkbox', { name: 'I have reviewed the three changed pages' }))
  const panel = screen.getByRole('dialog', { name: 'Deploy release 0.4.2' })
  fireEvent.click(screen.getByRole('button', { name: 'Deploy' }))
  expect(panel.getAttribute('aria-busy')).toBe('true')
  expect(screen.getByRole('button', { name: 'Deploying' })).toBeTruthy()
  fireEvent.keyDown(panel, { key: 'Escape' })
  expect(panel.isConnected).toBe(true)
  act(() => { vi.advanceTimersByTime(1200) })
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByRole('status').textContent).toBe('Release 0.4.2 is live in production.')
})
