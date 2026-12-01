// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('exercises the table example through the public package', () => {
  render(<App />)
  expect(screen.getByRole('table', { name: 'Materials' }).dataset.stickyHeader).toBe('true')
  expect(screen.getByRole('columnheader', { name: 'Sheets' }).getAttribute('aria-sort')).toBe('descending')
  expect(screen.getByRole('row', { name: 'Paper 120' }).getAttribute('aria-selected')).toBe('true')
  expect(screen.getByRole('cell', { name: '16' }).dataset.numeric).toBe('true')
})
