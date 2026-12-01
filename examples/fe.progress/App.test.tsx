// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('exercises the progress catalog example through its public import', () => {
  render(<App />)
  const bar = screen.getByRole('progressbar', { name: 'Pages reviewed' })
  expect(bar.hasAttribute('aria-valuenow')).toBe(false)
  const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Review one page' })
  for (let page = 1; page <= 4; page++) {
    fireEvent.click(button)
    expect(bar.getAttribute('aria-valuenow')).toBe(String(page))
    expect(screen.getByText(page * 25 + '%')).toBeTruthy()
  }
  expect(button.disabled).toBe(true)
})
