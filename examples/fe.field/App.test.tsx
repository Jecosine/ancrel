// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('exercises the field example through the public package', () => {
  render(<App />)
  const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'File name' })
  expect(input.validity.valueMissing).toBe(true)
  expect(document.getElementById(input.getAttribute('aria-describedby')!)?.textContent).toBe('Include the file extension.')
  fireEvent.change(input, { target: { value: 'readme.txt' } })
  expect(input.validity.valid).toBe(true)
})
