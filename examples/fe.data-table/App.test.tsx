// @vitest-environment jsdom
import { fireEvent, render } from '@testing-library/react'
import { expect, it } from 'vitest'
import App from './App.js'

it('runs the data-table example', () => {
  const view = render(<App />)
  fireEvent.click(view.getByRole('checkbox', { name: 'Select A' }))
  expect((view.getByRole('checkbox', { name: 'Select page' }) as HTMLInputElement).indeterminate).toBe(true)
  fireEvent.click(view.getByRole('button', { name: 'Next' }))
  fireEvent.click(view.getByRole('checkbox', { name: 'Select C' }))
  fireEvent.click(view.getByRole('button', { name: 'Pin selected (2)' }))
  expect(view.getByText('Yes')).toBeTruthy()
  fireEvent.click(view.getByRole('button', { name: 'Previous' }))
  expect(view.getByText('Yes')).toBeTruthy()
  expect(view.getByText('No')).toBeTruthy()
})
