// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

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
