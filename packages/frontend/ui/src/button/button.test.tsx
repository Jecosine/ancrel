import { createRef } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { Button } from './index.js'

afterEach(cleanup)

it('forwards native attributes and a ref and defaults to a non-submitting button', () => {
  const ref = createRef<HTMLButtonElement>()
  const onSubmit = vi.fn(event => event.preventDefault())
  const onClick = vi.fn()
  render(<form onSubmit={onSubmit}><Button ref={ref} name="save" className="toolbar-item" onClick={onClick}>Save</Button></form>)
  const button = screen.getByRole('button', { name: 'Save' })
  expect(ref.current).toBe(button)
  expect(ref.current?.name).toBe('save')
  expect(ref.current?.type).toBe('button')
  expect(button.classList.contains('toolbar-item')).toBe(true)
  expect(button.dataset).toMatchObject({ ac: 'Button', variant: 'secondary', size: 'md' })
  fireEvent.click(button)
  expect(onClick).toHaveBeenCalledOnce()
  expect(onSubmit).not.toHaveBeenCalled()
})

it('exposes every variant and size and keeps icon content out of the name', () => {
  const { rerender } = render(<Button />)
  for (const variant of ['primary', 'secondary', 'ghost', 'danger'] as const) {
    for (const size of ['sm', 'md'] as const) {
      rerender(<Button variant={variant} size={size} leadingIcon="left" trailingIcon="right">Apply</Button>)
      const button = screen.getByRole('button', { name: 'Apply' })
      expect(button.dataset).toMatchObject({ variant, size })
      for (const icon of ['left', 'right']) expect(screen.getByText(icon).getAttribute('aria-hidden')).toBe('true')
    }
  }
})

it('blocks submission and activation while busy and restores the original accessible name', () => {
  const submit = vi.fn(event => event.preventDefault())
  const activate = vi.fn()
  const view = (loading: boolean, disabled = false) => (
    <form onSubmit={submit}>
      <span id="external">Save draft</span>
      <Button type="submit" aria-labelledby="external" onClick={activate} loading={loading}
        disabled={disabled} loadingLabel="Saving your changes">Save</Button>
    </form>
  )
  const { rerender } = render(view(false))
  const button = screen.getByRole('button', { name: 'Save draft' }) as HTMLButtonElement
  const content = screen.getByText('Save')
  rerender(view(true))
  expect(screen.getByRole('button', { name: 'Saving your changes', busy: true })).toBe(button)
  expect(screen.getByText('Save')).toBe(content)
  expect(content.getAttribute('aria-hidden')).toBe('true')
  expect(button.disabled).toBe(true)
  button.click()
  expect(activate).not.toHaveBeenCalled()
  expect(submit).not.toHaveBeenCalled()
  rerender(view(false, true))
  expect(button.disabled).toBe(true)
  rerender(view(false))
  expect(screen.getByRole('button', { name: 'Save draft' })).toBe(button)
  button.click()
  expect(activate).toHaveBeenCalledOnce()
  expect(submit).toHaveBeenCalledOnce()
})

it('provides an English loading label by default', () => {
  render(<Button loading>Go</Button>)
  expect(screen.getByRole('button', { name: 'Loading', busy: true }).textContent).toContain('Loading')
})

it('renders the soft variant with a neutral tone by default and an opt-in accent tone', () => {
  const { rerender } = render(<Button variant="soft">Preview</Button>)
  const button = screen.getByRole('button', { name: 'Preview' })
  expect(button.dataset).toMatchObject({ variant: 'soft', tone: 'neutral' })
  expect(button.hasAttribute('data-full-width')).toBe(false)
  rerender(<Button variant="soft" tone="accent">Open the full console</Button>)
  expect(screen.getByRole('button', { name: 'Open the full console' }).dataset).toMatchObject({ variant: 'soft', tone: 'accent' })
})

it('marks a full-width button and keeps it a native, disable-able button', () => {
  const onClick = vi.fn()
  const { rerender } = render(<Button variant="soft" fullWidth onClick={onClick}>Wide</Button>)
  const button = screen.getByRole('button', { name: 'Wide' }) as HTMLButtonElement
  expect(button.dataset.fullWidth).toBe('true')
  fireEvent.click(button)
  expect(onClick).toHaveBeenCalledOnce()
  rerender(<Button variant="soft" tone="accent" fullWidth disabled onClick={onClick}>Wide</Button>)
  expect(button.disabled).toBe(true)
  fireEvent.click(button)
  expect(onClick).toHaveBeenCalledOnce()
})

it('exposes the accent primary and warning soft tones without changing the defaults', () => {
  const { rerender } = render(<Button variant="primary">Go</Button>)
  expect(screen.getByRole('button').dataset).toMatchObject({ variant: 'primary', tone: 'neutral' })
  rerender(<Button variant="primary" tone="accent">Go</Button>)
  expect(screen.getByRole('button').dataset).toMatchObject({ variant: 'primary', tone: 'accent' })
  rerender(<Button variant="soft" tone="warning">Lock</Button>)
  expect(screen.getByRole('button').dataset).toMatchObject({ variant: 'soft', tone: 'warning' })
})
