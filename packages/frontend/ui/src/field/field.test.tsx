import { createRef } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { Field } from './index.js'
import { TextInput } from '../text-input/index.js'

afterEach(cleanup)

it('connects the label, description, error, and required marker to its control', () => {
  const ref = createRef<HTMLDivElement>()
  const { rerender } = render(
    <Field ref={ref} label="Email" description="Use a work address" error="Address missing" required>
      <TextInput aria-describedby="policy" />
    </Field>,
  )
  const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'Email' })
  expect(input.labels?.[0].htmlFor).toBe(input.id)
  expect(input.getAttribute('aria-describedby')?.split(' ')).toEqual([
    'policy', screen.getByText('Use a work address').id, screen.getByRole('alert').id,
  ])
  expect(input.required).toBe(true)
  expect(input.getAttribute('aria-invalid')).toBe('true')
  expect(ref.current?.querySelector('[aria-hidden="true"]')?.textContent?.trim()).toBe('*')
  const id = input.id
  rerender(<Field label="Email" error={false}><TextInput aria-describedby="policy" /></Field>)
  expect(input.id).toBe(id)
  expect(input.getAttribute('aria-describedby')).toBe('policy')
  expect(input.required).toBe(false)
  expect(input.hasAttribute('aria-invalid')).toBe(false)
  expect(screen.queryByRole('alert')).toBeNull()
})

it('preserves a supplied control id and gives sibling controls distinct generated ids', () => {
  render(<>
    <Field label="First"><TextInput id="given" /></Field>
    <Field label="Second" description="Optional"><div id="wrapper"><TextInput /></div></Field>
    <Field label="Third"><TextInput /></Field>
  </>)
  const first = screen.getByLabelText('First')
  const second = screen.getByLabelText('Second')
  const third = screen.getByLabelText('Third')
  expect(first.id).toBe('given')
  expect(new Set([first.id, second.id, third.id]).size).toBe(3)
  expect(second.getAttribute('aria-describedby')).toBe(screen.getByText('Optional').id)
  expect(third.hasAttribute('aria-describedby')).toBe(false)
})
