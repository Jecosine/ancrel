import { animationFrames } from '../../test/observe-size.js'
import { createRef } from 'react'
import { hydrateRoot } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { ResizableSplit, ResizeHandle, createLocalStorageSplitStorage } from './index.js'
import type { ResizableSplitProps } from './types.js'

const both = {
  left: 'Left', leftConfig: { defaultWidth: 300, minWidth: 200, maxWidth: 400 },
  right: 'Right', rightConfig: { defaultWidth: 400, minWidth: 250, maxWidth: 550 },
  children: 'Center',
}
const split = (props: Partial<ResizableSplitProps> = {}) => <ResizableSplit {...both} {...props} />
const handle = (side = 'left') => screen.getByRole('separator', { name: `Resize ${side} panel` })
const width = (side = 'left') => Number(handle(side).getAttribute('aria-valuenow'))
const key = (key: string, side = 'left', shiftKey = false) => fireEvent.keyDown(handle(side), { key, shiftKey })

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.removeAttribute('style')
  localStorage.clear()
})

function measure(width: number) {
  return vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, width, 200))
}

it('[preserve-3] labels focusable vertical separators and exposes effective ARIA bounds', () => {
  measure(400)
  render(split({ labels: { leftHandle: 'Resize navigation' } }))
  const left = screen.getByRole('separator', { name: 'Resize navigation' })
  for (const [separator, value, content] of [[left, 140, 'Left'], [handle('right'), 160, 'Right']] as const) {
    expect(separator.tabIndex).toBe(0)
    expect(separator.getAttribute('aria-orientation')).toBe('vertical')
    for (const attr of ['min', 'max', 'now']) expect(separator.getAttribute('aria-value' + attr)).toBe(String(value))
    expect(document.getElementById(separator.getAttribute('aria-controls')!)?.textContent).toBe(content)
    fireEvent.keyDown(separator, { key: 'End' })
    expect(separator.getAttribute('aria-valuenow')).toBe(String(value))
  }
})

it.each(['left', 'right'])('[preserve-4] steps, clamps and resets the %s handle with every source gesture', side => {
  const onWidthsChange = vi.fn()
  render(split({ onWidthsChange }))
  const config = side === 'left' ? both.leftConfig : both.rightConfig
  const direction = side === 'left' ? 1 : -1
  expect(key('ArrowRight', side)).toBe(false)
  expect(width(side)).toBe(config.defaultWidth + direction * 16)
  key('ArrowLeft', side, true)
  expect(width(side)).toBe(config.defaultWidth - direction * 32)
  for (const reset of ['Enter', '0', 'doubleClick']) {
    key('Home', side)
    expect(width(side)).toBe(config.minWidth)
    key('End', side)
    expect(width(side)).toBe(config.maxWidth)
    if (reset === 'doubleClick') fireEvent.doubleClick(handle(side))
    else key(reset, side)
    expect(width(side)).toBe(config.defaultWidth)
  }
  expect(key('ArrowDown', side)).toBe(true)
  expect(onWidthsChange).toHaveBeenCalledTimes(11)
})

// jsdom lacks a PointerEvent constructor and native capture implementation.
function pointer(target: EventTarget, type: string, clientX: number, pointerId = 7, button = 0) {
  const event = Object.assign(new MouseEvent(type, { bubbles: true, cancelable: true, clientX, button }),
    { pointerId, pointerType: 'mouse', isPrimary: true })
  fireEvent(target, event)
}
function capture(el: HTMLElement) {
  const set = vi.fn()
  const release = vi.fn()
  Object.assign(el, { setPointerCapture: set, releasePointerCapture: release, hasPointerCapture: () => true })
  return { set, release }
}

it.each(['pointerup', 'pointercancel', 'lostpointercapture', 'blur'])(
  '[preserve-5] restores body styles and releases capture once on %s', end => {
    const onWidthsChange = vi.fn()
    render(split({ onWidthsChange }))
    const el = handle('right')
    const { set, release } = capture(el)
    const body = document.body.style
    body.cursor = 'crosshair'
    body.userSelect = 'text'
    body.webkitUserSelect = 'auto'
    pointer(el, 'pointerdown', 150, 7, 2)
    expect(set).not.toHaveBeenCalled()
    pointer(el, 'pointerdown', 150)
    expect(set).toHaveBeenCalledWith(7)
    expect(document.activeElement).toBe(el)
    expect([body.cursor, body.userSelect, body.webkitUserSelect]).toEqual(['col-resize', 'none', 'none'])
    pointer(window, 'pointermove', 100)
    pointer(window, 'pointerup', 10, 99)
    pointer(window, 'pointermove', 10, 99)
    if (end === 'blur') fireEvent(window, new Event('blur'))
    else pointer(el, end, 100)
    expect(release).toHaveBeenCalledWith(7)
    expect([body.cursor, body.userSelect, body.webkitUserSelect]).toEqual(['crosshair', 'text', 'auto'])
    pointer(el, 'pointerup', 150)
    pointer(el, 'lostpointercapture', 150)
    pointer(window, 'pointermove', 25)
    expect(onWidthsChange.mock.calls).toEqual([[{ left: 300, right: 450 }]])
  },
)

it('[preserve-5] releases capture, global listeners and body styles on unmount mid-drag', () => {
  const onWidthsChange = vi.fn()
  const view = render(split({ onWidthsChange }))
  const el = handle()
  const { release } = capture(el)
  pointer(el, 'pointerdown', 0)
  pointer(window, 'pointermove', 60)
  view.unmount()
  expect(release).toHaveBeenCalledWith(7)
  expect(document.body.style.cursor).toBe('')
  expect(document.body.style.userSelect).toBe('')
  pointer(window, 'pointermove', 22)
  pointer(window, 'pointerup', 22)
  expect(onWidthsChange).not.toHaveBeenCalled()
})

it('[preserve-5] finishes through window listeners if the browser refuses capture', () => {
  render(split())
  const el = handle()
  el.setPointerCapture = () => { throw new DOMException('Inactive pointer', 'NotFoundError') }
  pointer(el, 'pointerdown', 20)
  pointer(window, 'pointermove', 60)
  pointer(window, 'pointerup', 60)
  expect(width()).toBe(340)
  expect(document.body.style.cursor).toBe('')
})

it('[preserve-6] observes the container and recovers its preferred widths on expansion', () => {
  const frame = animationFrames()
  const rect = measure(1500)
  let notify!: () => void
  const observe = vi.fn()
  const disconnect = vi.fn()
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: (entries: never[]) => void) { notify = () => callback([]) }
    observe = observe
    disconnect = disconnect
  })
  const view = render(split())
  expect(observe).toHaveBeenCalledWith(view.container.firstChild, { box: 'border-box' })
  rect.mockReturnValue(new DOMRect(0, 0, 930.9, 200))
  notify()
  frame()
  expect([width(), width('right')]).toEqual([248, 322])
  rect.mockReturnValue(new DOMRect(0, 0, 1500, 200))
  notify()
  frame()
  expect([width(), width('right')]).toEqual([300, 400])
  view.unmount()
  expect(disconnect).toHaveBeenCalledOnce()
})

it('[preserve-6] measures on window resize when ResizeObserver is unavailable', () => {
  vi.stubGlobal('ResizeObserver', undefined)
  const frame = animationFrames()
  const rect = measure(0)
  render(split())
  expect(width()).toBe(300)
  rect.mockReturnValue(new DOMRect(0, 0, 600, 200))
  fireEvent(window, new Event('resize'))
  frame()
  expect(width()).toBe(160)
})

it.each([['bad', 300], ['', 300], ['-12', 300], ['Infinity', 300], ['0', 300], ['9999', 400], ['9', 200], ['272.6', 273]])(
  '[preserve-7] reads and normalizes stored width "%s"', (stored, expected) => {
    localStorage.setItem('ac:split:v1:a:left', String(stored))
    render(split({ persistKey: 'a' }))
    expect(width()).toBe(expected)
    key('ArrowRight')
    expect(localStorage.getItem('ac:split:v1:a:left')).toBe(String(Math.min(400, Number(expected) + 16)))
  },
)

it('[preserve-7] restores each workspace independently and resets to the current default', () => {
  const values = new Map([['b:left', '325'], ['b:right', '375']])
  const storage = { read: (k: string) => values.get(k) ?? null, write: vi.fn((k, v) => { values.set(k, v) }) }
  const view = render(split({ persistKey: 'a', storage }))
  key('ArrowRight')
  const oldHandle = handle()
  pointer(oldHandle, 'pointerdown', 0)
  pointer(window, 'pointermove', 60)
  view.rerender(split({ persistKey: 'b', storage }))
  pointer(window, 'pointerup', 60)
  expect([width(), width('right')]).toEqual([325, 375])
  expect(storage.write.mock.calls).toEqual([['a:left', '316']])
  key('ArrowLeft', 'right')
  view.rerender(split({ persistKey: 'a', storage }))
  expect([width(), width('right')]).toEqual([316, 400])
  view.rerender(split({ persistKey: 'b', storage }))
  expect([width(), width('right')]).toEqual([325, 391])
  key('Enter')
  view.unmount()
  render(split({ persistKey: 'b', storage, leftConfig: { ...both.leftConfig, defaultWidth: 280 } }))
  expect(width()).toBe(280)
})

it.each(['local', 'injected'])('[preserve-7] keeps resizing in memory if %s storage rejects reads and writes', kind => {
  const fail = () => { throw new Error('Access denied') }
  const storage = { read: fail, write: fail }
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(fail)
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(fail)
  render(split({ persistKey: 'a', storage: kind === 'local' ? undefined : storage }))
  key('ArrowRight')
  key('ArrowRight')
  expect(width()).toBe(332)
})

it('[preserve-7] supports custom namespaces, no persistKey and explicitly disabled storage', () => {
  const custom = createLocalStorageSplitStorage('demo/')
  custom.write('a:left', '347')
  expect(custom.read('a:left')).toBe('347')
  expect(localStorage.getItem('demo/a:left')).toBe('347')
  const view = render(split({ storage: custom }))
  key('ArrowRight')
  expect(localStorage.length).toBe(1)
  view.rerender(split({ persistKey: 'a', storage: null }))
  key('ArrowRight')
  expect(localStorage.length).toBe(1)
  view.rerender(split({ persistKey: 'a', storage: custom }))
  expect(width()).toBe(347)
})

it('[preserve-7] renders defaults on the server and reads persistence only after hydration', async () => {
  const storage = { read: vi.fn(() => '350'), write: vi.fn() }
  const component = split({ persistKey: 'saved', storage })
  const host = document.createElement('div')
  host.innerHTML = renderToString(component)
  expect(host.innerHTML).toContain('--ac-private-split-left:300px')
  expect(storage.read).not.toHaveBeenCalled()
  const onRecoverableError = vi.fn()
  const root = await act(() => hydrateRoot(host, component, { onRecoverableError }))
  expect(onRecoverableError).not.toHaveBeenCalled()
  expect(host.querySelector('[role=separator]')?.getAttribute('aria-valuenow')).toBe('350')
  expect(storage.write).not.toHaveBeenCalled()
  act(() => root.unmount())
})

it('[preserve-8] previews moves using only split variables, then emits and persists a single commit', () => {
  const childRender = vi.fn(() => <span>Center</span>)
  const Child = childRender
  const storage = { read: () => null, write: vi.fn() }
  const onWidthsChange = vi.fn()
  const view = render(split({ persistKey: 'demo', storage, onWidthsChange, children: <Child /> }))
  const el = handle()
  const root = view.container.firstElementChild as HTMLElement
  const content = root.innerHTML
  const renders = childRender.mock.calls.length
  pointer(el, 'pointerdown', 40)
  pointer(window, 'pointermove', 48)
  expect(root.style.getPropertyValue('--ac-private-split-left')).toBe('308px')
  pointer(window, 'pointermove', 62)
  expect(root.style.getPropertyValue('--ac-private-split-left')).toBe('322px')
  expect(root.style.getPropertyValue('--ac-private-split-right')).toBe('400px')
  expect(Array.from(root.style).sort()).toEqual(['--ac-private-split-left', '--ac-private-split-right'])
  expect(root.innerHTML).toBe(content)
  expect(childRender).toHaveBeenCalledTimes(renders)
  expect(onWidthsChange).not.toHaveBeenCalled()
  expect(storage.write).not.toHaveBeenCalled()
  pointer(window, 'pointerup', 62)
  expect(onWidthsChange.mock.calls).toEqual([[{ left: 322, right: 400 }]])
  expect(storage.write.mock.calls).toEqual([['demo:left', '322']])
  key('ArrowRight')
  expect(onWidthsChange.mock.calls[1]).toEqual([{ left: 338, right: 400 }])
})

it('[preserve-9] supports zero, one or two independently focusable side handles', () => {
  const onWidthsChange = vi.fn()
  const view = render(split({ left: null, right: null }))
  expect(screen.queryAllByRole('separator')).toHaveLength(0)
  expect(screen.getByText('Center')).toBeTruthy()
  view.rerender(split({ left: undefined, onWidthsChange }))
  key('ArrowLeft', 'right')
  expect(onWidthsChange).toHaveBeenLastCalledWith({ right: 416 })
  view.rerender(split({ right: false, onWidthsChange }))
  key('ArrowRight')
  expect(onWidthsChange).toHaveBeenLastCalledWith({ left: 316 })
  view.rerender(split({ onWidthsChange }))
  for (const side of ['left', 'right']) {
    handle(side).focus()
    expect(document.activeElement).toBe(handle(side))
    key('ArrowLeft', side)
  }
  expect([width(), width('right')]).toEqual([300, 416])
})

it('forwards both public refs and supplies a usable fallback for missing side configuration', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const ref = createRef<HTMLDivElement>()
  render(<ResizableSplit ref={ref} left="L" right="R">Center</ResizableSplit>)
  expect(ref.current?.dataset.ac).toBe('ResizableSplit')
  expect([width(), width('right')]).toEqual([264, 480])
  expect(warn).toHaveBeenCalledTimes(2)
  const handleRef = createRef<HTMLDivElement>()
  const onResize = vi.fn()
  const onCommit = vi.fn()
  render(<ResizeHandle ref={handleRef} side="left" label="Size" value={10} min={0} max={40}
    onResize={onResize} onCommit={onCommit} onReset={() => {}} />)
  expect(handleRef.current?.dataset.ac).toBe('ResizeHandle')
  fireEvent.keyDown(handleRef.current!, { key: 'ArrowRight' })
  expect(onResize).toHaveBeenCalledWith(26)
  expect(onCommit).toHaveBeenCalledWith(26)
})
