// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import { act, fireEvent, render } from '@testing-library/react'
import App from './App.js'

it('opens contents and returns to the report in a narrow container', () => {
  let resizeShell: () => void
  vi.stubGlobal('ResizeObserver', class {
    constructor(private callback: ResizeObserverCallback) {}
    observe(target: Element) {
      if (target.getAttribute('data-ac') === 'WorkspaceShell') {
        resizeShell = () => this.callback(
          [{ target, contentRect: { width: 600 } } as ResizeObserverEntry], this as ResizeObserver,
        )
      }
    }
    unobserve() {}
    disconnect() {}
  })
  try {
    const view = render(<App />)
    act(() => resizeShell())
    fireEvent.click(view.getByRole('button', { name: 'Show sidebar' }))
    expect(document.activeElement).toBe(view.getByRole('button', { name: 'Contents' }))
    fireEvent.click(view.getByRole('button', { name: 'Back to main' }))
    expect(view.getByRole('heading', { name: 'Overview' })).toBeTruthy()
    view.unmount()
  } finally { vi.unstubAllGlobals() }
})
