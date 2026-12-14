// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('stacks commands without changing instruction order', () => {
  render(<App />)
  const list = screen.getByRole('list')
  const toggle = screen.getByRole('button', { name: 'Split when space allows' })
  expect(list.dataset.layout).toBe('split')
  fireEvent.click(toggle)
  expect(list.dataset.layout).toBe('stack')
  expect(toggle.getAttribute('aria-pressed')).toBe('false')
  expect(screen.getAllByRole('heading').map(h => h.textContent)).toEqual(['Install dependencies', 'Start the server'])
  expect(screen.getAllByRole('listitem')[1].textContent).toContain('pnpm dev')
})
