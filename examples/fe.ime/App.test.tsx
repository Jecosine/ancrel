// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('shows the draft only after an ordinary Enter or a Send button click', () => {
  render(<App />)
  const input = screen.getByRole('textbox', { name: 'Message' })
  const sent = screen.getByRole('status', { name: 'Last sent message' })
  fireEvent.change(input, { target: { value: 'First draft' } })
  fireEvent.keyDown(input, { key: 'Enter', isComposing: true })
  fireEvent.keyDown(input, { key: 'Enter', isComposing: false, keyCode: 229 })
  fireEvent.keyDown(input, { key: 'Enter', shiftKey: true })
  expect(sent.textContent).toBe('')
  fireEvent.keyDown(input, { key: 'Enter' })
  expect(sent.textContent).toBe('First draft')
  fireEvent.change(input, { target: { value: 'Second draft' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send ↵' }))
  expect(sent.textContent).toBe('Second draft')
})

it('leaves a candidate-confirming Enter alone when the composition has just ended', () => {
  render(<App />)
  const input = screen.getByRole('textbox', { name: 'Message' })
  const sent = screen.getByRole('status', { name: 'Last sent message' })
  fireEvent.change(input, { target: { value: '候选' } })
  fireEvent.compositionStart(input)
  fireEvent.compositionEnd(input)
  fireEvent.keyDown(input, { key: 'Enter' })
  expect(sent.textContent).toBe('')
  fireEvent.keyDown(input, { key: 'Enter' })
  expect(sent.textContent).toBe('候选')
})
