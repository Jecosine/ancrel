import { createRef } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { IconButton } from './index.js'

afterEach(cleanup)

it('names the control independently of its icon and does not submit the form', () => {
  const ref = createRef<HTMLButtonElement>()
  const submit = vi.fn(event => event.preventDefault())
  const click = vi.fn()
  render(
    <form onSubmit={submit}>
      <IconButton ref={ref} aria-label="Pin" icon={<span>pin glyph</span>} onClick={click} className="toolbar-item" />
    </form>,
  )
  const button = screen.getByRole('button', { name: 'Pin' })
  expect(ref.current).toBe(button)
  expect(ref.current?.type).toBe('button')
  expect(button.dataset).toMatchObject({ ac: 'IconButton', variant: 'ghost', size: 'md' })
  expect(button.classList.contains('toolbar-item')).toBe(true)
  expect(screen.getByText('pin glyph').closest('[aria-hidden="true"]')).toBeTruthy()
  expect(button.hasAttribute('aria-pressed')).toBe(false)
  fireEvent.click(button)
  expect(click).toHaveBeenCalledOnce()
  expect(submit).not.toHaveBeenCalled()
})

it('preserves controlled toggle semantics, explicit type and native disabled behavior', () => {
  const click = vi.fn()
  const view = (pressed: boolean, disabled = false) => (
    <IconButton size="sm" variant="secondary" type="submit" aria-label="Pin"
      icon="+" onClick={click} pressed={pressed} disabled={disabled} />
  )
  const { rerender } = render(view(false))
  const button = screen.getByRole('button', { name: 'Pin', pressed: false }) as HTMLButtonElement
  expect(button.dataset).toMatchObject({ size: 'sm', variant: 'secondary' })
  expect(button.type).toBe('submit')
  fireEvent.click(button)
  expect(click).toHaveBeenCalledOnce()
  rerender(view(true, true))
  expect(screen.getByRole('button', { name: 'Pin', pressed: true })).toBe(button)
  button.click()
  expect(click).toHaveBeenCalledOnce()
})

it('supports soft and primary variants with tone and circle shape', () => {
  const { rerender } = render(<IconButton aria-label="Settings" icon="g" />)
  expect(screen.getByRole('button').dataset).toMatchObject({ variant: 'ghost', tone: 'neutral', shape: 'rounded' })
  rerender(<IconButton aria-label="Settings" icon="g" variant="soft" tone="accent" shape="circle" />)
  expect(screen.getByRole('button').dataset).toMatchObject({ variant: 'soft', tone: 'accent', shape: 'circle' })
  rerender(<IconButton aria-label="Send" icon="g" variant="primary" tone="accent" />)
  expect(screen.getByRole('button').dataset).toMatchObject({ variant: 'primary', tone: 'accent' })
})
