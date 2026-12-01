import { createRef } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { TextInput } from './index.js'

afterEach(cleanup)

it('forwards native input attributes, edits, and the DOM ref', () => {
  const ref = createRef<HTMLInputElement>()
  const change = vi.fn()
  const { rerender } = render(<TextInput ref={ref} aria-label="Amount" id="amount" required
    size="sm" invalid leading="USD" trailing="per month" name="amount" onChange={change} />)
  const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'Amount' })
  expect(input).toBe(ref.current)
  expect(input.dataset.ac).toBe('TextInput')
  expect(input.dataset.size).toBe('sm')
  expect(input.required).toBe(true)
  expect(input.getAttribute('aria-invalid')).toBe('true')
  expect(screen.getByText('USD')).toBeTruthy()
  expect(screen.getByText('per month')).toBeTruthy()
  fireEvent.change(input, { target: { value: '12' } })
  expect(change).toHaveBeenCalledOnce()
  rerender(<TextInput disabled aria-label="Amount" />)
  expect(input.disabled).toBe(true)
  expect(input.dataset.size).toBe('md')
  expect(screen.queryByText('USD')).toBeNull()
})
