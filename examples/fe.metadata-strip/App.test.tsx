// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('keeps the package, status and import when the inspector opens', () => {
  render(<App />)
  const facts = screen.getByText('Package').closest('[data-variant]')
  expect(facts?.getAttribute('data-variant')).toBe('inline')
  fireEvent.click(screen.getByText('Inspector layout'))
  expect(facts?.getAttribute('data-variant')).toBe('inspector')
  expect(screen.getByText('Passed')).toBeTruthy()
  expect(screen.getByText("import { Button } from '@ancrel/ui'")).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Copy' })).toBeTruthy()
})
