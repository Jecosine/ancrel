// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('exercises the error-card catalog example through its public import', () => {
  render(<App />)
  expect(screen.getByRole('alert').textContent).toContain('E_DUPLICATE')
  fireEvent.click(screen.getByRole('button', { name: 'Rename document' }))
  const field = screen.getByRole<HTMLInputElement>('textbox', { name: 'Document title' })
  expect(field.value).toBe('Untitled')
  expect(screen.queryByRole('alert')).toBeNull()
  fireEvent.change(field, { target: { value: 'Release notes' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save title' }))
  expect(screen.getByRole('alert').textContent).toContain('E_DUPLICATE')
  fireEvent.click(screen.getByRole('button', { name: 'Rename document' }))
  expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Document title' }).value).toBe('Release notes')
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(screen.getByRole('alert').textContent).toContain('E_DUPLICATE')
})
