// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('labels every check and keeps the five monochrome glyphs distinct', () => {
  render(<App />)
  const shapes = new Set<string>()
  for (const label of ['Passed', 'Needs review', 'Failed', 'In progress', 'Waiting']) {
    const badge = screen.getByText(label).closest('[data-ac="StatusBadge"]')!
    shapes.add(badge.querySelector('svg')!.innerHTML)
  }
  expect(shapes.size).toBe(5)
})
