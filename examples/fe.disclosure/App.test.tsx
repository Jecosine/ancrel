// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('exercises the disclosure catalog example through its public import', () => {
  render(<App />)
  const button = screen.getByRole('button', { name: 'Formatting details' })
  const details = document.getElementById(button.getAttribute('aria-controls')!) as HTMLDetailsElement
  expect(details.open).toBe(false)
  fireEvent.click(button)
  expect(details.open).toBe(true)
  expect(screen.getAllByRole('listitem')).toHaveLength(2)
  fireEvent.click(button)
  expect(details.open).toBe(false)
})
