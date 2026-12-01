// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import App from './App.js'

it('runs the simple-markdown example', () => {
  render(<App />)
  expect(screen.queryByRole('table')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Finish stream' }))
  expect(screen.getByRole('cell', { name: 'Read pages 1 | 2' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Replay stream' }))
  expect(screen.queryByRole('table')).toBeNull()
})
