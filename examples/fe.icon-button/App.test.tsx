// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('keeps the toggle name stable across pin and unpin actions', () => {
  render(<App />)
  fireEvent.click(screen.getByRole('button', { name: 'Pin note', pressed: false }))
  expect(screen.getByText('Pinned')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Pin note', pressed: true }))
  expect(screen.getByText('Unpinned')).toBeTruthy()
})

it('reports a single action once and leaves the unavailable action disabled', () => {
  render(<App />)
  const copy = screen.getByRole('button', { name: 'Copy link' })
  expect(copy.hasAttribute('aria-pressed')).toBe(false)
  expect(screen.getByRole('status').textContent).toBe('')
  fireEvent.click(copy)
  expect(screen.getByRole('status').textContent).toBe('Link copied')
  const archive = screen.getByRole('button', { name: 'Archive note' }) as HTMLButtonElement
  expect(archive.disabled).toBe(true)
  fireEvent.click(archive)
  expect(screen.getByText('Unpinned')).toBeTruthy()
})
