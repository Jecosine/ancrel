// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('summarizes a partial selection as mixed and completes it from the header', () => {
  render(<App />)
  const all = screen.getByRole<HTMLInputElement>('checkbox', { name: 'Select all files' })
  const notes = screen.getByRole<HTMLInputElement>('checkbox', { name: 'Select Release notes' })
  const changelog = screen.getByRole<HTMLInputElement>('checkbox', { name: 'Select Changelog' })
  expect(notes.checked).toBe(true)
  expect(changelog.checked).toBe(false)
  expect(all.indeterminate).toBe(true)
  expect(all.getAttribute('aria-checked')).toBe('mixed')
  expect(screen.getByRole('status').textContent).toBe('1 of 3 files selected')

  fireEvent.click(changelog)
  expect(all.getAttribute('aria-checked')).toBe('mixed')
  expect(screen.getByRole('status').textContent).toBe('2 of 3 files selected')

  fireEvent.click(all)
  expect(all.indeterminate).toBe(false)
  expect(all.getAttribute('aria-checked')).toBe('true')
  expect(screen.getByRole('status').textContent).toBe('3 of 3 files selected')
  expect(screen.getByRole<HTMLInputElement>('checkbox', { name: 'Select Migration guide' }).checked).toBe(true)
})

it('toggles a single row without changing the others', () => {
  render(<App />)
  const notes = screen.getByRole<HTMLInputElement>('checkbox', { name: 'Select Release notes' })
  const changelog = screen.getByRole<HTMLInputElement>('checkbox', { name: 'Select Changelog' })
  fireEvent.click(notes)
  expect(notes.checked).toBe(false)
  expect(changelog.checked).toBe(false)
  expect(screen.getByRole('status').textContent).toBe('0 of 3 files selected')
  expect(screen.getByRole<HTMLInputElement>('checkbox', { name: 'Select all files' }).getAttribute('aria-checked')).toBe('false')
  fireEvent.click(changelog)
  expect(changelog.checked).toBe(true)
  expect(notes.checked).toBe(false)
})
