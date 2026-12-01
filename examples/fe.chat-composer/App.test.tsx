// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import App from './App.js'

it('runs the chat-composer example', () => {
  render(<App />)
  const input = screen.getByRole('textbox', { name: 'Message' })
  fireEvent.change(input, { target: { value: 'Hello' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  expect(screen.getByText('Hello')).toBeTruthy()
  expect(screen.getByRole('status').textContent).toBe('Sending')
  input.focus()
  fireEvent.keyDown(input, { key: 'Escape' })
  expect(screen.getByRole('status').textContent).toBe('Idle')
})
