// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('exercises the checkbox example through the public package', () => {
  render(<App />)
  const numbers = screen.getByRole<HTMLInputElement>('checkbox', { name: 'Include page numbers' })
  const duplex = screen.getByRole<HTMLInputElement>('checkbox', { name: 'Double-sided' })
  expect(numbers.checked).toBe(true)
  expect(duplex.checked).toBe(false)
  fireEvent.click(screen.getByText('Double-sided'))
  expect(duplex.checked).toBe(true)
  expect(numbers.checked).toBe(true)
})
