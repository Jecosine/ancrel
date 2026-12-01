// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('exercises the error-card catalog example through its public import', () => {
  render(<App />)
  expect(screen.getByRole('alert').textContent).toContain('E_DUPLICATE')
  fireEvent.click(screen.getByRole('button', { name: 'Rename document' }))
  expect(screen.getByRole('textbox', { name: 'Document title' })).toBeTruthy()
  expect(screen.queryByRole('alert')).toBeNull()
})
