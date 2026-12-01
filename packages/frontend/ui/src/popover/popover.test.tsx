import * as React from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { Popover } from './index.js'
import { Dialog } from '../dialog/index.js'

afterEach(cleanup)

it('links the trigger and panel, preserves trigger behavior and refs, and restores focus on Escape', () => {
  const ref = React.createRef<HTMLDivElement>()
  const trigger = React.createRef<HTMLButtonElement>()
  const click = vi.fn()
  render(<Popover ref={ref} placement="left" trigger={<button ref={trigger} id="options" onClick={click}>Options</button>}>
    <button>Choose</button></Popover>)
  const button = screen.getByRole('button', { name: 'Options' })
  expect(button).toBe(trigger.current)
  button.focus()
  fireEvent.click(button)
  const panel = screen.getByRole('dialog', { name: 'Options' })
  expect(panel).toBe(ref.current)
  expect(panel.dataset.placement).toBe('left')
  expect(button.getAttribute('aria-controls')).toBe(panel.id)
  expect(button.getAttribute('aria-expanded')).toBe('true')
  expect(document.activeElement).toBe(screen.getByText('Choose'))
  expect(click).toHaveBeenCalledOnce()
  fireEvent.pointerDown(button)
  expect(screen.queryByRole('dialog')).toBe(panel)
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(ref.current).toBeNull()
  expect(button.getAttribute('aria-expanded')).toBe('false')
  expect(document.activeElement).toBe(button)
})

it('keeps controlled state with the caller and respects a canceled trigger click', () => {
  const change = vi.fn()
  const view = render(<Popover open onOpenChange={change} aria-label="Controls" trigger={<button>Open</button>}>Panel</Popover>)
  fireEvent.pointerDown(document.body)
  expect(change.mock.calls).toEqual([[false]])
  expect(screen.getByRole('dialog', { name: 'Controls' })).toBeTruthy()
  view.rerender(<Popover open={false} onOpenChange={change}
    trigger={<button onClick={event => event.preventDefault()}>Open</button>}>Panel</Popover>)
  fireEvent.click(screen.getByText('Open'))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(change).toHaveBeenCalledTimes(1)
})

it('dismisses an initially open popover inside a modal before the modal itself', () => {
  const close = vi.fn()
  render(<Dialog open title="Preferences" onOpenChange={close}>
    <Popover defaultOpen trigger={<button>Units</button>}><button>Metric</button></Popover>
  </Dialog>)
  fireEvent.pointerDown(screen.getByText('Preferences'))
  expect(screen.queryByText('Metric')).toBeNull()
  expect(close).not.toHaveBeenCalled()
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(close).toHaveBeenCalledWith(false)
})
