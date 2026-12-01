// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import App from './App.js'

it('runs the unified-diff-block example', () => {
  render(<App />)
  expect(screen.getByRole('region', { name: 'Server diff' }).textContent).toContain('+Second edition')
  fireEvent.click(screen.getByRole('checkbox', { name: 'Show local preview' }))
  expect(screen.getByRole('region', { name: 'Local preview' }).textContent).toContain('+Working draft')
})
