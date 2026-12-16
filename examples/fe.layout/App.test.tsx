// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('groups the fields and keeps Reset in the label row without moving the control', () => {
  render(<App />)
  expect(screen.getByRole('group', { name: 'Schedule' })).toBeTruthy()
  const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'Name' })
  const reset = screen.getByRole('button', { name: 'Reset name' })
  expect(reset.closest('.ac-FieldHeader')?.contains(screen.getByText('Name'))).toBe(true)
  fireEvent.click(reset)
  expect(input.value).toBe('')
  expect(screen.queryByRole('button', { name: 'Reset name' })).toBeNull()
})

it('reports the save from the divided action bar', () => {
  render(<App />)
  fireEvent.click(screen.getByRole('button', { name: 'Save job' }))
  expect(screen.getByRole('status').textContent).toBe('Saved Nightly build.')
})
