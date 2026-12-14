// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
import App from './App.js'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it('shows the file list, the review and the deployment details side by side', () => {
  const view = render(<App />)
  expect(view.getAllByRole('complementary')).toHaveLength(2)
  expect(view.getByRole('navigation', { name: 'Changed files' })).toBeTruthy()
  expect(view.getByRole('heading', { name: 'Deployment' })).toBeTruthy()
  expect(view.getByRole('separator', { name: 'Resize file list' })).toBeTruthy()
  expect(view.getByRole('separator', { name: 'Resize deployment details' })).toBeTruthy()
  expect(view.getByRole('heading', { name: 'Focus ring for the selected rail item' })).toBeTruthy()
  expect(view.getByRole('button', { name: 'Deploys (12)' }).getAttribute('aria-current')).toBe('page')
})

it('keeps the review and draft when crossing 640px and restores overlay focus', async () => {
  let measure: (width: number) => void
  vi.stubGlobal('ResizeObserver', class {
    constructor(private callback: ResizeObserverCallback) {}
    observe(target: Element, options?: ResizeObserverOptions) {
      if (options?.box === 'border-box' && target.getAttribute('data-ac') === 'WorkspaceShell') {
        measure = width => {
          const size = [{ inlineSize: width, blockSize: 500 }]
          this.callback([{ target, borderBoxSize: size, contentBoxSize: size, devicePixelContentBoxSize: size,
            contentRect: new DOMRect(0, 0, width, 500) }], this as ResizeObserver)
        }
      }
    }
    unobserve() {}
    disconnect() {}
  })
  const view = render(<App />)
  const main = view.getByRole('main')
  const draft = view.getByRole('textbox', { name: 'Review draft' }) as HTMLInputElement
  fireEvent.change(draft, { target: { value: 'Check keyboard focus' } })
  const continuous = () => {
    expect(view.getByRole('main')).toBe(main)
    expect(view.getByRole('textbox')).toBe(draft)
    expect(draft.value).toBe('Check keyboard focus')
  }
  measure!(639)
  const files = await view.findByRole('button', { name: 'Show sidebar' })
  fireEvent.click(files)
  expect(view.getByRole('dialog').dataset.side).toBe('left')
  expect(document.activeElement).toBe(view.getByRole('button', { name: 'rail.css' }))
  continuous()
  fireEvent.click(view.getByRole('button', { name: 'rail.tsx' }))
  fireEvent.click(view.getByRole('button', { name: 'Return to review' }))
  expect(document.activeElement).toBe(files)
  const details = view.getByRole('button', { name: 'Show inspector' })
  fireEvent.click(details)
  expect(view.getByRole('dialog').dataset.detent).toBe('half')
  continuous()
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(document.activeElement).toBe(details)
  measure!(640)
  await view.findByRole('separator', { name: 'Resize file list' })
  expect(view.getByRole('button', { name: 'rail.tsx' }).getAttribute('aria-current')).toBe('page')
  continuous()
})
