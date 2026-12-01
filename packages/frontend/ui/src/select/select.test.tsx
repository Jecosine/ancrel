import { createRef } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { Select } from './index.js'
import { Field } from '../field/index.js'

afterEach(cleanup)

it('starts with the hidden placeholder and reports native option changes', () => {
  const ref = createRef<HTMLSelectElement>()
  const change = vi.fn()
  render(<Field label="Format" description="Choose one" error="Format required" required>
    <Select ref={ref} size="sm" placeholder="Choose…" onChange={change}
      options={[{ label: 'Text', value: 'txt' }, { label: 'Audio', value: 'wav', disabled: true }]} />
  </Field>)
  const select = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Format' })
  expect(select).toBe(ref.current)
  expect(select.dataset.size).toBe('sm')
  expect(select.dataset.ac).toBe('Select')
  expect(select.options[0]).toMatchObject({ hidden: true, disabled: true, selected: true, value: '' })
  expect(select.options[2].disabled).toBe(true)
  expect(select.required).toBe(true)
  expect(select.validity.valueMissing).toBe(true)
  expect(select.getAttribute('aria-invalid')).toBe('true')
  expect(select.getAttribute('aria-describedby')).toBe(screen.getByText('Choose one').id + ' ' + screen.getByRole('alert').id)
  fireEvent.change(select, { target: { value: 'txt' } })
  expect(select.value).toBe('txt')
  expect(change).toHaveBeenCalledOnce()
})

it('honors native controlled and default values with option children', () => {
  const children = <><option value="a">First</option><option value="b">Second</option></>
  const { rerender } = render(<Select defaultValue="b" placeholder="Pick one">{children}</Select>)
  expect(screen.getByRole<HTMLSelectElement>('combobox').value).toBe('b')
  rerender(<Select key="controlled" value="a" onChange={() => {}} invalid>{children}</Select>)
  const select = screen.getByRole<HTMLSelectElement>('combobox')
  expect(select.value).toBe('a')
  expect(select.dataset.size).toBe('md')
  expect(select.getAttribute('aria-invalid')).toBe('true')
  rerender(<Select key="controlled" value="b" onChange={() => {}}>{children}</Select>)
  expect(select.value).toBe('b')
})
