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

it('links the validation message to the control and reports a valid save', () => {
  render(<App />)
  const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'File name' })
  const form = input.closest('form')!
  fireEvent.submit(form)
  expect(input.getAttribute('aria-invalid')).toBe('true')
  const describedBy = input.getAttribute('aria-describedby')!.split(' ')
  expect(document.getElementById(describedBy[describedBy.length - 1])?.textContent).toBe('Enter a file name before saving.')
  expect(screen.getByRole('status').textContent).toBe('')
  fireEvent.change(input, { target: { value: 'readme.txt' } })
  fireEvent.submit(form)
  expect(input.getAttribute('aria-invalid')).toBeNull()
  expect(screen.getByRole('status').textContent).toBe('Saved readme.txt.')
})

it('shows Clear in the label row only while the field has text', () => {
  render(<App />)
  const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'File name' })
  expect(screen.queryByRole('button', { name: 'Clear file name' })).toBeNull()
  fireEvent.change(input, { target: { value: 'readme.txt' } })
  const clear = screen.getByRole('button', { name: 'Clear file name' })
  expect(clear.closest('.ac-FieldHeader')?.querySelector('label')?.textContent).toContain('File name')
  fireEvent.click(clear)
  expect(input.value).toBe('')
  expect(screen.queryByRole('button', { name: 'Clear file name' })).toBeNull()
})
