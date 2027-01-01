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

it('wraps the native select in a frame carrying a 16x16 SVG chevron adornment', () => {
  const ref = createRef<HTMLSelectElement>()
  const children = <option value="a">First</option>
  render(<Select ref={ref} className="extra" data-testid="frame-probe">{children}</Select>)
  const select = screen.getByRole<HTMLSelectElement>('combobox')
  // ref still forwards strictly to the underlying <select>, never to the frame wrapper.
  expect(ref.current).toBe(select)
  expect(select.tagName).toBe('SELECT')
  const frame = select.closest('.ac-SelectFrame')
  expect(frame).not.toBeNull()
  expect(frame?.classList.contains('extra')).toBe(true)
  expect(frame?.getAttribute('data-size')).toBe('md')
  const adornment = frame?.querySelector('.ac-SelectAdornment')
  expect(adornment).not.toBeNull()
  expect(adornment?.getAttribute('aria-hidden')).toBe('true')
  const svg = adornment?.querySelector('svg')
  expect(svg?.getAttribute('viewBox')).toBe('0 0 16 16')
  expect(svg?.getAttribute('stroke-width')).toBe('1.5')
  expect(svg?.getAttribute('stroke-linecap')).toBe('round')
  expect(svg?.getAttribute('stroke-linejoin')).toBe('round')
  expect(svg?.querySelector('path')?.getAttribute('d')).toBe('M4.25 6.25L8 10l3.75-3.75')
})

it('reflects disabled state onto the frame for styling', () => {
  render(<Select disabled><option value="a">First</option></Select>)
  const select = screen.getByRole<HTMLSelectElement>('combobox')
  expect(select.closest('.ac-SelectFrame')?.getAttribute('data-disabled')).toBe('true')
})
