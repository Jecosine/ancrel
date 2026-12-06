// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('identifies document visibility and format with readable labels', () => {
  render(<App />)
  expect(screen.getByText('Internal').dataset).toMatchObject({ tone: 'accent', variant: 'soft' })
  expect(screen.getByText('Markdown').dataset).toMatchObject({ tone: 'neutral', variant: 'outline' })
  expect(screen.getByText('Public').dataset).toMatchObject({ tone: 'success', variant: 'soft' })
  expect(screen.getByText('Draft').dataset).toMatchObject({ tone: 'warning', variant: 'soft' })
})

it('keeps every category readable as text without adding a tab stop', () => {
  render(<App />)
  const row = screen.getByRole('row', { name: 'Design notes Markdown Internal' })
  for (const label of ['Markdown', 'Internal']) {
    const badge = screen.getByText(label)
    expect(row.contains(badge)).toBe(true)
    expect(badge.tagName).toBe('SPAN')
    expect(badge.tabIndex).toBe(-1)
  }
})
