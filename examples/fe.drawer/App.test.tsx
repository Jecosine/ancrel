// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('demonstrates the drawer interaction through the public package', () => {
  render(<App />)
  for (const side of ['left', 'right']) {
    const trigger = screen.getByRole('button', { name: 'Inspect from ' + side })
    trigger.focus()
    fireEvent.click(trigger)
    expect(screen.getByRole('dialog', { name: 'Page details' }).dataset.side).toBe(side)
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(trigger)
  }
})
