// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('runs the transcript example', () => {
  const view = render(<App />)
  expect(view.getByText('Start a review to see the conversation')).toBeTruthy()
  fireEvent.click(view.getByRole('button', { name: 'Start review' }))
  expect(view.getByRole('status').textContent).toBe('Receiving reply')
  expect(view.getByRole('button', { name: 'tool', expanded: false })).toBeTruthy()
  fireEvent.click(view.getByRole('button', { name: 'trace' }))
  expect(view.getByRole('button', { name: 'trace', expanded: true })).toBeTruthy()
  fireEvent.click(view.getByRole('button', { name: 'Finish review' }))
  expect(view.getByText('first frame').tagName).toBe('STRONG')
  expect(view.queryByRole('status')).toBeNull()
})
