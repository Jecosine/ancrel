// @vitest-environment jsdom
import { fireEvent, render } from '@testing-library/react'
import { expect, it } from 'vitest'
import App from './App.js'

it('runs the transcript example', () => {
  const view = render(<App />)
  expect(view.getByText('Start a review to see the conversation')).toBeTruthy()
  fireEvent.click(view.getByRole('button', { name: 'Start review' }))
  expect(view.getByRole('status').textContent).toBe('Receiving reply')
  fireEvent.click(view.getByRole('button', { name: 'trace' }))
  expect(view.getByRole('button', { name: 'trace', expanded: true })).toBeTruthy()
  fireEvent.click(view.getByRole('button', { name: 'Finish review' }))
  expect(view.getByText('Added').tagName).toBe('STRONG')
  expect(view.queryByRole('status')).toBeNull()
})
