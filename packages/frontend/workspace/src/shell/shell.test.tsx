import { createRef, type ComponentProps } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { WorkspaceShell } from './index.js'
import { SplitLayout } from '../split/index.js'

vi.mock('../split/index.js', () => ({
  SplitLayout: vi.fn(({ left, children, right, wrapSide }: ComponentProps<typeof SplitLayout>) =>
    <>{left && wrapSide?.('left', left)}{children}{right && wrapSide?.('right', right)}</>),
}))

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks() })

function observe() {
  let notify: (entries: { contentRect: { width: number } }[]) => void
  const observe = vi.fn()
  const disconnect = vi.fn()
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: typeof notify) { notify = callback }
    observe = observe
    disconnect = disconnect
  })
  return { observe, disconnect, resize: (width: number) => act(() => notify([{ contentRect: { width } }])) }
}

it('passes split options with semantic slots and switches at the observed container boundary', () => {
  const size = observe()
  const ref = createRef<HTMLDivElement>()
  const split = { persistKey: 'layout', storage: null, minCenterWidth: 320,
    leftConfig: { minWidth: 120, maxWidth: 250, defaultWidth: 180 },
    rightConfig: { minWidth: 140, maxWidth: 360, defaultWidth: 200 },
    labels: { rightHandle: 'Resize details' }, onWidthsChange: vi.fn() }
  const view = render(<WorkspaceShell ref={ref} className="layout" split={split} rail="Navigation"
    titleBar="Title" statusBar="Ready" sidebar="Index" inspector="Details">Editor</WorkspaceShell>)
  expect(size.observe).toHaveBeenCalledWith(ref.current)
  expect(ref.current?.dataset.ac).toBe('WorkspaceShell')
  expect(ref.current?.classList.contains('layout')).toBe(true)
  for (const width of [769, 767, 768]) {
    size.resize(width)
    expect(screen.queryAllByRole('complementary')).toHaveLength(width < 768 ? 0 : 2)
    expect(screen.getByRole('main').textContent).toBe('Editor')
    expect(Boolean(screen.queryByRole('button', { name: 'Show sidebar' }))).toBe(width < 768)
  }
  expect(vi.mocked(SplitLayout).mock.lastCall?.[0]).toMatchObject(split)
  for (const text of ['Navigation', 'Title', 'Ready', 'Details', 'Index']) expect(screen.getByText(text)).toBeTruthy()
  view.unmount()
  expect(size.disconnect).toHaveBeenCalledOnce()
})

it('scopes nested themes and densities and allows a single outer main', () => {
  render(<WorkspaceShell theme="dark" density="compact">
    <WorkspaceShell mainAs="div" theme="light" density="comfortable">Preview</WorkspaceShell>
  </WorkspaceShell>)
  const outer = screen.getByRole('main').closest('[data-ac]')!
  const inner = screen.getByText('Preview').closest('[data-ac]')!
  expect(outer.contains(inner)).toBe(true)
  expect([outer.getAttribute('data-theme'), outer.getAttribute('data-density')]).toEqual(['dark', 'compact'])
  expect([inner.getAttribute('data-theme'), inner.getAttribute('data-density')]).toEqual(['light', 'comfortable'])
  expect(document.documentElement.hasAttribute('data-theme')).toBe(false)
  expect(document.documentElement.hasAttribute('data-density')).toBe(false)
})

it('focuses the first available control or the pane and restores each opener', () => {
  const size = observe()
  const changed = vi.fn()
  render(<WorkspaceShell sidebar={<>
    <input type="hidden" />
    <button hidden>Hidden</button><button disabled>Disabled</button>
    <button tabIndex={-1}>Secondary action</button>
    <input aria-label="Search" />
  </>}
    inspector="Details" onNarrowPaneChange={changed}
    labels={{ showSidebar: 'Browse', showInspector: 'Inspect', backToMain: 'Return' }}>Editor</WorkspaceShell>)
  size.resize(560)
  for (const [opener, target] of [['Browse', 'textbox'], ['Inspect', 'complementary']]) {
    fireEvent.click(screen.getByRole('button', { name: opener }))
    expect(screen.queryByRole('main')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole(target))
    fireEvent.click(screen.getByRole('button', { name: 'Return' }))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: opener }))
  }
  expect(changed.mock.calls.flat()).toEqual(['sidebar', 'main', 'inspector', 'main'])
})

it('waits for controlled changes, honors the initial pane and falls back if the slot disappears', () => {
  const size = observe()
  const changed = vi.fn()
  const props = { narrowBreakpoint: 900, sidebar: 'Index', children: 'Editor', onNarrowPaneChange: changed }
  const view = render(<WorkspaceShell {...props} defaultNarrowPane="sidebar" />)
  size.resize(850)
  expect(screen.getByRole('complementary').textContent).toBe('Index')
  view.rerender(<WorkspaceShell {...props} narrowPane="main" />)
  const opener = screen.getByRole('button', { name: 'Show sidebar' })
  fireEvent.click(opener)
  expect(changed).toHaveBeenCalledWith('sidebar')
  expect(screen.getByRole('main')).toBeTruthy()
  view.rerender(<WorkspaceShell {...props} narrowPane="sidebar" />)
  expect(document.activeElement).toBe(screen.getByRole('complementary'))
  expect(screen.getByRole('button', { name: 'Back to main' })).toBeTruthy()
  view.rerender(<WorkspaceShell {...props} sidebar={undefined} narrowPane="sidebar" />)
  expect(document.activeElement).toBe(screen.getByRole('main'))
  expect(screen.queryByRole('button')).toBeNull()
})
