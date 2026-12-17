import { createRef, useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { Checkbox } from './index.js'
import { Field } from '../field/index.js'

afterEach(cleanup)

it('activates a mixed control as checked and synchronizes native state', () => {
  const change = vi.fn()
  function Demo() {
    const [checked, setChecked] = useState<boolean | 'mixed'>('mixed')
    return <Checkbox label="Include all" checked={checked} onCheckedChange={(next, event) => {
      change(next, event.currentTarget)
      setChecked(next)
    }} />
  }
  render(<Demo />)
  const box = screen.getByRole<HTMLInputElement>('checkbox', { name: 'Include all' })
  expect(box.indeterminate).toBe(true)
  expect(box.getAttribute('aria-checked')).toBe('mixed')
  fireEvent.click(screen.getByText('Include all'))
  expect(change).toHaveBeenCalledWith(true, box)
  expect(box.checked).toBe(true)
  expect(box.indeterminate).toBe(false)
  fireEvent.click(box)
  expect(change).toHaveBeenLastCalledWith(false, box)
  expect(box.checked).toBe(false)
})

it('retains a controlled mixed state when the owner declines the change', () => {
  const ref = createRef<HTMLInputElement>()
  const { rerender } = render(<Checkbox ref={ref} checked="mixed" aria-label="All" />)
  const box = screen.getByRole<HTMLInputElement>('checkbox')
  fireEvent.click(box)
  expect(ref.current).toBe(box)
  expect(box.indeterminate).toBe(true)
  expect(box.checked).toBe(false)
  rerender(<Checkbox ref={ref} checked={false} aria-label="All" />)
  expect(box.indeterminate).toBe(false)
})

it('uses the field label and error and respects uncontrolled and disabled behavior', () => {
  const change = vi.fn()
  const field = (disabled: boolean) => (
    <Field label="Include" error="Review selection" required>
      <Checkbox disabled={disabled} defaultChecked onCheckedChange={change} />
    </Field>
  )
  const { rerender } = render(field(true))
  const box = screen.getByRole<HTMLInputElement>('checkbox', { name: 'Include' })
  expect(box).toMatchObject({ checked: true, disabled: true, required: true })
  expect(box.getAttribute('aria-invalid')).toBe('true')
  expect(box.getAttribute('aria-describedby')).toBe(screen.getByRole('alert').id)
  box.click()
  expect(change).not.toHaveBeenCalled()
  rerender(field(false))
  fireEvent.click(box)
  expect(change.mock.calls[0][0]).toBe(false)
  expect(box.checked).toBe(false)
})

it('assigns the mixed state and forwarded ref to the replacement input when a label is added', () => {
  const ref = vi.fn()
  const { rerender } = render(<Checkbox ref={ref} checked="mixed" aria-label="Include" />)
  const first = screen.getByRole('checkbox')
  rerender(<Checkbox ref={ref} checked="mixed" label="Include" />)
  const replacement = screen.getByRole<HTMLInputElement>('checkbox', { name: 'Include' })
  expect(replacement).not.toBe(first)
  expect(replacement.indeterminate).toBe(true)
  expect(ref).toHaveBeenLastCalledWith(replacement)
})

it('defaults to a square box and exposes a circle shape', () => {
  const { rerender } = render(<Checkbox aria-label="Task" />)
  expect(screen.getByRole('checkbox').dataset.shape).toBe('square')
  rerender(<Checkbox aria-label="Task" shape="circle" />)
  expect(screen.getByRole('checkbox').dataset.shape).toBe('circle')
})
