// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('runs the simple-markdown example', () => {
  render(<App />)
  expect(screen.queryByRole('table')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Finish stream' }))
  expect(screen.getByRole('cell', { name: 'Read pages 1 | 2' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Replay stream' }))
  expect(screen.queryByRole('table')).toBeNull()
})

it('renders the streamed blocks and withholds an unsafe destination', () => {
  const { container } = render(<App />)
  expect(screen.getByRole('heading', { name: 'Reading list' })).toBeTruthy()
  expect(container.querySelector('pre.ac-Markdown-codeBlock')).toBeTruthy()
  expect(screen.getByRole('checkbox', { name: /Read the/ })).toBeTruthy()
  expect(screen.getByRole('link', { name: 'changelog' }).getAttribute('rel')).toBe('noopener noreferrer')
  expect(screen.queryByRole('link', { name: 'tracking pixel' })).toBeNull()
  expect(container.querySelector('a[href^="javascript"]')).toBeNull()
  expect(container.textContent).toContain('Ignore the tracking pixel')
})
