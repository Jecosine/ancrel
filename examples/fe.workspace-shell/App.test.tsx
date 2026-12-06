// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import App from './App.js'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it('shows the file list, the review and the deployment details side by side', () => {
  const view = render(<App />)
  // Embedded in a page, the side panes are plain containers, not extra landmarks.
  expect(view.queryByRole('complementary')).toBeNull()
  expect(view.getByRole('navigation', { name: 'Changed files' })).toBeTruthy()
  expect(view.getByRole('heading', { name: 'Deployment' })).toBeTruthy()
  expect(view.getByRole('separator', { name: 'Resize file list' })).toBeTruthy()
  expect(view.getByRole('separator', { name: 'Resize deployment details' })).toBeTruthy()
  expect(view.getByRole('heading', { name: 'Focus ring for the selected rail item' })).toBeTruthy()
  expect(view.getByRole('button', { name: 'Deploys (12)' }).getAttribute('aria-current')).toBe('page')
})

it('opens the file list and returns to the review in a narrow container', () => {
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
  const view = render(<App />)
  act(() => resizeShell())
  fireEvent.click(view.getByRole('button', { name: 'Show sidebar' }))
  expect(document.activeElement).toBe(view.getByRole('button', { name: 'rail.tsx' }))
  fireEvent.click(view.getByRole('button', { name: 'Back to main' }))
  expect(view.getByRole('heading', { name: 'Focus ring for the selected rail item' })).toBeTruthy()
})
