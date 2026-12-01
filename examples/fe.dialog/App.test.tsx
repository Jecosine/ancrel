// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('demonstrates the dialog interaction through the public package', () => {
  render(<App />)
  fireEvent.click(screen.getByText('Review changes'))
  const panel = screen.getByRole('dialog', { name: 'Publish changes', description: 'Review the summary before publishing.' })
  fireEvent.click(screen.getByText('Start review'))
  fireEvent.keyDown(panel, { key: 'Escape' })
  expect(panel.isConnected).toBe(true)
  fireEvent.click(screen.getByText('Finish'))
  fireEvent.keyDown(panel, { key: 'Escape' })
  expect(screen.queryByRole('dialog')).toBeNull()
})
