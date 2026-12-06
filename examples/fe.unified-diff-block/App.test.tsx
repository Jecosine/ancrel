// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('runs the unified-diff-block example', () => {
  render(<App />)
  const server = screen.getByRole('region', { name: 'Server diff' })
  expect(server.textContent).toContain('+Second edition')
  expect(server.textContent).toContain('@@ -8,3 +8,4 @@')
  expect(server.querySelectorAll('.ac-Diff-row[data-kind="add"]')).toHaveLength(2)
  expect(screen.queryByRole('region', { name: 'Local preview · notes.txt' })).toBeNull()
  fireEvent.click(screen.getByRole('checkbox', { name: 'Show local preview' }))
  expect(screen.queryByRole('region', { name: 'Server diff' })).toBeNull()
  expect(screen.getByRole('region', { name: 'Local preview · notes.txt' }).textContent).toContain('+Working draft')
  expect(screen.getByRole('region', { name: 'Local preview · summary.txt' }).textContent).toContain('+Pages: 14')
  fireEvent.click(screen.getByRole('checkbox', { name: 'Show local preview' }))
  expect(screen.getByRole('region', { name: 'Server diff' }).textContent).toContain('+Second edition')
})
