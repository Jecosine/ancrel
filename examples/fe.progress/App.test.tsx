// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('exercises the progress catalog example through its public import', () => {
  render(<App />)
  const bar = screen.getByRole('progressbar', { name: 'Pages reviewed' })
  expect(bar.hasAttribute('aria-valuenow')).toBe(false)
  expect(screen.queryByText('0%')).toBeNull()
  const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Review one page' })
  const restart = screen.getByRole<HTMLButtonElement>('button', { name: 'Start over' })
  expect(restart.disabled).toBe(true)
  for (let page = 1; page <= 4; page++) {
    fireEvent.click(button)
    expect(bar.getAttribute('aria-valuenow')).toBe(String(page))
    expect(screen.getByText(page * 25 + '%')).toBeTruthy()
  }
  expect(button.disabled).toBe(true)
  fireEvent.click(restart)
  expect(bar.hasAttribute('aria-valuenow')).toBe(false)
  expect(button.disabled).toBe(false)
  expect(restart.disabled).toBe(true)
})
