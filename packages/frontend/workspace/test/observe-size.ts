import { act } from '@testing-library/react'
import { vi } from 'vitest'

export function observeSize() {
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
  return (element: Element, width: number) => act(() => {
    const entry = { target: element, contentRect: { width } } as ResizeObserverEntry
    for (const callback of observed.get(element)!) callback([entry], {} as ResizeObserver)
  })
}
