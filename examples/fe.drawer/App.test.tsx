// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('demonstrates the drawer interaction through the public package', () => {
  render(<App />)
  for (const side of ['left', 'right', 'bottom']) {
    const trigger = screen.getByRole('button', { name: 'Review from the ' + side })
    trigger.focus()
    fireEvent.click(trigger)
    const panel = screen.getByRole('dialog', { name: 'Review changed files' })
    expect(panel.dataset.side).toBe(side)
    expect(screen.getByRole('table', { name: 'Files in this release' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Close file review' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(trigger)
  }
})

it('closes from the footer actions and restores focus to the opening control', () => {
  render(<App />)
  const trigger = screen.getByRole('button', { name: 'Review from the right' })
  trigger.focus()
  fireEvent.click(trigger)
  fireEvent.click(screen.getByRole('button', { name: 'Request changes' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(document.activeElement).toBe(trigger)
  fireEvent.click(trigger)
  const panel = screen.getByRole('dialog', { name: 'Review changed files' })
  fireEvent.keyDown(panel, { key: 'Escape' })
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(document.activeElement).toBe(trigger)
})
