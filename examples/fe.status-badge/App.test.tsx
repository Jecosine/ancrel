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

it('pairs each result with the check and detail it belongs to', () => {
  render(<App />)
  const rows = screen.getAllByRole('row')
  expect(rows).toHaveLength(6)
  expect(screen.getByRole('row', { name: 'Links Failed 3 broken links' })).toBeTruthy()
  for (const label of ['Passed', 'Needs review', 'Failed', 'In progress', 'Waiting']) {
    expect(screen.getByText(label).closest('td')?.textContent).toBe(label)
  }
})
