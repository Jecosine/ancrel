import { createRef, useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { Drawer } from '../drawer/index.js'
import { BottomSheet } from './index.js'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const props = { open: true, title: 'Inspect', onOpenChange: vi.fn() }
const handle = () => screen.getByRole('button', { name: 'Resize sheet' })

it('names the dialog, sorts unique stops, exposes current height and responds to keys', () => {
  const ref = createRef<HTMLDivElement>()
  const change = vi.fn()
  const view = render(<BottomSheet {...props} description="Compare" ref={ref} onDetentChange={change}
    closeLabel="Finish" detents={['full', 'half', 'peek', 'peek']}>Body</BottomSheet>)
  const panel = screen.getByRole('dialog', { name: 'Inspect', description: 'Compare' })
  expect(panel).toBe(ref.current)
  expect(panel.dataset.detent).toBe('half')
  expect(panel.getAttribute('aria-modal')).toBe('true')
  expect(panel.querySelectorAll('.ac-ModalSafeArea')).toHaveLength(1)
  expect(screen.getByRole('button', { name: 'Finish' })).toBeTruthy()
  fireEvent.click(handle())
  expect(screen.getByRole('status').textContent).toBe('full')
  for (const key of ['ArrowUp', 'Home', 'ArrowDown', 'ArrowUp', 'End']) fireEvent.keyDown(handle(), { key })
  expect(change.mock.calls.flat()).toEqual(['full', 'peek', 'half', 'full'])
  view.rerender(<BottomSheet {...props} detents={['peek']} />)
  expect(screen.queryByRole('button', { name: 'Resize sheet' })).toBeNull()
  expect(panel.hasAttribute('aria-describedby')).toBe(false)
  expect(panel.dataset.detent).toBe('peek')
  view.rerender(<BottomSheet {...props} detents={[]} />)
  expect(handle()).toBeTruthy()
  view.unmount()
  expect(ref.current).toBeNull()
})

it('requests controlled changes without committing them and falls back on an unavailable stop', () => {
  const changed = vi.fn()
  render(<BottomSheet {...props} detents={['full', 'peek']} detent="half" onDetentChange={changed} />)
  fireEvent.click(handle())
  expect(changed.mock.calls).toEqual([['full']])
  expect(screen.getByRole('dialog').dataset.detent).toBe('peek')
})

it('captures handle drags only, cancels previews, snaps once, dismisses below peek and respects busy', () => {
  vi.stubGlobal('PointerEvent', MouseEvent)
  const change = vi.fn()
  const close = vi.fn()
  const tree = (busy: boolean) =>
    <BottomSheet {...props} busy={busy} onOpenChange={close} onDetentChange={change}>Scrollable</BottomSheet>
  const view = render(tree(false))
  const panel = screen.getByRole('dialog')
  const grip = handle()
  grip.setPointerCapture = vi.fn()
  fireEvent.pointerDown(screen.getByText('Scrollable'), { clientY: 500 })
  fireEvent.pointerUp(grip, { clientY: 0 })
  expect(change).not.toHaveBeenCalled()
  fireEvent.pointerDown(grip, { clientY: 500 })
  fireEvent.pointerMove(grip, { clientY: 200 })
  expect(panel.hasAttribute('data-dragging')).toBe(true)
  fireEvent.pointerCancel(grip)
  expect(panel.hasAttribute('data-dragging')).toBe(false)
  expect(change).not.toHaveBeenCalled()
  function drag(from: number, to: number) {
    fireEvent.pointerDown(grip, { clientY: from })
    fireEvent.pointerMove(grip, { clientY: to })
    fireEvent.pointerUp(grip, { clientY: to })
    fireEvent.click(grip, { detail: 1 })
  }
  drag(500, 100)
  expect(change.mock.calls).toEqual([['full']])
  expect(grip.setPointerCapture).toHaveBeenCalledTimes(2)
  view.rerender(tree(true))
  drag(0, 850)
  fireEvent.keyDown(panel, { key: 'Escape' })
  fireEvent.pointerDown(panel.parentElement!)
  fireEvent.click(panel.parentElement!)
  fireEvent.click(screen.getByRole('button', { name: 'Close' }))
  expect(close).not.toHaveBeenCalled()
  view.rerender(tree(false))
  drag(0, 850)
  expect(close.mock.calls).toEqual([[false]])
})

it('allows comparison without trapping, outside dismissal, scrim, scroll lock or focus theft', () => {
  const close = vi.fn()
  const tree = (busy = false) => <>
    <input aria-label="Main" />
    <BottomSheet {...props} modal={false} busy={busy} onOpenChange={close} />
  </>
  const view = render(tree())
  const main = screen.getByRole('textbox')
  expect(screen.getByRole('dialog').hasAttribute('aria-modal')).toBe(false)
  expect(document.querySelector('.ac-Backdrop,[inert]')).toBeNull()
  expect(document.body.style.overflow).toBe('')
  expect(document.activeElement).toBe(handle())
  expect(fireEvent.keyDown(handle(), { key: 'Tab' })).toBe(true)
  fireEvent.pointerDown(main)
  main.focus()
  view.rerender(tree(true))
  expect(document.activeElement).toBe(main)
  expect(close).not.toHaveBeenCalled()
  view.rerender(tree())
  fireEvent.keyDown(main, { key: 'Escape' })
  expect(close.mock.calls).toEqual([[false]])
  view.rerender(<><input aria-label="Main" /></>)
  expect(document.activeElement).toBe(main)
})

it('isolates nested modal layers and consumes only one unhandled, non-IME Escape', () => {
  function App() {
    const [outer, setOuter] = useState(true)
    const [inner, setInner] = useState(true)
    return <Drawer {...props} open={outer} onOpenChange={setOuter}>
      <BottomSheet {...props} title="Inner" open={inner} onOpenChange={setInner}>
        <button onKeyDown={event => event.preventDefault()}>Consume</button>
      </BottomSheet>
    </Drawer>
  }
  document.body.style.overflow = 'auto'
  const { container } = render(<App />)
  fireEvent.keyDown(screen.getByText('Consume'), { key: 'Escape' })
  fireEvent.keyDown(document, { key: 'Escape', keyCode: 229 })
  fireEvent.keyDown(document, { key: 'Escape', isComposing: true })
  expect(screen.getAllByRole('dialog')).toHaveLength(2)
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(screen.getAllByRole('dialog')).toHaveLength(1)
  expect(container.hasAttribute('inert')).toBe(true)
  expect(document.body.style.overflow).toBe('hidden')
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(container.hasAttribute('inert')).toBe(false)
  expect(document.body.style.overflow).toBe('auto')
  document.body.style.overflow = ''
})
