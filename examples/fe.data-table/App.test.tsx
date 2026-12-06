// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('runs the data-table example', () => {
  const view = render(<App />)
  fireEvent.click(view.getByRole('checkbox', { name: 'Select b1284' }))
  expect((view.getByRole('checkbox', { name: 'Select page' }) as HTMLInputElement).indeterminate).toBe(true)
  fireEvent.click(view.getByRole('button', { name: 'Next' }))
  fireEvent.click(view.getByRole('checkbox', { name: 'Select b1281' }))
  fireEvent.click(view.getByRole('button', { name: 'Rerun selected (2)' }))
  expect(view.getByText('Queued')).toBeTruthy()
  fireEvent.click(view.getByRole('button', { name: 'Previous' }))
  expect(view.getAllByText('Queued')).toHaveLength(1)
  expect(view.getByText('Running')).toBeTruthy()
  expect(view.getByText('Failed')).toBeTruthy()
})

it('sorts by duration from the first page', () => {
  const view = render(<App />)
  fireEvent.click(view.getByRole('button', { name: 'Next' }))
  fireEvent.click(view.getByRole('button', { name: 'Longest' }))
  expect(view.getAllByRole('row')[1].textContent).toContain('#1281')
  expect(view.getByText('Page 1 of 2')).toBeTruthy()
})
