// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('runs the chat-composer example', () => {
  render(<App />)
  const input = screen.getByRole('textbox', { name: 'Message' })
  fireEvent.change(input, { target: { value: 'Hello' } })
  const model = screen.getByRole('combobox', { name: 'Review model' }) as HTMLSelectElement
  fireEvent.change(model, { target: { value: 'Thorough' } })
  expect(screen.getByText('Build #1282 · Thorough review')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  expect(model.disabled).toBe(true)
  expect(screen.getByText('Hello')).toBeTruthy()
  expect(screen.getByRole('status').textContent).toBe('Sending')
  input.focus()
  fireEvent.keyDown(input, { key: 'Escape' })
  expect(screen.getByRole('status').textContent).toBe('Idle')
})

it('keeps a multi-line draft and reports its length', () => {
  render(<App />)
  const input = screen.getByRole('textbox', { name: 'Message' })
  fireEvent.change(input, { target: { value: 'Line one\nLine two' } })
  expect(screen.getByText('17 characters')).toBeTruthy()
  expect((screen.getByRole('button', { name: 'Send' }) as HTMLButtonElement).disabled).toBe(false)
  fireEvent.change(input, { target: { value: '   ' } })
  expect((screen.getByRole('button', { name: 'Send' }) as HTMLButtonElement).disabled).toBe(true)
})
