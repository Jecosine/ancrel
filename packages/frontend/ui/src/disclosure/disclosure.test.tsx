import { createRef } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { Disclosure } from './index.js'

afterEach(cleanup)

it('pairs a named button with closed details and preserves content across toggles', () => {
  const change = vi.fn()
  const ref = createRef<HTMLDetailsElement>()
  render(<Disclosure summary={<strong>Details</strong>} onOpenChange={change} ref={ref} className="layout">
    <input aria-label="Notes" defaultValue="First" />
  </Disclosure>)
  const trigger = screen.getByRole('button', { name: 'Details' })
  expect(trigger.getAttribute('aria-controls')).toBe(ref.current?.id)
  expect(trigger.getAttribute('aria-expanded')).toBe('false')
  expect(ref.current?.open).toBe(false)
  expect(trigger.closest('.layout')).toBeTruthy()
  expect(trigger.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true')
  fireEvent.click(trigger)
  expect(ref.current?.open).toBe(true)
  expect(trigger.getAttribute('aria-expanded')).toBe('true')
  const input = screen.getByRole<HTMLInputElement>('textbox')
  fireEvent.change(input, { target: { value: 'Updated' } })
  fireEvent.click(trigger)
  expect(ref.current?.open).toBe(false)
  fireEvent.click(trigger)
  expect(screen.getByRole<HTMLInputElement>('textbox').value).toBe('Updated')
  expect(change.mock.calls).toEqual([[true], [false], [true]])
})

it('starts open with defaultOpen and keeps separate disclosures independent', () => {
  render(<><Disclosure summary="First" defaultOpen>One</Disclosure><Disclosure summary="Second">Two</Disclosure></>)
  const [first, second] = screen.getAllByRole('button')
  expect(first.getAttribute('aria-controls')).not.toBe(second.getAttribute('aria-controls'))
  expect(first.getAttribute('aria-expanded')).toBe('true')
  fireEvent.click(second)
  fireEvent.click(first)
  expect(first.getAttribute('aria-expanded')).toBe('false')
  expect(second.getAttribute('aria-expanded')).toBe('true')
})

it('reports controlled requests exactly once and follows external changes without submitting its form', () => {
  const change = vi.fn()
  const submit = vi.fn(e => e.preventDefault())
  const example = (open: boolean) => <form onSubmit={submit}><Disclosure summary="Source" open={open}
    defaultOpen onOpenChange={change}>Details</Disclosure></form>
  const { rerender } = render(example(false))
  const trigger = screen.getByRole('button')
  fireEvent.click(trigger)
  expect(trigger.getAttribute('aria-expanded')).toBe('false')
  rerender(example(true))
  expect(trigger.getAttribute('aria-expanded')).toBe('true')
  fireEvent.click(trigger)
  expect(trigger.getAttribute('aria-expanded')).toBe('true')
  expect(change.mock.calls).toEqual([[true], [false]])
  expect(submit).not.toHaveBeenCalled()
})
