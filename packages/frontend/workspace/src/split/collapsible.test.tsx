// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import type { SplitPane } from '@ancrel/ui'
import { PersistedCollapsibleSplit } from './collapsible.js'
import type { SplitStorage } from './types.js'

const panes: readonly [SplitPane, SplitPane] = [
  { id: 'a', title: 'Dispatch', defaultSize: 300, minSize: 200, maxSize: 400, children: <div>Dispatch body</div> },
  { id: 'b', title: 'Conversation', defaultSize: 300, minSize: 250, maxSize: 550, children: <div>Conversation body</div> },
]

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  localStorage.clear()
})

function measure(width: number, height = 600) {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, width, height))
}

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  return {
    data,
    read: vi.fn((key: string) => data.get(key) ?? null),
    write: vi.fn((key: string, value: string) => { data.set(key, value) }),
  } satisfies SplitStorage & { data: Map<string, string>; read: ReturnType<typeof vi.fn>; write: ReturnType<typeof vi.fn> }
}

function separator() {
  return document.querySelector<HTMLElement>('[data-ac="CollapsibleSplitSeparator"]')!
}

it('renders defaults on the server and after the first client render, then loads saved state', () => {
  measure(600)
  const html = renderToString(
    <PersistedCollapsibleSplit panes={panes} label="Panels" persistKey="demo" storage={null} />,
  )
  expect(html).toContain('aria-valuenow="300"')

  const storage = memoryStorage({
    'demo:collapsible:sizes': JSON.stringify({ first: 340, second: 260 }),
    'demo:collapsible:collapsed': JSON.stringify({ second: true }),
  })
  render(<PersistedCollapsibleSplit panes={panes} label="Panels" persistKey="demo" storage={storage} />)
  const handle = separator()
  expect(handle.getAttribute('aria-valuenow')).toBe('340')
  expect(handle.hidden).toBe(true)
  expect(screen.getByRole('button', { name: /Conversation/ }).getAttribute('aria-expanded')).toBe('false')
  expect(storage.read).toHaveBeenCalledWith('demo:collapsible:sizes')
  expect(storage.read).toHaveBeenCalledWith('demo:collapsible:collapsed')
  // Reading never writes.
  expect(storage.write).not.toHaveBeenCalled()
})

it('writes only committed sizes, collapse changes and clears on reset', () => {
  measure(600)
  const storage = memoryStorage()
  const onSizeChange = vi.fn()
  const onCollapsedChange = vi.fn()
  const onReset = vi.fn()
  render(
    <PersistedCollapsibleSplit
      panes={panes}
      label="Panels"
      persistKey="demo"
      storage={storage}
      onSizeChange={onSizeChange}
      onCollapsedChange={onCollapsedChange}
      onReset={onReset}
    />,
  )
  const handle = separator()
  fireEvent.keyDown(handle, { key: 'ArrowRight' })
  expect(onSizeChange).toHaveBeenCalledWith({ first: 316, second: 284 })
  expect(storage.data.get('demo:collapsible:sizes')).toBe(JSON.stringify({ first: 316, second: 284 }))

  fireEvent.click(screen.getByRole('button', { name: /Dispatch/ }))
  expect(onCollapsedChange).toHaveBeenCalledWith('first', true)
  expect(storage.data.get('demo:collapsible:collapsed')).toBe(JSON.stringify({ first: true }))
  fireEvent.click(screen.getByRole('button', { name: /Dispatch/ }))
  expect(storage.data.get('demo:collapsible:collapsed')).toBe('')

  fireEvent.keyDown(handle, { key: 'Enter' })
  expect(onReset).toHaveBeenCalledTimes(1)
  expect(storage.data.get('demo:collapsible:sizes')).toBe('')
  expect(handle.getAttribute('aria-valuenow')).toBe('300')
  // Commits write once; a reset clears the record last so the default size applies.
  const sizeWrites = storage.write.mock.calls.filter(call => call[0] === 'demo:collapsible:sizes')
  expect(sizeWrites.map(call => call[1])).toEqual([
    JSON.stringify({ first: 316, second: 284 }),
    JSON.stringify({ first: 300, second: 300 }),
    '',
  ])
})

it('does not persist pointer previews and restores saved state across mounts', () => {
  measure(600)
  const storage = memoryStorage()
  const view = render(<PersistedCollapsibleSplit panes={panes} label="Panels" persistKey="demo" storage={storage} />)
  const handle = separator()
  Object.assign(handle, { setPointerCapture: vi.fn(), releasePointerCapture: vi.fn(), hasPointerCapture: () => true })
  function pointer(target: EventTarget, type: string, clientX: number) {
    fireEvent(target, Object.assign(new MouseEvent(type, { bubbles: true, cancelable: true, clientX, button: 0 }),
      { pointerId: 3, pointerType: 'mouse', isPrimary: true }))
  }
  pointer(handle, 'pointerdown', 100)
  pointer(window, 'pointermove', 150)
  expect(handle.getAttribute('aria-valuenow')).toBe('350')
  expect(storage.write).not.toHaveBeenCalled()
  pointer(window, 'pointerup', 150)
  expect(storage.write).toHaveBeenCalledTimes(1)
  expect(handle.getAttribute('aria-valuenow')).toBe('350')
  view.unmount()

  render(<PersistedCollapsibleSplit panes={panes} label="Panels" persistKey="demo" storage={storage} />)
  expect(separator().getAttribute('aria-valuenow')).toBe('350')
})

it('uses the shared localStorage split namespace by default and honours storage={null}', () => {
  measure(600)
  localStorage.setItem('ac:split:v1:docs:collapsible:sizes', JSON.stringify({ first: 320, second: 280 }))
  localStorage.setItem('ac:split:v1:docs:collapsible:collapsed', JSON.stringify({ first: true }))
  render(<PersistedCollapsibleSplit panes={panes} label="Panels" persistKey="docs" />)
  expect(separator().getAttribute('aria-valuenow')).toBe('320')
  expect(separator().hidden).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: /Dispatch/ }))
  expect(localStorage.getItem('ac:split:v1:docs:collapsible:collapsed')).toBe('')

  cleanup()
  const setItem = vi.spyOn(Storage.prototype, 'setItem')
  render(<PersistedCollapsibleSplit panes={panes} label="Panels" persistKey="docs" storage={null} />)
  fireEvent.keyDown(separator(), { key: 'ArrowRight' })
  expect(separator().getAttribute('aria-valuenow')).toBe('316')
  expect(setItem).not.toHaveBeenCalled()
})

it('keeps controlled sizes/collapsed props authoritative while still reporting changes', () => {
  measure(600)
  const storage = memoryStorage()
  const onSizeChange = vi.fn()
  const onCollapsedChange = vi.fn()
  render(
    <PersistedCollapsibleSplit
      panes={panes}
      label="Panels"
      persistKey="controlled"
      storage={storage}
      sizes={{ first: 240, second: 360 }}
      collapsed={{}}
      onSizeChange={onSizeChange}
      onCollapsedChange={onCollapsedChange}
    />,
  )
  const handle = separator()
  expect(handle.getAttribute('aria-valuenow')).toBe('240')
  fireEvent.keyDown(handle, { key: 'ArrowRight' })
  expect(onSizeChange).toHaveBeenCalledWith({ first: 256, second: 344 })
  expect(handle.getAttribute('aria-valuenow')).toBe('240')
  expect(storage.data.get('controlled:collapsible:sizes')).toBe(JSON.stringify({ first: 256, second: 344 }))
  fireEvent.click(screen.getByRole('button', { name: /Conversation/ }))
  expect(onCollapsedChange).toHaveBeenCalledWith('second', true)
  expect(storage.data.get('controlled:collapsible:collapsed')).toBe(JSON.stringify({ second: true }))
})

it('ignores malformed persisted values and leaves defaults in place', () => {
  measure(600)
  const storage = memoryStorage({
    'bad:collapsible:sizes': '{not json',
    'bad:collapsible:collapsed': JSON.stringify({ first: 'yes' }),
  })
  render(<PersistedCollapsibleSplit panes={panes} label="Panels" persistKey="bad" storage={storage} />)
  expect(separator().getAttribute('aria-valuenow')).toBe('300')
  expect(separator().hidden).toBe(false)
})

it('handles storage adapters that throw without breaking interaction', () => {
  measure(600)
  const storage: SplitStorage = {
    read: () => { throw new Error('denied') },
    write: () => { throw new Error('denied') },
  }
  render(<PersistedCollapsibleSplit panes={panes} label="Panels" persistKey="throwing" storage={storage} />)
  act(() => { fireEvent.keyDown(separator(), { key: 'ArrowRight' }) })
  expect(separator().getAttribute('aria-valuenow')).toBe('316')
})
