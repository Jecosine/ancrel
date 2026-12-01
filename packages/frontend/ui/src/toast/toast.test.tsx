import * as React from 'react'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { ToastProvider, ToastViewport, useToast } from './index.js'
import type { ToastController } from './types.js'

afterEach(() => { cleanup(); vi.useRealTimers() })

function setup(durationMs = 1000) {
  const controller = React.createRef<ToastController>()
  const ref = React.createRef<HTMLDivElement>()
  function Consumer() {
    const toast = useToast()
    React.useImperativeHandle(controller, () => toast, [toast])
    return <ToastViewport ref={ref} aria-label="Updates" />
  }
  const view = render(<React.StrictMode><ToastProvider durationMs={durationMs}><Consumer /></ToastProvider></React.StrictMode>)
  return { controller, ref, ...view }
}

it('expires identical messages by distinct IDs and leaves the newer timer running', () => {
  vi.useFakeTimers()
  const { controller } = setup()
  let first = ''
  let second = ''
  act(() => { first = controller.current!.push({ message: 'Saved' }) })
  act(() => vi.advanceTimersByTime(400))
  act(() => { second = controller.current!.push({ message: 'Saved' }) })
  expect(first).not.toBe(second)
  expect(screen.getAllByText('Saved')).toHaveLength(2)
  act(() => vi.advanceTimersByTime(600))
  expect(controller.current!.items.map(item => item.id)).toEqual([second])
  expect(screen.getAllByText('Saved')).toHaveLength(1)
  act(() => vi.advanceTimersByTime(400))
  expect(controller.current!.items).toHaveLength(0)
  expect(vi.getTimerCount()).toBe(0)
})

it('keeps live regions mounted, routes danger to assertive, and dismisses an individual item manually', () => {
  vi.useFakeTimers()
  const { controller, ref } = setup()
  expect(ref.current).toBe(screen.getByRole('region', { name: 'Updates' }))
  const polite = screen.getByRole('status')
  const urgent = screen.getByRole('alert')
  expect(polite.getAttribute('aria-live')).toBe('polite')
  expect(urgent.getAttribute('aria-live')).toBe('assertive')
  act(() => {
    controller.current!.push({ message: <strong>Saved</strong>, durationMs: 20 })
    controller.current!.push({ message: 'Failed', tone: 'danger', durationMs: 0 })
  })
  expect(within(urgent).getByText('Failed')).toBeTruthy()
  expect(within(polite).getByText('Saved')).toBeTruthy()
  fireEvent.click(within(polite).getByRole('button', { name: 'Dismiss' }))
  expect(vi.getTimerCount()).toBe(0)
  act(() => vi.advanceTimersByTime(5000))
  expect(controller.current!.items.map(item => item.message)).toEqual(['Failed'])
  fireEvent.click(within(urgent).getByRole('button', { name: 'Dismiss' }))
  expect(controller.current!.items).toHaveLength(0)
})

it('clears every pending timer on provider unmount, including different deadlines', () => {
  vi.useFakeTimers()
  const { unmount, controller } = setup()
  const toast = controller.current!
  act(() => {
    toast.push({ message: 'One' })
    toast.push({ message: 'Two', durationMs: 100 })
    toast.push({ message: 'Three', durationMs: 10000 })
  })
  expect(vi.getTimerCount()).toBe(3)
  unmount()
  expect(vi.getTimerCount()).toBe(0)
  toast.push({ message: 'Late completion' })
  expect(vi.getTimerCount()).toBe(0)
})

it('requires a provider', () => {
  function Missing() { useToast(); return null }
  expect(() => render(<Missing />)).toThrow('ToastProvider')
})
