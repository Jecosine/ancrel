// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('keeps exactly one current area and updates its result', () => {
  render(<App />)
  expect(screen.getByRole('navigation', { name: 'Project areas' })).toBeTruthy()
  for (const [name, result] of [['Test runs', '42 tests passed'], ['Builds', 'Build 1284 passed']]) {
    fireEvent.click(screen.getByRole('button', { name }))
    expect(screen.getByRole('button', { current: 'page' }).textContent).toBe(name)
    expect(screen.getByRole('status').textContent).toBe(result)
  }
})
