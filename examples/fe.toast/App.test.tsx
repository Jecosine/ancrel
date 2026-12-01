// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('demonstrates the toast interaction through the public package', () => {
  render(<App />)
  const save = screen.getByText('Save draft')
  fireEvent.click(save)
  fireEvent.click(save)
  expect(screen.getAllByText('Draft saved')).toHaveLength(2)
  fireEvent.click(screen.getAllByRole('button', { name: 'Dismiss' })[0])
  expect(screen.getAllByText('Draft saved')).toHaveLength(1)
  expect(screen.getByRole('status').getAttribute('aria-live')).toBe('polite')
})
