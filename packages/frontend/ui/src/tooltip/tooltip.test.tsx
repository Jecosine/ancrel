import * as React from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { Tooltip } from './index.js'
import { Popover } from '../popover/index.js'

afterEach(() => { cleanup(); vi.useRealTimers() })

it('adds a description on focus, preserves the name and existing description, and never traps Tab', () => {
  const ref = React.createRef<HTMLDivElement>()
  const focus = vi.fn()
  render(<><span id="original">Current action</span><Tooltip ref={ref} content="Keyboard shortcut" placement="right">
    <button onFocus={focus} aria-describedby="original">Save</button></Tooltip></>)
  const button = screen.getByRole('button', { name: 'Save' })
  act(() => button.focus())
  const hint = screen.getByRole('tooltip')
  expect(hint).toBe(ref.current)
  expect(hint.dataset.placement).toBe('right')
  expect(button.getAttribute('aria-describedby')).toBe('original ' + hint.id)
  expect(document.activeElement).toBe(button)
  expect(focus).toHaveBeenCalledOnce()
  expect(fireEvent.keyDown(button, { key: 'Tab' })).toBe(true)
  fireEvent.keyDown(button, { key: 'Escape' })
  expect(screen.queryByRole('tooltip')).toBeNull()
  expect(button.getAttribute('aria-describedby')).toBe('original')
})

it('waits for hover, stays open over its content, and cancels pending timers on leave or unmount', () => {
  vi.useFakeTimers()
  const view = render(<Tooltip delayMs={150} content="Hint"><button>Help</button></Tooltip>)
  const trigger = screen.getByText('Help')
  fireEvent.mouseEnter(trigger)
  act(() => vi.advanceTimersByTime(149))
  expect(screen.queryByRole('tooltip')).toBeNull()
  fireEvent.mouseLeave(trigger)
  expect(vi.getTimerCount()).toBe(0)
  fireEvent.mouseEnter(trigger)
  act(() => vi.advanceTimersByTime(150))
  const hint = screen.getByRole('tooltip')
  fireEvent.mouseLeave(trigger, { relatedTarget: hint })
  expect(screen.queryByRole('tooltip')).toBe(hint)
  fireEvent.mouseLeave(hint)
  expect(screen.queryByRole('tooltip')).toBeNull()
  fireEvent.mouseEnter(trigger)
  view.unmount()
  expect(vi.getTimerCount()).toBe(0)
})

it('closes a hint inside a popover before closing its parent', () => {
  render(<Popover defaultOpen trigger={<button>Tools</button>}>
    <Tooltip content="Move earlier"><button>Move</button></Tooltip></Popover>)
  expect(screen.getByRole('tooltip')).toBeTruthy()
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(screen.queryByRole('tooltip')).toBeNull()
  expect(screen.getByRole('dialog')).toBeTruthy()
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('keeps the hint visible while either hover or focus remains', () => {
  render(<Tooltip delayMs={0} content="A hint"><button>Action</button></Tooltip>)
  const trigger = screen.getByText('Action')
  fireEvent.mouseEnter(trigger)
  act(() => trigger.focus())
  fireEvent.mouseLeave(trigger)
  expect(screen.getByRole('tooltip')).toBeTruthy()
  act(() => trigger.blur())
  expect(screen.queryByRole('tooltip')).toBeNull()
})
