// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import App from './App.js'

afterEach(() => { cleanup(); vi.restoreAllMocks() })

it('runs the filter-bar example', () => {
  const view = render(<App />)
  const search = view.getByRole('searchbox', { name: 'Find a project' })
  const names = () => view.getAllByRole('row').slice(1).map(row => row.querySelector('td')!.textContent)
  fireEvent.click(view.getByRole('button', { name: 'Pinned' }))
  fireEvent.change(view.getByRole('combobox', { name: 'Region' }), { target: { value: 'East' } })
  fireEvent.change(search, { target: { value: 'at' } })
  expect(view.getByText('Active filters: 3')).toBeTruthy()
  expect(names()).toEqual(['Atlas'])
  fireEvent.click(view.getByRole('button', { name: 'Reset filters' }))
  expect(names()).toEqual(['Atlas', 'Beacon', 'Cedar'])
})

it('shows the empty state when no project matches', () => {
  const view = render(<App />)
  fireEvent.change(view.getByRole('searchbox', { name: 'Find a project' }), { target: { value: 'zz' } })
  expect(view.getByText('No projects match')).toBeTruthy()
  expect(view.getAllByRole('row')).toHaveLength(2)
})

it('retains the query and selected region across sheet visits and clears a chip', () => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 390, 60))
  const view = render(<App />)
  const search = view.getByRole('searchbox') as HTMLInputElement
  fireEvent.change(search, { target: { value: 'a' } })
  const toggle = view.getByRole('button', { name: 'Filters' })
  fireEvent.click(toggle)
  const region = view.getByRole('combobox') as HTMLSelectElement
  fireEvent.change(region, { target: { value: 'West' } })
  fireEvent.click(view.getByRole('button', { name: 'Close' }))
  expect(document.activeElement).toBe(toggle)
  expect(search.value).toBe('a')
  expect(view.queryByText('Atlas')).toBeNull()
  fireEvent.click(toggle)
  expect(view.getByRole('combobox')).toBe(region)
  expect(region.value).toBe('West')
  fireEvent.keyDown(document, { key: 'Escape' })
  fireEvent.click(view.getByRole('button', { name: 'Remove West' }))
  expect(view.getByText('Atlas')).toBeTruthy()
})
