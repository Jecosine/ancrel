import { animationFrames } from '../../test/observe-size.js'
import { createRef } from 'react'
import { createPortal } from 'react-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { ChatComposer } from './index.js'
import type { ChatComposerProps } from './types.js'

afterEach(cleanup)
function props(extra: Partial<ChatComposerProps> = {}): ChatComposerProps {
  return { value: '  Draft\n', label: 'Message', onValueChange: vi.fn(), onSend: vi.fn(), ...extra }
}

it('keeps the exact controlled draft and forwards the textarea ref', () => {
  const ref = createRef<HTMLTextAreaElement>()
  const p = props({ placeholder: 'Type here', className: 'layout', compact: true,
    leading: <span>Left</span>, trailing: <span>Right</span>, sendLabel: 'Submit' })
  const view = render(<ChatComposer {...p} ref={ref} />)
  const input = screen.getByRole('textbox', { name: 'Message' }) as HTMLTextAreaElement
  expect(ref.current).toBe(input)
  expect(input.placeholder).toBe('Type here')
  expect(input.rows).toBe(1)
  expect(input.closest('.layout')).toBeTruthy()
  expect(screen.getByText('Left').parentElement).toBe(screen.getByText('Right').parentElement)
  fireEvent.change(input, { target: { value: 'New draft' } })
  expect(p.onValueChange).toHaveBeenCalledWith('New draft')
  expect(input.value).toBe(p.value)
  fireEvent.click(screen.getByRole('button', { name: 'Submit' }))
  expect(p.onSend).toHaveBeenCalledWith(p.value)
  view.rerender(<ChatComposer {...p} compact={false} value="New draft" />)
  expect(input.value).toBe('New draft')
  expect(input.rows).toBe(2)
})

it.each([props({ value: ' \n' }), props({ busy: true }), props({ disabled: true })])(
  'guards click and keyboard when sending is unavailable', p => {
    render(<ChatComposer {...p} />)
    const button = screen.getByRole('button') as HTMLButtonElement
    expect(button.disabled).toBe(true)
    fireEvent.click(button)
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter' })
    expect(p.onSend).not.toHaveBeenCalled()
  },
)

it('handles Enter, modifier/newline shortcuts, and both IME confirmation orders', () => {
  const p = props()
  const view = render(<ChatComposer {...p} />)
  const input = screen.getByRole('textbox')
  const enter = (init: KeyboardEventInit = {}) => fireEvent.keyDown(input, { key: 'Enter', ...init })
  expect(enter({ shiftKey: true })).toBe(true)
  expect(enter({ isComposing: true })).toBe(true)
  fireEvent.compositionStart(input)
  expect(enter()).toBe(true)
  fireEvent.compositionEnd(input)
  expect(enter()).toBe(false)
  fireEvent.compositionStart(input)
  fireEvent.compositionEnd(input)
  expect(enter()).toBe(true)
  expect(enter()).toBe(false)
  expect(p.onSend).toHaveBeenCalledTimes(2)
  view.rerender(<ChatComposer {...p} shortcut="mod-enter" />)
  expect(enter()).toBe(true)
  const mac = screen.queryByText('⌘↵') !== null
  expect(enter(mac ? { metaKey: true } : { ctrlKey: true })).toBe(false)
  expect(p.onSend).toHaveBeenCalledTimes(3)
})

it('interrupts once inside the composer, leaving surrounding Escape handlers available elsewhere', () => {
  const overlay = vi.fn()
  const bubbled = vi.fn()
  const stop = vi.fn()
  const p = props({ busy: true, onInterrupt: stop, interruptLabel: 'Cancel reply',
    leading: <button onKeyDown={e => e.preventDefault()}>Consumes Escape</button> })
  const view = render(<div onKeyDown={e => { bubbled(); if (!e.defaultPrevented) overlay() }}>
    <button>Outside</button><ChatComposer {...p} /></div>)
  const escape = (element: HTMLElement) => { element.focus(); return fireEvent.keyDown(element, { key: 'Escape' }) }
  const input = screen.getByRole('textbox')
  const cancel = screen.getByRole('button', { name: 'Cancel reply' })
  expect(escape(input)).toBe(false)
  expect(escape(cancel)).toBe(false)
  expect(stop).toHaveBeenCalledTimes(2)
  expect(bubbled).not.toHaveBeenCalled()
  expect(overlay).not.toHaveBeenCalled()
  fireEvent.click(cancel)
  escape(screen.getByText('Consumes Escape'))
  escape(screen.getByText('Outside'))
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(stop).toHaveBeenCalledTimes(3)
  expect(overlay).toHaveBeenCalledTimes(1)
  view.unmount()
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(stop).toHaveBeenCalledTimes(3)
})

it('lets an overlay receive Escape when idle or when a busy composer has no interrupt action', () => {
  const overlay = vi.fn()
  const p = props({ onInterrupt: vi.fn() })
  const view = render(<div onKeyDown={overlay}><ChatComposer {...p} /></div>)
  const input = screen.getByRole('textbox')
  input.focus()
  expect(fireEvent.keyDown(input, { key: 'Escape' })).toBe(true)
  view.rerender(<div onKeyDown={overlay}><ChatComposer {...p} busy onInterrupt={undefined} /></div>)
  expect(fireEvent.keyDown(input, { key: 'Escape' })).toBe(true)
  expect(overlay).toHaveBeenCalledTimes(2)
  expect(p.onInterrupt).not.toHaveBeenCalled()
})

it('respects composition, DOM focus, portaled slots, and disabled state on Escape', () => {
  const p = props({ busy: true, onInterrupt: vi.fn(), leading: createPortal(<button>Portal</button>, document.body) })
  const view = render(<ChatComposer {...p} />)
  const input = screen.getByRole('textbox')
  const portal = screen.getByText('Portal')
  portal.focus()
  fireEvent.keyDown(portal, { key: 'Escape' })
  fireEvent.keyDown(input, { key: 'Escape' })
  input.focus()
  fireEvent.compositionStart(input)
  expect(fireEvent.keyDown(input, { key: 'Escape' })).toBe(true)
  fireEvent.compositionEnd(input)
  fireEvent.keyDown(input, { key: 'Escape', keyCode: 229 })
  view.rerender(<ChatComposer {...p} disabled />)
  fireEvent.keyDown(input, { key: 'Escape' })
  fireEvent.click(screen.getByText('Stop'))
  expect(p.onInterrupt).not.toHaveBeenCalled()
})

it('keeps the approval strip above the draft and the model in the toolbar with independent keys', () => {
  const review = vi.fn()
  const stop = vi.fn()
  const p = props({ busy: true, onInterrupt: stop })
  render(<ChatComposer {...p} aboveComposer={<button onClick={review}>Review</button>}
    modelSelector={<select aria-label="Model" onKeyDown={e => e.preventDefault()}><option>Local</option></select>} />)
  const input = screen.getByRole('textbox')
  const button = screen.getByRole('button', { name: 'Review' })
  expect(input.previousElementSibling?.contains(button)).toBe(true)
  fireEvent.click(button)
  expect(review).toHaveBeenCalledOnce()
  const model = screen.getByRole('combobox')
  expect(input.nextElementSibling?.contains(model)).toBe(true)
  model.focus()
  fireEvent.keyDown(model, { key: 'Escape' })
  expect(stop).not.toHaveBeenCalled()
  input.focus()
  fireEvent.compositionStart(input)
  fireEvent.keyDown(input, { key: 'Enter' })
  fireEvent.keyDown(input, { key: 'Escape' })
  expect(stop).not.toHaveBeenCalled()
  expect(p.onSend).not.toHaveBeenCalled()
  fireEvent.compositionEnd(input)
  fireEvent.keyDown(input, { key: 'Escape' })
  expect(stop).toHaveBeenCalledOnce()
})

it('subtracts only actual keyboard overlap and detaches visual viewport listeners', () => {
  const frame = animationFrames()
  const viewport = Object.assign(new EventTarget(), { height: 500, offsetTop: 50 })
  const remove = vi.spyOn(viewport, 'removeEventListener')
  vi.stubGlobal('visualViewport', viewport)
  try {
    const view = render(<ChatComposer {...props()} />)
    const root = view.getByRole('textbox').parentElement!
    vi.spyOn(root, 'getBoundingClientRect').mockReturnValue({ bottom: 700 } as DOMRect)
    viewport.dispatchEvent(new Event('resize'))
    frame()
    frame()
    expect(root.style.getPropertyValue('--ac-private-composer-offset')).toBe('150px')
    viewport.offsetTop = 200
    viewport.dispatchEvent(new Event('scroll'))
    frame()
    frame()
    expect(root.hasAttribute('data-occluded')).toBe(false)
    view.unmount()
    expect(remove).toHaveBeenCalledTimes(2)
  } finally {
    vi.unstubAllGlobals()
  }
})
