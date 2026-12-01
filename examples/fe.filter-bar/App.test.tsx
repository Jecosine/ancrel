// @vitest-environment jsdom
import { fireEvent, render } from '@testing-library/react'
import { expect, it } from 'vitest'
import App from './App.js'

it('runs the filter-bar example', () => {
  const view = render(<App />)
  const search = view.getByRole('searchbox', { name: 'Find a project' })
  fireEvent.click(view.getByRole('button', { name: 'Pinned' }))
  fireEvent.change(view.getByRole('combobox', { name: 'Region' }), { target: { value: 'East' } })
  fireEvent.change(search, { target: { value: 'at' } })
  expect(view.getByText('Active filters: 3')).toBeTruthy()
  expect(view.getAllByRole('listitem').map(node => node.textContent)).toEqual(['Atlas'])
  fireEvent.click(view.getByRole('button', { name: 'Reset filters' }))
  expect(view.getAllByRole('listitem')).toHaveLength(3)
})
