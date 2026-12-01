// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('keeps the toggle name stable across pin and unpin actions', () => {
  render(<App />)
  fireEvent.click(screen.getByRole('button', { name: 'Pin note', pressed: false }))
  expect(screen.getByText('Pinned')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Pin note', pressed: true }))
  expect(screen.getByText('Unpinned')).toBeTruthy()
})
