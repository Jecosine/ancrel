// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('exercises the table example through the public package', () => {
  render(<App />)
  expect(screen.getByRole('table', { name: 'Build jobs' }).dataset.stickyHeader).toBe('true')
  expect(screen.getByRole('columnheader', { name: 'Duration (s)' }).getAttribute('aria-sort')).toBe('descending')
  expect(screen.getByRole('row', { name: /Docs export/ }).getAttribute('aria-selected')).toBe('true')
  expect(screen.getByRole('row', { name: /Build packages/ }).getAttribute('aria-selected')).toBe('false')
  expect(screen.getByRole('cell', { name: '214' }).dataset.numeric).toBe('true')
  expect(screen.getByRole('cell', { name: '214' }).dataset.mono).toBe('true')
})

it('names each row with a row header and keeps the numeric columns aligned', () => {
  render(<App />)
  const rows = screen.getAllByRole('row')
  // One header row plus one row per job.
  expect(rows).toHaveLength(6)
  for (const header of screen.getAllByRole('rowheader')) {
    expect(header.getAttribute('scope')).toBe('row')
  }
  const numericHeads = screen.getAllByRole('columnheader').filter(head => head.dataset.numeric === 'true')
  expect(numericHeads.map(head => head.textContent)).toEqual(['Files changed', 'Duration (s)'])
})
