import { act } from '@testing-library/react'
import { vi } from 'vitest'

export function animationFrames() {
  const pending = new Map<number, FrameRequestCallback>()
  let key = 0
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    pending.set(++key, callback)
    return key
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => pending.delete(id))
  return () => act(() => {
    const batch = Array.from(pending.values())
    pending.clear()
    for (const callback of batch) callback(0)
  })
}

export function observeSize(frame = animationFrames()) {
  const observed = new Map<Element, Set<ResizeObserverCallback>>()
  vi.stubGlobal('ResizeObserver', class {
    constructor(private callback: ResizeObserverCallback) {}
    observe(element: Element) {
      const callbacks = observed.get(element) ?? new Set<ResizeObserverCallback>()
      callbacks.add(this.callback)
      observed.set(element, callbacks)
    }
    disconnect() {
      for (const callbacks of observed.values()) callbacks.delete(this.callback)
    }
  })
  return (element: Element, width: number) => {
    const entry = { target: element, borderBoxSize: [{ inlineSize: width }], contentRect: { width: width - 20 } } as ResizeObserverEntry
    for (const callback of observed.get(element)!) callback([entry], {} as ResizeObserver)
    frame()
  }
}
